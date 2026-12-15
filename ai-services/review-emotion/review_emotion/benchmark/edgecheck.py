"""The owner's edge-case check: did each intended edge case come through in the edited text?

    python -m review_emotion.benchmark.edgecheck build --split dev|test [--replace]

Gold takes an item's ``edge_cases`` from its quota slot, not from the text, and the editor and
the annotators never see the slot. The owner, who is not an annotator, checks each item that
has an intended edge case: ``build`` writes ``<split>/edge-check.sheet.jsonl`` with the id, the
edited text and the intended cases (plus the stars when ``star_text_conflict`` is among them),
and ``item_hash``, a sha256 of exactly those fields, and nothing else. The page copies
``item_hash`` into each result line, so ``freeze`` can refuse a check made on an older text.
The owner opens it in ``labeling/edge-check.html`` and saves the export as
``<split>/edge-check.jsonl``; ``freeze`` keeps in gold only the cases checked as present.

Order: on dev, after annotator A has labelled every item; on test, after the dev freeze and
once every adjudication line is decided, so knowing an item's intended case cannot sway the
adjudication. ``build`` refuses when a sheet or a result exists unless ``--replace`` is given,
and always once the split is frozen. ``--replace`` rewrites the sheet and never deletes the
owner's result. It prints counts per edge case, never a text.
"""

from __future__ import annotations

import argparse
import json
from collections import Counter
from pathlib import Path

from review_emotion.benchmark import EDGE_CASES
from review_emotion.benchmark.agreement import read_labels
from review_emotion.benchmark.files import (
    BenchmarkError,
    load_manifest,
    read_jsonl,
    require_dev_frozen,
    run,
    sha256_bytes,
    split_dir,
    write_jsonl,
)

SHEET = "edge-check.sheet.jsonl"
RESULT = "edge-check.jsonl"


def item_hash(row: dict) -> str:
    """Binds a check to what the owner saw: the item's id, edited text, intended cases and any stars."""
    shown = {k: row[k] for k in ("id", "text", "edge_cases", "stars") if k in row}
    return sha256_bytes(json.dumps(shown, ensure_ascii=False, sort_keys=True, separators=(",", ":")).encode("utf-8"))


def sheet_rows(slots: list[dict], edited: dict[str, dict]) -> list[dict]:
    """One line per item with an intended edge case; ``item_hash`` is copied into the owner's result."""
    rows = []
    for slot in sorted(slots, key=lambda s: s["id"]):
        if not slot["edge_cases"]:
            continue
        row = {"id": slot["id"], "text": edited[slot["id"]]["text"], "edge_cases": list(slot["edge_cases"])}
        if "star_text_conflict" in slot["edge_cases"]:
            row["stars"] = slot["stars"]
        row["item_hash"] = item_hash(row)
        rows.append(row)
    return rows


def _require_order(split: str, folder: Path, slots: list[dict]) -> None:
    """Dev: after annotator A's labels. Test: after the adjudication, so the intended cases cannot sway it."""
    if split == "dev":
        labelled = read_labels(folder / "labels.A.jsonl", "A")
        ids = {s["id"] for s in slots}
        if set(labelled) != ids:
            raise BenchmarkError(
                f"annotator A must label every item before the edge-case check: "
                f"{len(ids - set(labelled))} missing, {len(set(labelled) - ids)} unknown"
            )
        return
    path = folder / "adjudication.jsonl"
    if not path.exists():
        raise BenchmarkError("adjudication.jsonl is missing: finish the agreement report and the owner's adjudication first")
    rows = read_jsonl(path)
    undecided = sum(row.get("decided") is not True or not str(row.get("adjudicator", "")).strip() for row in rows)
    if undecided:
        raise BenchmarkError(f"{undecided} of {len(rows)} adjudication lines are not decided yet; decide them before the edge-case check")


def build(split: str, replace: bool = False) -> None:
    if load_manifest().get("splits", {}).get(split, {}).get("frozen_at"):
        raise BenchmarkError(f"{split} is frozen; its edge-case check cannot change")
    if split == "test":
        require_dev_frozen()
    folder = split_dir(split)
    existing = [name for name in (SHEET, RESULT) if (folder / name).exists()]
    if existing and not replace:
        raise BenchmarkError(f"{' and '.join(existing)} already {'exist' if len(existing) > 1 else 'exists'}; pass --replace to rewrite the sheet (the owner's result is kept)")
    slots = read_jsonl(folder / "slots.jsonl")
    _require_order(split, folder, slots)
    edited = {row.get("id"): row for row in read_jsonl(folder / "edited.jsonl")}
    missing = {s["id"] for s in slots} - set(edited)
    if missing:
        raise BenchmarkError(f"edited.jsonl lacks {len(missing)} items; finish the edit pass first")
    rows = sheet_rows(slots, edited)
    write_jsonl(folder / SHEET, rows)
    counts = Counter(case for row in rows for case in row["edge_cases"])
    print(f"wrote {SHEET}: {len(rows)} items with an intended edge case")
    print("  " + ", ".join(f"{case} {counts[case]}" for case in EDGE_CASES))
    print(f"the owner checks it in labeling/edge-check.html and saves the export as {RESULT} beside it")


def main(argv: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(prog="python -m review_emotion.benchmark.edgecheck", description=__doc__.split("\n")[0])
    sub = parser.add_subparsers(dest="command", required=True)
    b = sub.add_parser("build", help="write the owner's edge-case sheet")
    b.add_argument("--split", required=True, choices=("dev", "test"))
    b.add_argument("--replace", action="store_true", help="rewrite an existing sheet while the split is not frozen")
    args = parser.parse_args(argv)
    run(lambda: build(args.split, args.replace))


if __name__ == "__main__":
    main()

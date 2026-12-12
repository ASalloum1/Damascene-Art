"""The owner's edge-case check: did each intended edge case come through in the edited text?

    python -m review_emotion.benchmark.edgecheck build --split dev|test [--replace]

Gold takes an item's ``edge_cases`` from its quota slot, not from the text, and the editor and
the annotators never see the slot. The owner, who is not an annotator, checks each item that
has an intended edge case: ``build`` writes ``<split>/edge-check.sheet.jsonl`` with the id, the
edited text and the intended cases (plus the stars when ``star_text_conflict`` is among them),
and nothing else. The owner opens it in ``labeling/edge-check.html`` and saves the export as
``<split>/edge-check.jsonl``; ``freeze`` keeps in gold only the cases checked as present.
"""

from __future__ import annotations

import argparse
from collections import Counter

from review_emotion.benchmark import EDGE_CASES
from review_emotion.benchmark.files import read_jsonl, run, split_dir, write_jsonl

SHEET = "edge-check.sheet.jsonl"
RESULT = "edge-check.jsonl"


def sheet_rows(slots: list[dict], edited: dict[str, dict]) -> list[dict]:
    rows = []
    for slot in sorted(slots, key=lambda s: s["id"]):
        if not slot["edge_cases"]:
            continue
        row = {"id": slot["id"], "text": edited[slot["id"]]["text"], "edge_cases": list(slot["edge_cases"])}
        if "star_text_conflict" in slot["edge_cases"]:
            row["stars"] = slot["stars"]
        rows.append(row)
    return rows


def build(split: str) -> None:
    folder = split_dir(split)
    slots = read_jsonl(folder / "slots.jsonl")
    edited = {row["id"]: row for row in read_jsonl(folder / "edited.jsonl")}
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
    args = parser.parse_args(argv)
    run(lambda: build(args.split))


if __name__ == "__main__":
    main()

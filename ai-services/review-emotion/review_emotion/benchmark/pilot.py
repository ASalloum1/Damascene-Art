"""Blind pilot: the owner rates both generators' Syrian drafts without knowing who wrote which.

    python -m review_emotion.benchmark.pilot blind [--seed N]
    python -m review_emotion.benchmark.pilot reveal [--record --syrian-writer both|MODEL]

``blind`` writes ``pilot/sheet.jsonl`` (anonymous ids P01..P20, text only, shuffled) and the
hidden key ``pilot/.blind-key.json``. The owner rates the sheet in the labelling page's pilot
mode and saves its export as ``pilot/ratings.jsonl``: usable, usable after edits or unusable,
with a note. ``reveal`` refuses until every draft is rated, then prints counts per generator.
``--record`` writes those counts and the owner's decision on the Syrian writer to the manifest.
"""

from __future__ import annotations

import argparse
import datetime as dt
import json
import random
from collections import Counter

from review_emotion.benchmark import GENERATORS
from review_emotion.benchmark.drafts import check
from review_emotion.benchmark.files import (
    BenchmarkError,
    jsonl_text,
    load_manifest,
    read_jsonl,
    run,
    save_manifest,
    split_dir,
)

RATINGS = ("usable", "usable_after_edits", "unusable")
DEFAULT_SEED = 134


def blind(seed: int) -> None:
    folder = split_dir("pilot")
    if (folder / "ratings.jsonl").exists():
        raise BenchmarkError("ratings.jsonl exists: the sheet was already rated; reveal it instead")
    slots = read_jsonl(folder / "slots.jsonl")
    entries = []
    for generator in GENERATORS:
        own = [s for s in slots if s["generator"] == generator]
        rows = read_jsonl(folder / f"drafts.{generator}.jsonl")
        if check(own, rows):
            raise BenchmarkError(f"pilot drafts from {generator} do not pass validate")
        entries += [{"slot": r["id"], "generator": generator, "text": r["text"]} for r in rows]
    random.Random(f"pilot-blind:{seed}").shuffle(entries)
    width = len(str(len(entries)))
    sheet, key = [], {}
    for number, entry in enumerate(entries, start=1):
        anon = f"P{number:0{width}d}"
        sheet.append({"id": anon, "language": "syr", "text": entry["text"]})
        key[anon] = {"slot": entry["slot"], "generator": entry["generator"]}
    (folder / "sheet.jsonl").write_text(jsonl_text(sheet), encoding="utf-8")
    (folder / ".blind-key.json").write_text(json.dumps(key, indent=2) + "\n", encoding="utf-8")
    print(f"wrote sheet.jsonl ({len(sheet)} drafts, anonymous ids) and the hidden key to {folder}")
    print("the owner rates sheet.jsonl in labeling/index.html (pilot mode) and saves ratings.jsonl beside it")


def reveal(record: bool, syrian_writer: str | None) -> None:
    folder = split_dir("pilot")
    key = json.loads((folder / ".blind-key.json").read_text(encoding="utf-8"))
    ratings = read_jsonl(folder / "ratings.jsonl")
    by_id = {}
    for row in ratings:
        if row.get("id") not in key:
            raise BenchmarkError(f"ratings.jsonl names an unknown id {row.get('id')!r}")
        if row.get("rating") not in RATINGS:
            raise BenchmarkError(f"{row['id']}: rating must be one of {', '.join(RATINGS)}")
        by_id[row["id"]] = row["rating"]
    unrated = sorted(set(key) - set(by_id))
    if unrated:
        raise BenchmarkError(f"{len(unrated)} drafts are not rated yet: {' '.join(unrated)}")
    counts = {g: Counter() for g in GENERATORS}
    for anon, rating in by_id.items():
        counts[key[anon]["generator"]][rating] += 1
    print("Pilot ratings per generator (Syrian, blind)")
    print(f"{'generator':<16}  {'usable':>6}  {'usable_after_edits':>18}  {'unusable':>8}  {'total':>5}")
    for g in GENERATORS:
        c = counts[g]
        print(f"{g:<16}  {c['usable']:>6}  {c['usable_after_edits']:>18}  {c['unusable']:>8}  {sum(c.values()):>5}")
    if record:
        if syrian_writer is None:
            raise BenchmarkError("--record needs the owner's decision: --syrian-writer both or a model id")
        manifest = load_manifest()
        manifest["pilot"] = {
            "revealed_at": dt.date.today().isoformat(),
            "ratings": {g: {r: counts[g][r] for r in RATINGS} for g in GENERATORS},
            "syrian_writer": syrian_writer,
        }
        save_manifest(manifest)
        print(f"recorded the pilot outcome (Syrian writer: {syrian_writer}) in the manifest")


def main(argv: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(prog="python -m review_emotion.benchmark.pilot", description=__doc__.split("\n")[0])
    sub = parser.add_subparsers(dest="command", required=True)
    b = sub.add_parser("blind", help="write the anonymous sheet and the hidden key")
    b.add_argument("--seed", type=int, default=DEFAULT_SEED)
    r = sub.add_parser("reveal", help="print ratings per generator")
    r.add_argument("--record", action="store_true", help="write the counts and the decision to the manifest")
    r.add_argument("--syrian-writer", choices=("both", *GENERATORS))
    args = parser.parse_args(argv)
    if args.command == "blind":
        run(lambda: blind(args.seed))
    else:
        run(lambda: reveal(args.record, args.syrian_writer))


if __name__ == "__main__":
    main()

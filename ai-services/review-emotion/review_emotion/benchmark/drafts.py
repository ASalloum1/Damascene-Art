"""Check generator drafts and merge them into the items the labelling tools load.

    python -m review_emotion.benchmark.drafts validate --split SPLIT --generator MODEL
    python -m review_emotion.benchmark.drafts merge --split SPLIT [--seed N]

``validate`` checks ``drafts.<generator>.jsonl`` against that generator's slots and prints
counts, rule names, failing ids and the file's sha256, never a review text.
``merge`` writes ``items.jsonl`` with the public fields only (id, split, language, source,
text), shuffled so languages, sources and generators are mixed.
"""

from __future__ import annotations

import argparse
import json
import random
import re
import unicodedata
from collections import Counter, defaultdict

from review_emotion.benchmark import GENERATORS, PUBLIC_ITEM_FIELDS, SPLITS
from review_emotion.benchmark.files import (
    BenchmarkError,
    jsonl_text,
    read_jsonl,
    require_dev_frozen,
    run,
    sha256_file,
    split_dir,
)

MIN_CHARS = 4
MAX_CHARS = 700
SCRIPT_SHARE = 0.9  # share of letters in the expected script, outside code-mixing slots
DEFAULT_SEED = 134

ARABIC_LETTER = re.compile(r"[ء-يٱ-ۓۺ-ۿݐ-ݿﭐ-﷿ﹰ-﻿]")
LATIN_LETTER = re.compile(r"[A-Za-zÀ-ɏ]")

RULES = ("missing", "unexpected_id", "duplicate_id", "extra_fields", "empty", "too_short", "too_long", "script", "duplicate_text")


def script_ok(text: str, language: str, code_mixing: bool) -> bool:
    arabic = len(ARABIC_LETTER.findall(text))
    latin = len(LATIN_LETTER.findall(text))
    if code_mixing:
        return arabic >= 2 and latin >= 2
    letters = arabic + latin
    if not letters:
        return False
    expected = latin if language == "en" else arabic
    return expected / letters >= SCRIPT_SHARE


def normalise(text: str) -> str:
    text = unicodedata.normalize("NFKC", text).casefold()
    return " ".join(re.sub(r"[^\w\s]", " ", text).split())


def check(slots: list[dict], rows: list[dict]) -> dict[str, list[str]]:
    """Return failing ids per rule for one generator's drafts against its slots."""
    failures: dict[str, list[str]] = defaultdict(list)
    by_id = {s["id"]: s for s in slots}
    seen: Counter = Counter()
    texts: dict[str, str] = {}
    for row in rows:
        row_id = str(row.get("id"))
        seen[row_id] += 1
        if row_id not in by_id:
            failures["unexpected_id"].append(row_id)
            continue
        if seen[row_id] > 1:
            failures["duplicate_id"].append(row_id)
            continue
        if set(row) != {"id", "text"}:
            failures["extra_fields"].append(row_id)
        text = row.get("text")
        if not isinstance(text, str) or not text.strip():
            failures["empty"].append(row_id)
            continue
        slot = by_id[row_id]
        if len(text.strip()) < MIN_CHARS:
            failures["too_short"].append(row_id)
        if len(text) > MAX_CHARS:
            failures["too_long"].append(row_id)
        if not script_ok(text, slot["language"], "code_mixing" in slot["edge_cases"]):
            failures["script"].append(row_id)
        key = normalise(text)
        if key in texts:
            failures["duplicate_text"].append(row_id)
        else:
            texts[key] = row_id
    failures["missing"] = sorted(set(by_id) - set(seen))
    return {rule: sorted(set(ids)) for rule, ids in failures.items() if ids}


def _slots(split: str) -> list[dict]:
    return read_jsonl(split_dir(split) / "slots.jsonl")


def _validate(split: str, generator: str) -> tuple[bool, list[dict]]:
    slots = [s for s in _slots(split) if s["generator"] == generator]
    if not slots:
        raise BenchmarkError(f"{generator} has no slots on {split}")
    path = split_dir(split) / f"drafts.{generator}.jsonl"
    rows = read_jsonl(path)
    failures = check(slots, rows)
    valid = len(slots) - len({i for ids in failures.values() for i in ids if i in {s["id"] for s in slots}})
    print(f"{split} drafts from {generator}: {len(slots)} slots, {len(rows)} lines, {valid} valid")
    print(f"sha256 {sha256_file(path)}  {path.name}")
    for rule in RULES:
        if rule in failures:
            print(f"  {rule}: {len(failures[rule])}  ids: {' '.join(failures[rule])}")
    return not failures, rows


def validate(split: str, generator: str) -> None:
    if split == "test":
        require_dev_frozen()
    ok, _ = _validate(split, generator)
    if not ok:
        raise SystemExit(1)
    print("ok")


def merge(split: str, seed: int) -> None:
    if split == "test":
        require_dev_frozen()
    slots = _slots(split)
    texts: dict[str, str] = {}
    for generator in GENERATORS:
        if not any(s["generator"] == generator for s in slots):
            continue
        ok, rows = _validate(split, generator)
        if not ok:
            raise BenchmarkError(f"drafts from {generator} do not pass validate")
        texts.update({row["id"]: row["text"] for row in rows})
    seen: dict[str, str] = {}
    for slot_id, text in texts.items():
        if normalise(text) in seen:
            raise BenchmarkError(f"the same text appears for {seen[normalise(text)]} and {slot_id}")
        seen[normalise(text)] = slot_id
    items = [{**{k: s[k] for k in PUBLIC_ITEM_FIELDS if k != "text"}, "text": texts[s["id"]]} for s in slots]
    random.Random(f"items:{split}:{seed}").shuffle(items)
    path = split_dir(split) / "items.jsonl"
    content = jsonl_text(items)
    if path.exists() and path.read_text(encoding="utf-8") != content:
        raise BenchmarkError("items.jsonl already exists with different content; the edit pass may depend on it")
    path.write_text(content, encoding="utf-8")
    counts = Counter((i["language"], i["source"]) for i in items)
    print(f"wrote {path.name}: {len(items)} items, sha256 {sha256_file(path)}")
    for (language, source), n in sorted(counts.items()):
        print(f"  {language} {source}: {n}")


def main(argv: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(prog="python -m review_emotion.benchmark.drafts", description=__doc__.split("\n")[0])
    sub = parser.add_subparsers(dest="command", required=True)
    v = sub.add_parser("validate", help="check one generator's drafts")
    v.add_argument("--split", required=True, choices=SPLITS)
    v.add_argument("--generator", required=True, choices=GENERATORS)
    m = sub.add_parser("merge", help="write items.jsonl from every generator's drafts")
    m.add_argument("--split", required=True, choices=("dev", "test"))
    m.add_argument("--seed", type=int, default=DEFAULT_SEED)
    args = parser.parse_args(argv)
    if args.command == "validate":
        run(lambda: validate(args.split, args.generator))
    else:
        run(lambda: merge(args.split, args.seed))


if __name__ == "__main__":
    main()

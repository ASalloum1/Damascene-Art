"""Freeze a split: write gold.jsonl and its record in the committed manifest.

    python -m review_emotion.benchmark.freeze --split dev|test

Gold comes from the owner's edited text (``edited.jsonl``), annotator A's labels, the slot
metadata and, on test, the owner's adjudication of the second-labeller sample. The manifest
record keeps the sha256 of every input and of gold, the guideline and questions hashes at
freeze, and each generator's run record. A frozen split is never frozen again.

The dev freeze also freezes the guideline and the questions: the test split cannot be opened
or frozen until it exists, and a later change to either file must be in the change log.

Refusals: missing or extra items, labels that are not six 0/1 values, a missing generator
record, an edit flag on a draft whose text was not changed, and on test a missing agreement
report or an undecided adjudication line. ``unclear`` ticks do not block; their count is recorded.
"""

from __future__ import annotations

import argparse
import datetime as dt
import json
from collections import Counter
from pathlib import Path
from typing import Any

from review_emotion import EMOTIONS
from review_emotion.benchmark import GENERATORS, LANGUAGES, SOURCES, files
from review_emotion.benchmark.agreement import read_labels
from review_emotion.benchmark.files import (
    BenchmarkError,
    jsonl_text,
    load_manifest,
    read_jsonl,
    relative_to_repo,
    require_dev_frozen,
    run,
    save_manifest,
    sha256_file,
    split_dir,
)

EDIT_FLAGS = ("not_realistic", "edge_case_missing")


def _valid_vector(vector: Any) -> bool:
    return isinstance(vector, dict) and list(vector) == list(EMOTIONS) and set(vector.values()) <= {0, 1}


def _edited(folder: Path, slots: dict[str, dict]) -> tuple[dict[str, dict], dict[str, Any]]:
    items = {row["id"]: row for row in read_jsonl(folder / "items.jsonl")}
    edited = {}
    for row in read_jsonl(folder / "edited.jsonl"):
        if row.get("id") in edited:
            raise BenchmarkError(f"edited.jsonl holds {row.get('id')} twice")
        edited[row.get("id")] = row
    if set(edited) != set(slots):
        raise BenchmarkError(f"edited.jsonl must hold every slot once: {len(set(slots) - set(edited))} missing, {len(set(edited) - set(slots))} unknown")
    changed: Counter = Counter()
    flags: Counter = Counter()
    flags_per_generator: dict[str, Counter] = {g: Counter() for g in GENERATORS}
    for item_id, row in edited.items():
        slot = slots[item_id]
        if any(row.get(k) != slot[k] for k in ("split", "language", "source")):
            raise BenchmarkError(f"{item_id}: split, language or source differs from its slot")
        if not isinstance(row.get("text"), str) or not row["text"].strip():
            raise BenchmarkError(f"{item_id}: empty text after the edit pass")
        row_flags = row.get("flags") or []
        unknown = set(row_flags) - set(EDIT_FLAGS)
        if unknown:
            raise BenchmarkError(f"{item_id}: unknown edit flag {sorted(unknown)}")
        was_changed = row["text"] != items[item_id]["text"]
        if row_flags and not was_changed:
            raise BenchmarkError(f"{item_id} is flagged {row_flags} but its text was not changed; rewrite or redraft it first")
        changed[slot["generator"]] += was_changed
        flags.update(row_flags)
        flags_per_generator[slot["generator"]].update(row_flags)
    summary = {
        "changed": sum(changed.values()),
        "changed_per_generator": {g: changed[g] for g in GENERATORS},
        "flags": dict(flags),
        "flags_per_generator": {g: dict(c) for g, c in flags_per_generator.items()},
    }
    return edited, summary


def _adjudicated(folder: Path, labels_a: dict[str, dict]) -> tuple[dict[str, dict], dict[str, Any], dict[str, str]]:
    for name in ("sample.json", "labels.B.jsonl", "agreement.json", "adjudication.jsonl"):
        if not (folder / name).exists():
            raise BenchmarkError(f"{name} is missing: run the sample, B's labelling, the agreement report and the adjudication first")
    ids = json.loads((folder / "sample.json").read_text(encoding="utf-8"))["ids"]
    labels_b = read_labels(folder / "labels.B.jsonl", "B")
    if set(labels_b) != set(ids):
        raise BenchmarkError(f"labels.B.jsonl must cover exactly the {len(ids)} sampled items")
    disagree = {i for i in ids if labels_a[i]["labels"] != labels_b[i]["labels"]}
    rows = {row["id"]: row for row in read_jsonl(folder / "adjudication.jsonl")}
    if set(rows) != disagree:
        raise BenchmarkError(f"adjudication.jsonl must list exactly the {len(disagree)} disagreeing items")
    finals = {}
    for item_id, row in rows.items():
        if row.get("decided") is not True or not str(row.get("adjudicator", "")).strip():
            raise BenchmarkError(f"{item_id}: the adjudication is not decided (set final, decided: true and adjudicator)")
        if not _valid_vector(row.get("final")):
            raise BenchmarkError(f"{item_id}: final needs the six emotions in order, each 0 or 1")
        finals[item_id] = row["final"]
    summary = {
        "sample_items": len(ids),
        "disagreements": len(disagree),
        "changed_from_a": sum(finals[i] != labels_a[i]["labels"] for i in finals),
    }
    hashes = {name: sha256_file(folder / name) for name in ("sample.json", "agreement.json", "adjudication.jsonl")}
    return finals, summary, hashes


def freeze(split: str) -> None:
    manifest = load_manifest()
    if manifest.get("splits", {}).get(split, {}).get("frozen_at"):
        raise BenchmarkError(f"{split} is already frozen; a frozen split never changes")
    if split == "test":
        require_dev_frozen()
    folder = split_dir(split)
    slots = {s["id"]: s for s in read_jsonl(folder / "slots.jsonl")}
    edited, edit_summary = _edited(folder, slots)

    labels_a = read_labels(folder / "labels.A.jsonl", "A")
    if set(labels_a) != set(slots):
        raise BenchmarkError(f"annotator A must label every item: {len(set(slots) - set(labels_a))} missing, {len(set(labels_a) - set(slots))} unknown")

    generators_path = folder / "generators.json"
    records = json.loads(generators_path.read_text(encoding="utf-8")) if generators_path.exists() else {}
    used = sorted({s["generator"] for s in slots.values()}, key=GENERATORS.index)
    missing = [g for g in used if g not in records]
    if missing:
        raise BenchmarkError(f"no generator record for {', '.join(missing)} (python -m review_emotion.benchmark.prompt record)")
    drafts_sha = {}
    for g in used:
        path = folder / f"drafts.{g}.jsonl"
        if not path.exists():
            raise BenchmarkError(f"{path.name} is missing")
        drafts_sha[g] = sha256_file(path)

    finals: dict[str, dict] = {}
    extra: dict[str, Any] = {}
    if split == "test":
        finals, adjudication, hashes = _adjudicated(folder, labels_a)
        extra = {
            "sample_sha256": hashes["sample.json"],
            "agreement_sha256": hashes["agreement.json"],
            "adjudication_sha256": hashes["adjudication.jsonl"],
            "adjudication": adjudication,
        }

    gold = []
    for item_id in sorted(slots):
        slot = slots[item_id]
        gold.append(
            {
                "id": item_id,
                "split": split,
                "language": slot["language"],
                "source": slot["source"],
                "stars": slot["stars"],
                "text": edited[item_id]["text"],
                "labels": finals.get(item_id, labels_a[item_id]["labels"]),
                "edge_cases": slot["edge_cases"],
                "generator": slot["generator"],
            }
        )
    gold_path = folder / "gold.jsonl"
    gold_path.write_text(jsonl_text(gold), encoding="utf-8")

    questions = json.loads(files.QUESTIONS_PATH.read_text(encoding="utf-8"))
    per_generator = Counter(s["generator"] for s in slots.values())
    labels_sha = {"A": sha256_file(folder / "labels.A.jsonl")}
    if split == "test":
        labels_sha["B"] = sha256_file(folder / "labels.B.jsonl")
    record = {
        "items": len(gold),
        "frozen_at": dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "gold_sha256": sha256_file(gold_path),
        "slots_sha256": sha256_file(folder / "slots.jsonl"),
        "items_sha256": sha256_file(folder / "items.jsonl"),
        "edited_sha256": sha256_file(folder / "edited.jsonl"),
        "drafts_sha256": drafts_sha,
        "labels_sha256": labels_sha,
        **extra,
        "guideline": {"path": relative_to_repo(files.GUIDELINE_PATH), "sha256": sha256_file(files.GUIDELINE_PATH)},
        "questions": {"path": relative_to_repo(files.QUESTIONS_PATH), "sha256": sha256_file(files.QUESTIONS_PATH), "version": questions.get("version")},
        "generators": {g: {**records[g], "items": per_generator[g]} for g in used},
        "edit_pass": edit_summary,
        "unclear_a": sum(row["unclear"] for row in labels_a.values()),
    }
    manifest.setdefault("splits", {})[split] = record
    save_manifest(manifest)
    _print_summary(split, gold, record)


def _print_summary(split: str, gold: list[dict], record: dict[str, Any]) -> None:
    print(f"froze {split}: {len(gold)} items, gold sha256 {record['gold_sha256']}")
    print(f"guideline sha256 {record['guideline']['sha256']}  questions sha256 {record['questions']['sha256']}")
    cells = Counter((g["language"], g["source"]) for g in gold)
    for language in LANGUAGES:
        if any(g["language"] == language for g in gold):
            print(f"  {language}: " + ", ".join(f"{s} {cells[(language, s)]}" for s in SOURCES))
    print("  gold positives: " + ", ".join(f"{e} {sum(g['labels'][e] for g in gold)}" for e in EMOTIONS))
    neutral = sum(not any(g["labels"].values()) for g in gold)
    multi = sum(sum(g["labels"].values()) >= 2 for g in gold)
    print(f"  neutral {neutral} ({neutral / len(gold):.0%}), multi-label {multi} ({multi / len(gold):.0%}), unclear ticks by A {record['unclear_a']}")
    edits = record["edit_pass"]
    print(f"  edit pass: {edits['changed']} texts changed {edits['changed_per_generator']}, flags {edits['flags']}")
    if "adjudication" in record:
        print(f"  adjudication: {record['adjudication']}")
    print(f"recorded in {files.manifest_path()}")


def main(argv: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(prog="python -m review_emotion.benchmark.freeze", description=__doc__.split("\n")[0])
    parser.add_argument("--split", required=True, choices=("dev", "test"))
    args = parser.parse_args(argv)
    run(lambda: freeze(args.split))


if __name__ == "__main__":
    main()

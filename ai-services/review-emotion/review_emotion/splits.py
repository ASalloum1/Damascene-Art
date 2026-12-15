"""The GoEmotions sample and the pooled, stratified 85/15 Train/Validation split (#94 §4).

The pool is SemEval-2018 E-c train + dev (Arabic and English) after the Ekman collapse, plus a
capped, stratified GoEmotions sample. The SemEval-2018 test never enters it. The committed result
is an ID-only manifest (`splits/manifest.json`) plus aggregate label counts
(`splits/label-stats.json`); corpus text stays in `<data>/corpora`.

    python -m review_emotion.splits make
"""

import argparse
import json
import random
import sys
from collections import Counter, defaultdict
from collections.abc import Callable, Hashable, Iterable
from pathlib import Path

from review_emotion import EMOTIONS, corpora
from review_emotion.ekman import SEMEVAL_TO_EKMAN, collapse, goemotions_rule

SEED = 134
VALIDATION_FRACTION = 0.15
# Seven strata (six emotions + neutral) of at most 400 rows: 2,800 English rows, no more than the
# 2,850 Arabic rows SemEval contributes. 400 is below the smallest stratum (fear, 699 rows), so
# every stratum is filled to the same size. Rationale in docs/academic/review-emotion/data-and-splits.md.
GOEMOTIONS_CAP = 400
# A label combination with fewer rows than this in one corpus is stratified by its rarest emotion.
MIN_COMBINATION_STRATUM = 20
CORPORA = ("semeval-ar", "semeval-en", "goemotions")
SPLITS_DIR = Path(__file__).resolve().parents[1] / "splits"


class SplitError(RuntimeError):
    """The manifest and the corpora disagree."""


def prepare_goemotions(rows: Iterable[dict], rule: dict[str, str]) -> tuple[list[dict], dict[str, int]]:
    """Attach the Ekman labels to GoEmotions rows.

    `neutral` alone becomes all zeros. A row labelled both neutral and an emotion contradicts
    "neutral = no emotion" and is left out (counted in the second return value).
    """
    kept, excluded = [], Counter()
    for row in rows:
        labels = row["labels"]
        if "neutral" in labels and len(labels) > 1:
            excluded["neutral_plus_emotion"] += 1
            continue
        ekman = collapse({name: 1 for name in labels if name != "neutral"}, rule)
        kept.append({**row, "corpus": "goemotions", "ekman": ekman})
    return kept, dict(excluded)


def _positives(row: dict) -> list[str]:
    return [e for e in EMOTIONS if row["ekman"][e]]


def _rarest(row: dict, counts: Counter) -> str:
    positives = _positives(row)
    if not positives:
        return "neutral"
    return min(positives, key=lambda e: (counts[e], EMOTIONS.index(e)))


def _emotion_counts(rows: Iterable[dict]) -> Counter:
    return Counter(e for row in rows for e in _positives(row))


def sample_goemotions(rows: list[dict], cap: int, seed: int) -> tuple[list[dict], dict[str, int]]:
    """At most `cap` rows per stratum; the stratum is the rarest Ekman emotion of a row, or neutral."""
    counts = _emotion_counts(rows)
    strata: dict[str, list[dict]] = defaultdict(list)
    for row in sorted(rows, key=lambda r: r["id"]):
        strata[_rarest(row, counts)].append(row)
    rng = random.Random(seed)
    sample, sizes = [], {}
    for name in sorted(strata):
        members = strata[name]
        rng.shuffle(members)
        sample.extend(members[:cap])
        sizes[name] = min(cap, len(members))
    return sorted(sample, key=lambda r: r["id"]), dict(sorted(sizes.items(), key=lambda kv: -kv[1]))


def stratified_split(
    rows: list[dict], key: Callable[[dict], Hashable], fraction: float, seed: int
) -> dict[str, str]:
    """Assign each row id to "train" or "validation": round(fraction × n) of every stratum to validation."""
    strata: dict[Hashable, list[str]] = defaultdict(list)
    for row in rows:
        strata[key(row)].append(row["id"])
    rng = random.Random(seed)
    assignment = {}
    for name in sorted(strata):
        ids = sorted(strata[name])
        rng.shuffle(ids)
        cut = int(fraction * len(ids) + 0.5)
        for position, row_id in enumerate(ids):
            assignment[row_id] = "validation" if position < cut else "train"
    return assignment


def _pool_key(rows: list[dict]) -> Callable[[dict], tuple[str, str]]:
    counts = _emotion_counts(rows)
    combination = lambda row: "+".join(_positives(row)) or "neutral"
    sizes = Counter((row["corpus"], combination(row)) for row in rows)

    def key(row: dict) -> tuple[str, str]:
        exact = (row["corpus"], combination(row))
        return exact if sizes[exact] >= MIN_COMBINATION_STRATUM else (row["corpus"], "rare:" + _rarest(row, counts))

    return key


def _collapse_semeval(semeval: dict[tuple[str, str], list[dict]], splits: Iterable[str]):
    kept, removed = [], {f"semeval-{lang}": {} for lang in ("ar", "en")}
    for language in ("ar", "en"):
        for split in splits:
            corpus = f"semeval-{language}"
            gone = []
            for row in semeval[(language, split)]:
                ekman = collapse(row["labels"], SEMEVAL_TO_EKMAN)
                if ekman is None:
                    gone.append(row["id"])
                else:
                    kept.append({**row, "corpus": corpus, "ekman": ekman})
            removed[corpus][split] = sorted(gone)
    return kept, removed


def build_manifest(
    semeval: dict[tuple[str, str], list[dict]],
    goemotions_train: list[dict],
    rule: dict[str, str],
    seed: int = SEED,
    cap: int = GOEMOTIONS_CAP,
) -> dict:
    """The ID-only split manifest. `semeval` maps (language, split) to `corpora.load_semeval` rows."""
    pool, removed = _collapse_semeval(semeval, ("train", "dev"))
    _, removed_test = _collapse_semeval(semeval, ("test",))
    for corpus in removed:
        removed[corpus]["test"] = removed_test[corpus]["test"]
    prepared, excluded = prepare_goemotions(goemotions_train, rule)
    sample, strata = sample_goemotions(prepared, cap=cap, seed=seed)
    pool += sample
    duplicates = [i for i, n in Counter(row["id"] for row in pool).items() if n > 1]
    if duplicates:
        raise SplitError(f"build_manifest: {len(duplicates)} id(s) occur more than once in the pool")
    assignment = stratified_split(pool, key=_pool_key(pool), fraction=VALIDATION_FRACTION, seed=seed)
    rows = {part: {corpus: [] for corpus in CORPORA} for part in ("train", "validation")}
    for row in sorted(pool, key=lambda r: r["id"]):
        rows[assignment[row["id"]]][row["corpus"]].append(row["id"])
    return {
        "seed": seed,
        "validation_fraction": VALIDATION_FRACTION,
        "min_combination_stratum": MIN_COMBINATION_STRATUM,
        "goemotions": {"source_split": "train", "cap_per_stratum": cap, "strata": strata, "excluded": excluded},
        "rows": rows,
        "removed_newly_empty": removed,
    }


def pool_rows(
    manifest: dict, semeval: dict[tuple[str, str], list[dict]], goemotions_train: list[dict], rule: dict[str, str]
) -> dict[str, list[dict]]:
    """Resolve the manifest's ids to rows with text and Ekman labels: {"train": [...], "validation": [...]}."""
    available, _ = _collapse_semeval(semeval, ("train", "dev"))
    prepared, _ = prepare_goemotions(goemotions_train, rule)
    by_id = {row["id"]: row for row in available + prepared}
    out, missing = {}, 0
    for part, by_corpus in manifest["rows"].items():
        out[part] = []
        for corpus, ids in by_corpus.items():
            for row_id in ids:
                row = by_id.get(row_id)
                if row is None or row["corpus"] != corpus:
                    missing += 1
                else:
                    out[part].append(row)
    if missing:
        raise SplitError(f"pool_rows: {missing} id(s) in the manifest are not in the verified corpora")
    return out


def label_stats(groups: dict[str, list[dict]]) -> dict[str, dict]:
    """Aggregate counts per group: rows, positives per emotion, neutral rows, multi-label rows."""
    stats = {}
    for name, rows in groups.items():
        counts = _emotion_counts(rows)
        stats[name] = {
            "n": len(rows),
            "positives": {e: counts[e] for e in EMOTIONS},
            "neutral": sum(1 for row in rows if not _positives(row)),
            "multi_label": sum(1 for row in rows if len(_positives(row)) > 1),
        }
    return stats


def load_corpora(root: Path | None = None) -> tuple[dict, list[dict], dict[str, str]]:
    """(SemEval rows by (language, split), GoEmotions train rows, GoEmotions rule), all hash-checked."""
    base = corpora.corpora_dir(root)
    semeval = {
        (language, split): corpora.load_semeval(base / corpora.SEMEVAL_ZIP, language, split)
        for language in ("ar", "en")
        for split in ("train", "dev", "test")
    }
    folder = base / corpora.GOEMOTIONS_DIR
    rule = goemotions_rule(corpora.load_goemotions_mapping(folder))
    return semeval, corpora.load_goemotions(folder, "train"), rule


def load_manifest(path: Path | None = None) -> dict:
    return json.loads((path or SPLITS_DIR / "manifest.json").read_text(encoding="utf-8"))


def semeval_test(semeval: dict[tuple[str, str], list[dict]]) -> list[dict]:
    """The SemEval-2018 test after the same collapse, newly empty rows removed (the domain-shift reading)."""
    rows, _ = _collapse_semeval(semeval, ("test",))
    return rows


def make(root: Path | None = None, out_dir: Path = SPLITS_DIR) -> None:
    semeval, goemotions_train, rule = load_corpora(root)
    manifest = build_manifest(semeval, goemotions_train, rule)
    manifest = {
        "about": "ID-only Train/Validation split for #134 (decision #94 §4). No corpus text.",
        "sources": {
            "semeval2018_ec": {"url": corpora.SEMEVAL_URL, "sha256": corpora.SEMEVAL_SHA256},
            "goemotions": {"commit": corpora.GOEMOTIONS_COMMIT, "sha256": corpora.GOEMOTIONS_SHA256},
        },
        "ekman_rule": {"semeval2018_ec": SEMEVAL_TO_EKMAN, "goemotions": "official ekman_mapping.json"},
        **manifest,
    }
    pool = pool_rows(manifest, semeval, goemotions_train, rule)
    groups = {}
    for part in ("train", "validation"):
        for corpus in CORPORA:
            groups[f"{part}/{corpus}"] = [row for row in pool[part] if row["corpus"] == corpus]
        groups[f"{part}/all"] = pool[part]
    test = semeval_test(semeval)
    for language in ("ar", "en"):
        groups[f"semeval_test/{language}"] = [row for row in test if row["language"] == language]
    groups["semeval_test/all"] = test
    out_dir.mkdir(parents=True, exist_ok=True)
    (out_dir / "manifest.json").write_text(json.dumps(manifest, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    (out_dir / "label-stats.json").write_text(json.dumps(label_stats(groups), indent=1) + "\n", encoding="utf-8")


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="python -m review_emotion.splits")
    parser.add_argument("command", choices=["make"])
    parser.parse_args(argv)
    make()
    print(f"wrote {SPLITS_DIR / 'manifest.json'} and {SPLITS_DIR / 'label-stats.json'}")
    return 0


if __name__ == "__main__":
    sys.exit(main())

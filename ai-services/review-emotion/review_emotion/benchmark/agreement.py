"""Inter-annotator agreement on the 60-item second-labeller sample (#120 owner decision 10).

    python -m review_emotion.benchmark.agreement sample [--seed N] [--per-language 20]
    python -m review_emotion.benchmark.agreement report [--resamples 1000] [--seed N]
    python -m review_emotion.benchmark.agreement adjudication

``sample`` picks the items from the generator's **intended** labels (never annotator A's), so
every emotion has positives in every language, and writes ``sample.json`` and the subset
``items.B.jsonl`` from ``edited.jsonl`` in a fresh order. ``report`` prints per-label Cohen's
kappa with bootstrap 95% intervals, their mean over the labels where kappa is defined, a
neutral column and Krippendorff's alpha with MASI distance, and saves the same aggregates to
``agreement.json``. Kappa uses the labels before adjudication. ``adjudication`` lists the
sample items where A and B disagree for the owner to decide: ``adjudication.jsonl`` (undecided,
no text) and ``adjudication.sheet.jsonl`` (id, edited text, the disagreeing emotions and both
label sets, never the intended labels) for ``labeling/adjudicate.html``, whose export replaces
``adjudication.jsonl``.
"""

from __future__ import annotations

import argparse
import json
import math
import random
import warnings
from collections import Counter
from pathlib import Path
from typing import Any, Sequence

import numpy as np
from nltk.metrics.agreement import AnnotationTask
from nltk.metrics.distance import masi_distance
from sklearn.metrics import cohen_kappa_score

from review_emotion import EMOTIONS
from review_emotion.benchmark import LANGUAGES, PUBLIC_ITEM_FIELDS
from review_emotion.benchmark.files import (
    BenchmarkError,
    jsonl_text,
    read_jsonl,
    require_dev_frozen,
    run,
    split_dir,
)

DEFAULT_SEED = 134
MIN_POSITIVES_PER_LANGUAGE = 4
MIN_NEUTRAL_PER_LANGUAGE = 3


# ---------- statistics ----------


def kappa(a: Sequence[int], b: Sequence[int]) -> float:
    """Cohen's kappa for one binary label; nan when it is undefined (both annotators constant and equal)."""
    with warnings.catch_warnings():
        warnings.simplefilter("ignore")
        return float(cohen_kappa_score(list(a), list(b), labels=[0, 1]))


def _masi(x: frozenset, y: frozenset) -> float:
    # nltk 3.10.4's masi_distance divides by zero when both sets are empty (both neutral): that is agreement.
    return 0.0 if x == y else masi_distance(x, y)


def alpha_masi(a: Sequence[set[str]], b: Sequence[set[str]]) -> float:
    data = [(coder, str(i), frozenset(labels)) for coder, sets in (("A", a), ("B", b)) for i, labels in enumerate(sets)]
    try:
        return float(AnnotationTask(data=data, distance=_masi).alpha())
    except ZeroDivisionError:  # no disagreement is possible (a single value overall)
        return math.nan


def _columns(vectors: Sequence[dict[str, int]]) -> dict[str, np.ndarray]:
    cols = {e: np.array([v[e] for v in vectors], dtype=int) for e in EMOTIONS}
    cols["neutral"] = (np.stack([cols[e] for e in EMOTIONS]).sum(axis=0) == 0).astype(int)
    return cols


def _mean_defined(values: dict[str, float]) -> tuple[float, int]:
    defined = [values[e] for e in EMOTIONS if not math.isnan(values[e])]
    return (float(np.mean(defined)) if defined else math.nan), len(defined)


def statistics(a: Sequence[dict[str, int]], b: Sequence[dict[str, int]], resamples: int = 1000, seed: int = DEFAULT_SEED) -> dict[str, Any]:
    if len(a) != len(b) or not a:
        raise BenchmarkError("the two label lists must be non-empty and the same length")
    ca, cb = _columns(a), _columns(b)
    n = len(a)
    point = {k: kappa(ca[k], cb[k]) for k in ca}
    mean, covered = _mean_defined(point)

    rng = np.random.default_rng(seed)
    boot = {k: [] for k in ca}
    boot_mean = []
    for _ in range(resamples):
        idx = rng.integers(0, n, size=n)
        sample = {k: kappa(ca[k][idx], cb[k][idx]) for k in ca}
        for k, v in sample.items():
            boot[k].append(v)
        boot_mean.append(_mean_defined(sample)[0])

    def ci(values: list[float]) -> list[float]:
        arr = np.array(values, dtype=float)
        if np.all(np.isnan(arr)):
            return [math.nan, math.nan]
        return [float(np.nanpercentile(arr, 2.5)), float(np.nanpercentile(arr, 97.5))]

    labels = {}
    for k in ca:
        labels[k] = {
            "kappa": point[k],
            "kappa_defined": not math.isnan(point[k]),
            "ci95": ci(boot[k]),
            "defined_resamples": int(np.sum(~np.isnan(np.array(boot[k], dtype=float)))),
            "percent_agreement": float(np.mean(ca[k] == cb[k])),
            "positives_a": int(ca[k].sum()),
            "positives_b": int(cb[k].sum()),
            "n": n,
        }
    sets_a = [{e for e in EMOTIONS if v[e]} for v in a]
    sets_b = [{e for e in EMOTIONS if v[e]} for v in b]
    return {
        "n_items": n,
        "labels": labels,
        "mean_kappa": {"value": mean, "labels_covered": covered, "ci95": ci(boot_mean)},
        "alpha_masi": alpha_masi(sets_a, sets_b),
        "bootstrap": {"resamples": resamples, "seed": seed, "unit": "item"},
        "note": "Kappa on labels before adjudication; mean over the emotions where kappa is defined.",
    }


def format_report(stats: dict[str, Any]) -> str:
    def num(x: float) -> str:
        return "undefined" if math.isnan(x) else f"{x:.3f}"

    lines = [f"Agreement on {stats['n_items']} items (annotators A and B, before adjudication)", ""]
    lines.append(f"{'label':<9} {'kappa':>9}  {'95% CI':>17}  {'agree':>6}  {'pos A':>5}  {'pos B':>5}")
    for k, row in stats["labels"].items():
        interval = "n/a" if math.isnan(row["ci95"][0]) else f"[{row['ci95'][0]:.2f}, {row['ci95'][1]:.2f}]"
        kap = num(row["kappa"]) if row["kappa_defined"] else "undefined (no positives)"
        lines.append(f"{k:<9} {kap:>9}  {interval:>17}  {row['percent_agreement']:>6.0%}  {row['positives_a']:>5}  {row['positives_b']:>5}")
    m = stats["mean_kappa"]
    interval = "n/a" if math.isnan(m["ci95"][0]) else f"[{m['ci95'][0]:.2f}, {m['ci95'][1]:.2f}]"
    lines += [
        "",
        f"mean kappa over {m['labels_covered']} of 6 emotions: {num(m['value'])}  95% CI {interval}",
        f"alpha_masi (Krippendorff, MASI distance, whole label sets): {num(stats['alpha_masi'])}",
        f"bootstrap: {stats['bootstrap']['resamples']} item resamples, seed {stats['bootstrap']['seed']}",
    ]
    return "\n".join(lines)


# ---------- files ----------


def read_labels(path: Path, annotator: str) -> dict[str, dict[str, Any]]:
    rows = read_jsonl(path)
    out: dict[str, dict[str, Any]] = {}
    for number, row in enumerate(rows, start=1):
        labels = row.get("labels")
        if row.get("annotator") != annotator:
            raise BenchmarkError(f"{path.name} line {number}: annotator must be {annotator}")
        if not isinstance(labels, dict) or list(labels) != list(EMOTIONS) or set(labels.values()) - {0, 1}:
            raise BenchmarkError(f"{path.name} line {number}: labels need the six emotions in order, each 0 or 1")
        if not isinstance(row.get("unclear"), bool):
            raise BenchmarkError(f"{path.name} line {number}: unclear must be true or false")
        if row.get("id") in out:
            raise BenchmarkError(f"{path.name}: {row.get('id')} is labelled twice")
        out[row["id"]] = row
    return out


def select_sample(slots: list[dict], per_language: int, seed: int) -> list[str]:
    """Choose items by intended labels: positives for every emotion and some neutral in each language."""
    rng = random.Random(f"agreement-sample:{seed}")
    chosen: list[str] = []
    for language in LANGUAGES:
        pool = [s for s in slots if s["language"] == language]
        if len(pool) < per_language:
            raise BenchmarkError(f"{language} has {len(pool)} items, fewer than {per_language}")
        rng.shuffle(pool)
        picked: list[dict] = []
        counts: Counter = Counter()

        def deficit_gain(slot: dict) -> int:
            labels = [e for e in EMOTIONS if slot["intended"][e]]
            if not labels:
                return int(counts["neutral"] < MIN_NEUTRAL_PER_LANGUAGE)
            return sum(counts[e] < MIN_POSITIVES_PER_LANGUAGE for e in labels)

        while len(picked) < per_language:
            remaining = [s for s in pool if s not in picked]
            best = max(remaining, key=deficit_gain)  # first of the shuffled pool on ties
            if deficit_gain(best) == 0:
                break
            picked.append(best)
            labels = [e for e in EMOTIONS if best["intended"][e]] or ["neutral"]
            counts.update(labels)
        picked += [s for s in pool if s not in picked][: per_language - len(picked)]
        chosen += [s["id"] for s in picked]
    return chosen


def sample(split: str, per_language: int, seed: int) -> None:
    if split == "test":
        require_dev_frozen()
    folder = split_dir(split)
    slots = read_jsonl(folder / "slots.jsonl")
    ids = select_sample(slots, per_language, seed)
    edited = {row["id"]: row for row in read_jsonl(folder / "edited.jsonl")}
    missing = [i for i in ids if i not in edited]
    if missing:
        raise BenchmarkError(f"edited.jsonl lacks {len(missing)} sampled items; finish the edit pass first")
    subset = [{k: edited[i][k] for k in PUBLIC_ITEM_FIELDS} for i in ids]
    random.Random(f"items-B:{seed}").shuffle(subset)
    for name in ("sample.json", "items.B.jsonl"):
        if (folder / name).exists():
            raise BenchmarkError(f"{name} already exists; the second labeller may be working on it")
    (folder / "sample.json").write_text(
        json.dumps({"seed": seed, "per_language": per_language, "selected_from": "intended labels", "ids": ids}, indent=2) + "\n",
        encoding="utf-8",
    )
    (folder / "items.B.jsonl").write_text(jsonl_text(subset), encoding="utf-8")
    by_id = {s["id"]: s for s in slots}
    chosen = [by_id[i] for i in ids]
    print(f"sample: {len(ids)} items from intended labels, seed {seed}; wrote sample.json and items.B.jsonl")
    print(f"{'language':<9} {'items':>5} {'neutral':>7}  " + "  ".join(f"{e:>8}" for e in EMOTIONS))
    for language in LANGUAGES:
        group = [s for s in chosen if s["language"] == language]
        neutral = sum(not any(s["intended"].values()) for s in group)
        print(f"{language:<9} {len(group):>5} {neutral:>7}  " + "  ".join(f"{sum(s['intended'][e] for s in group):>8}" for e in EMOTIONS))


def _paired(split: str) -> tuple[list[str], dict, dict]:
    folder = split_dir(split)
    ids = json.loads((folder / "sample.json").read_text(encoding="utf-8"))["ids"]
    a = read_labels(folder / "labels.A.jsonl", "A")
    b = read_labels(folder / "labels.B.jsonl", "B")
    missing_a = [i for i in ids if i not in a]
    if missing_a:
        raise BenchmarkError(f"annotator A has not labelled {len(missing_a)} sampled items")
    if set(b) != set(ids):
        raise BenchmarkError(f"labels.B.jsonl must cover exactly the {len(ids)} sampled items")
    return ids, a, b


def _strict(value: Any) -> Any:
    """Undefined statistics become null so agreement.json is strict JSON."""
    if isinstance(value, float) and math.isnan(value):
        return None
    if isinstance(value, dict):
        return {k: _strict(v) for k, v in value.items()}
    if isinstance(value, list):
        return [_strict(v) for v in value]
    return value


def report(split: str, resamples: int, seed: int) -> None:
    if split == "test":
        require_dev_frozen()
    ids, a, b = _paired(split)
    stats = statistics([a[i]["labels"] for i in ids], [b[i]["labels"] for i in ids], resamples, seed)
    print(format_report(stats))
    path = split_dir(split) / "agreement.json"
    path.write_text(json.dumps(_strict(stats), indent=2) + "\n", encoding="utf-8")
    print(f"\nwrote {path.name}")


def adjudication(split: str) -> None:
    if split == "test":
        require_dev_frozen()
    ids, a, b = _paired(split)
    folder = split_dir(split)
    path = folder / "adjudication.jsonl"
    if path.exists():
        raise BenchmarkError("adjudication.jsonl already exists; it may hold the owner's decisions")
    edited = {row["id"]: row for row in read_jsonl(folder / "edited.jsonl")}
    rows, sheet = [], []
    for i in ids:
        differ = [e for e in EMOTIONS if a[i]["labels"][e] != b[i]["labels"][e]]
        if differ:
            rows.append({"id": i, "disagree": differ, "A": a[i]["labels"], "B": b[i]["labels"], "final": dict(a[i]["labels"]),
                         "decided": False, "adjudicator": "", "note": ""})
            sheet.append({"id": i, "text": edited[i]["text"], "disagree": differ, "A": a[i]["labels"], "B": b[i]["labels"]})
    path.write_text(jsonl_text(rows), encoding="utf-8")
    (folder / "adjudication.sheet.jsonl").write_text(jsonl_text(sheet), encoding="utf-8")
    print(f"wrote {path.name} and adjudication.sheet.jsonl: {len(rows)} of {len(ids)} sampled items disagree on at least one emotion")
    print("the owner opens the sheet in labeling/adjudicate.html and saves its export as adjudication.jsonl in place of this one;")
    print("the freeze refuses undecided lines")


def main(argv: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(prog="python -m review_emotion.benchmark.agreement", description=__doc__.split("\n")[0])
    parser.add_argument("--split", default="test", choices=("dev", "test"))
    sub = parser.add_subparsers(dest="command", required=True)
    s = sub.add_parser("sample", help="choose the second labeller's items")
    s.add_argument("--seed", type=int, default=DEFAULT_SEED)
    s.add_argument("--per-language", type=int, default=20)
    r = sub.add_parser("report", help="print and save the agreement statistics")
    r.add_argument("--resamples", type=int, default=1000)
    r.add_argument("--seed", type=int, default=DEFAULT_SEED)
    sub.add_parser("adjudication", help="list the disagreements for the owner")
    args = parser.parse_args(argv)
    if args.command == "sample":
        run(lambda: sample(args.split, args.per_language, args.seed))
    elif args.command == "report":
        run(lambda: report(args.split, args.resamples, args.seed))
    else:
        run(lambda: adjudication(args.split))


if __name__ == "__main__":
    main()

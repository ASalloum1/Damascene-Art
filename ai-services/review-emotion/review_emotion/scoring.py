"""Score predictions against a frozen benchmark split. Prints aggregate metrics only.

    python -m review_emotion.scoring score --split test --predictions preds.jsonl [--thresholds t.json] [--json out.json]
    python -m review_emotion.scoring tfidf --split test [--out preds.jsonl]
    python -m review_emotion.scoring bigru|transformer --split test [--out preds.jsonl]

The gold file is `$REVIEW_EMOTION_DATA_DIR/benchmark/<split>/gold.jsonl`. It is scored only when its
sha256 equals `splits.<split>.gold_sha256` in the committed manifest written by the freeze step
(`ai-services/review-emotion/benchmark/manifest.json`, or `$REVIEW_EMOTION_MANIFEST`). The hash is
taken from the same bytes that are parsed. Nothing here prints a review text or an item id.
"""

import argparse
import hashlib
import json
import os
import sys
from collections import Counter
from pathlib import Path

import numpy as np

from review_emotion import EMOTIONS
from review_emotion.corpora import data_dir
from review_emotion.metrics import evaluate, evaluate_groups

DEFAULT_MANIFEST = Path(__file__).resolve().parents[1] / "benchmark" / "manifest.json"
GOLD_FILE = "gold.jsonl"
GOLD_FIELDS = {"id", "split", "language", "source", "stars", "text", "labels", "edge_cases", "generator"}
NO_EDGE_CASE = "(none)"


class ScoringError(RuntimeError):
    """A refusal. Messages carry counts and file names, never ids or text."""


def manifest_path() -> Path:
    configured = os.environ.get("REVIEW_EMOTION_MANIFEST")
    return Path(configured).expanduser() if configured else DEFAULT_MANIFEST


def benchmark_dir() -> Path:
    return data_dir() / "benchmark"


def expected_gold_sha256(split: str) -> str:
    path = manifest_path()
    if not path.is_file():
        raise ScoringError(f"expected_gold_sha256: the manifest {path.name} does not exist; freeze the split first")
    manifest = json.loads(path.read_text(encoding="utf-8"))
    try:
        digest = manifest["splits"][split]["gold_sha256"]
    except (KeyError, TypeError):
        digest = None
    if not isinstance(digest, str) or len(digest) != 64:
        raise ScoringError(f"expected_gold_sha256: the manifest records no {GOLD_FILE} sha256 for the {split} split")
    return digest


def _label_vector(value) -> bool:
    return isinstance(value, dict) and set(value) == set(EMOTIONS) and all(v in (0, 1) for v in value.values())


def load_gold(split: str) -> list[dict]:
    """The verified gold rows of `split`; refuses a file whose sha256 differs from the manifest."""
    expected = expected_gold_sha256(split)
    path = benchmark_dir() / split / GOLD_FILE
    if not path.is_file():
        raise ScoringError(f"load_gold: {GOLD_FILE} for the {split} split is missing")
    data = path.read_bytes()
    if hashlib.sha256(data).hexdigest() != expected:
        raise ScoringError(f"load_gold: the sha256 of the {split} {GOLD_FILE} does not match the manifest")
    rows = [json.loads(line) for line in data.decode("utf-8").split("\n") if line.strip()]
    bad = sum(1 for row in rows if not isinstance(row, dict) or not GOLD_FIELDS <= set(row) or row["split"] != split)
    if bad:
        raise ScoringError(f"load_gold: {bad} gold row(s) lack the schema fields or belong to another split")
    bad_labels = sum(1 for row in rows if not _label_vector(row["labels"]))
    if bad_labels:
        raise ScoringError(f"load_gold: {bad_labels} gold row(s) have malformed labels")
    duplicates = sum(1 for n in Counter(row["id"] for row in rows).values() if n > 1)
    if duplicates:
        raise ScoringError(f"load_gold: {duplicates} duplicate id(s) in the gold file")
    return rows


def load_predictions(path: Path) -> list[dict]:
    rows = [json.loads(line) for line in Path(path).read_text(encoding="utf-8").split("\n") if line.strip()]
    malformed = sum(
        1 for row in rows
        if not isinstance(row, dict) or set(row.get("probs") or {}) != set(EMOTIONS)
        or not all(isinstance(v, (int, float)) and 0 <= v <= 1 for v in row["probs"].values())
    )
    if malformed:
        raise ScoringError(f"load_predictions: {malformed} prediction(s) lack six probabilities in [0, 1]")
    return rows


def _aligned(gold: list[dict], predictions: list[dict]) -> np.ndarray:
    counts = Counter(row["id"] for row in predictions)
    duplicates = sum(n - 1 for n in counts.values() if n > 1)
    if duplicates:
        raise ScoringError(f"_aligned: {duplicates} duplicate prediction id(s)")
    gold_ids = {row["id"] for row in gold}
    missing, extra = len(gold_ids - set(counts)), len(set(counts) - gold_ids)
    if missing:
        raise ScoringError(f"_aligned: {missing} gold item(s) have no prediction")
    if extra:
        raise ScoringError(f"_aligned: {extra} prediction(s) are not in the gold set")
    by_id = {row["id"]: row["probs"] for row in predictions}
    return np.array([[by_id[row["id"]][e] for e in EMOTIONS] for row in gold], dtype=float)


def load_thresholds(path: Path | None) -> dict[str, float]:
    if path is None:
        return dict.fromkeys(EMOTIONS, 0.5)
    values = json.loads(Path(path).read_text(encoding="utf-8"))
    if set(values) != set(EMOTIONS) or not all(isinstance(v, (int, float)) and 0 <= v <= 1 for v in values.values()):
        raise ScoringError("load_thresholds: the thresholds file needs one value in [0, 1] per emotion")
    return {e: float(values[e]) for e in EMOTIONS}


def score(gold: list[dict], probs: np.ndarray, thresholds: dict[str, float]) -> dict:
    """Aggregate metrics: overall and per language, source, edge case and generator."""
    y = np.array([[row["labels"][e] for e in EMOTIONS] for row in gold], dtype=int)
    by = lambda groups: evaluate_groups(y, probs, EMOTIONS, groups, thresholds)
    return {
        "n": len(gold),
        "thresholds": thresholds,
        "overall": evaluate(y, probs, EMOTIONS, thresholds),
        "per_language": by([row["language"] for row in gold]),
        "per_source": by([row["source"] for row in gold]),
        "per_edge_case": by([row["edge_cases"] or [NO_EDGE_CASE] for row in gold]),
        "per_generator_descriptive": by([row["generator"] for row in gold]),
    }


def _f(value) -> str:
    return "n/a" if value is None else f"{value:.3f}"


def _table(results: dict[str, dict]) -> list[str]:
    lines = [
        "| Group | n | Macro-F1 | Micro-F1 | Subset acc. | Hamming loss | Neutral acc. (gold n) | Neutral precision | Brier | ECE |",
        "| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |",
    ]
    for name, r in results.items():
        lines.append(
            f"| {name} | {r['n']} | {_f(r['macro_f1'])} | {_f(r['micro_f1'])} | {_f(r['subset_accuracy'])} | "
            f"{_f(r['hamming_loss'])} | {_f(r['neutral']['accuracy_on_gold_neutral'])} ({r['neutral']['gold']}) | "
            f"{_f(r['neutral']['precision'])} | {_f(r['brier']['mean'])} | {_f(r['ece']['mean'])} |"
        )
    return lines


def format_report(report: dict, title: str) -> str:
    overall = report["overall"]
    lines = [f"## {title}", "", "Thresholds: " + ", ".join(f"{e} {t:.2f}" for e, t in report["thresholds"].items()), ""]
    lines += ["### Overall", "", *_table({"all": overall}), ""]
    lines += ["| Emotion | Support | Precision | Recall | F1 |", "| --- | ---: | ---: | ---: | ---: |"]
    for e in EMOTIONS:
        m = overall["per_label"][e]
        lines.append(f"| {e} | {m['support']} | {_f(m['precision'])} | {_f(m['recall'])} | {_f(m['f1'])} |")
    for key, heading in (
        ("per_language", "Per language"),
        ("per_source", "Per source"),
        ("per_edge_case", "Per edge case"),
        ("per_generator_descriptive", "Per generator (descriptive only)"),
    ):
        lines += ["", f"### {heading}", "", *_table(report[key])]
    return "\n".join(lines) + "\n"


def _inside(path: Path, folder: Path) -> bool:
    return path.resolve().is_relative_to(folder.resolve())


def _score_command(args) -> None:
    if args.json and _inside(Path(args.json), benchmark_dir()):
        raise ScoringError("_score_command: the report may not be written inside the benchmark folder")
    gold = load_gold(args.split)
    probs = _aligned(gold, load_predictions(args.predictions))
    report = score(gold, probs, load_thresholds(args.thresholds))
    print(format_report(report, f"{args.split} split"), end="")
    if args.json:
        Path(args.json).write_text(json.dumps(report, indent=1) + "\n", encoding="utf-8")


def _tfidf_command(args) -> None:
    from review_emotion.baseline import MODEL_FILE, load_model, predict_proba

    out = Path(args.out) if args.out else data_dir() / "predictions" / f"tfidf-ekman6.{args.split}.jsonl"
    if _inside(out, benchmark_dir()):
        raise ScoringError("_tfidf_command: predictions may not be written inside the benchmark folder")
    model_path = data_dir() / MODEL_FILE
    if not model_path.is_file():
        raise ScoringError("_tfidf_command: no trained model; run `python -m review_emotion.baseline run ekman6` first")
    gold = load_gold(args.split)
    model, tuned = load_model(model_path)
    probs = predict_proba(model, [row["text"] for row in gold])
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(
        "".join(
            json.dumps({"id": row["id"], "probs": {e: float(p) for e, p in zip(EMOTIONS, row_probs)}}) + "\n"
            for row, row_probs in zip(gold, probs)
        ),
        encoding="utf-8",
    )
    print(format_report(score(gold, probs, dict.fromkeys(EMOTIONS, 0.5)), f"TF-IDF, {args.split} split, threshold 0.5"))
    print(format_report(score(gold, probs, tuned), f"TF-IDF, {args.split} split, thresholds tuned on Validation"), end="")


def _scratch_command(args) -> None:
    """Predict a split with a from-scratch model's seed-134 checkpoint; score its primary, then secondary reading."""
    from review_emotion.scratch import CHECKPOINT_SEED, OTHER_READING, PRIMARY_READING, TITLES, checkpoint_file

    model = args.command
    out = Path(args.out) if args.out else data_dir() / "predictions" / f"{model}-ekman6.{args.split}.jsonl"
    if _inside(out, benchmark_dir()):
        raise ScoringError("_scratch_command: predictions may not be written inside the benchmark folder")
    if not checkpoint_file(model).is_file():
        raise ScoringError(
            f"_scratch_command: no seed-{CHECKPOINT_SEED} {model} checkpoint; run "
            f"`python -m review_emotion.scratch train {model} --seed {CHECKPOINT_SEED}` first"
        )
    gold = load_gold(args.split)
    import torch

    from review_emotion.neural import load_checkpoint, predict_proba

    trained = load_checkpoint(checkpoint_file(model))
    texts = [row["text"] for row in gold]
    probs = predict_proba(trained, texts, "cuda" if torch.cuda.is_available() else "cpu")
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(
        "".join(
            json.dumps({"id": row["id"], "probs": {e: float(p) for e, p in zip(EMOTIONS, row_probs)}}) + "\n"
            for row, row_probs in zip(gold, probs)
        ),
        encoding="utf-8",
    )
    max_len = trained.hyperparameters["shared"]["max_len"]
    cut = sum(1 for ids in trained.tokenizer.encode(texts, max_len=10**9) if len(ids) > max_len)
    title = f"{TITLES[model]} (seed-{CHECKPOINT_SEED} checkpoint), {args.split} split"
    print(f"{title}: {cut} of {len(gold)} texts were longer than {max_len} pieces and were cut.\n")
    thresholds = {"threshold_0.5": dict.fromkeys(EMOTIONS, 0.5), "tuned_on_validation": trained.thresholds_tuned}
    names = {"threshold_0.5": "threshold 0.5", "tuned_on_validation": "thresholds tuned on Validation"}
    primary = PRIMARY_READING[model]
    for reading, role in ((primary, "primary"), (OTHER_READING[primary], "secondary")):
        print(format_report(score(gold, probs, thresholds[reading]), f"{title}, {names[reading]} ({role})"))


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="python -m review_emotion.scoring")
    commands = parser.add_subparsers(dest="command", required=True)
    scoring = commands.add_parser("score", help="score a predictions file against the verified gold")
    scoring.add_argument("--split", required=True, choices=["dev", "test"])
    scoring.add_argument("--predictions", required=True, type=Path)
    scoring.add_argument("--thresholds", type=Path, help="JSON object: one threshold per emotion (default 0.5)")
    scoring.add_argument("--json", type=Path, help="also write the aggregate report as JSON")
    tfidf = commands.add_parser("tfidf", help="predict a split with the saved TF-IDF model and score it")
    tfidf.add_argument("--split", required=True, choices=["dev", "test"])
    tfidf.add_argument("--out", type=Path, help="predictions file (default <data>/predictions/tfidf-ekman6.<split>.jsonl)")
    for model in ("bigru", "transformer"):
        scratch = commands.add_parser(model, help=f"predict a split with the seed-134 {model} checkpoint and score it")
        scratch.add_argument("--split", required=True, choices=["dev", "test"])
        scratch.add_argument("--out", type=Path, help=f"predictions file (default <data>/predictions/{model}-ekman6.<split>.jsonl)")
    args = parser.parse_args(argv)
    handlers = {"score": _score_command, "tfidf": _tfidf_command, "bigru": _scratch_command, "transformer": _scratch_command}
    try:
        handlers[args.command](args)
    except ScoringError as error:
        print(f"refused: {error}", file=sys.stderr)
        return 2
    return 0


if __name__ == "__main__":
    sys.exit(main())

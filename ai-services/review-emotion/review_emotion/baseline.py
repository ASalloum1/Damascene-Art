"""TF-IDF baseline: word 1–2-grams + char 2–5-grams, One-vs-Rest Logistic Regression (#94 §4).

Hyperparameters are fixed in advance and not tuned. Only the per-emotion decision thresholds of
the secondary reading are tuned, on Validation.
"""

import time
from collections.abc import Sequence
from pathlib import Path

import joblib
import numpy as np
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.multiclass import OneVsRestClassifier
from sklearn.pipeline import FeatureUnion, Pipeline

# `preprocess` stays importable from here: saved TF-IDF models pickle it by this module path.
from review_emotion.text import preprocess

SEED = 134
HYPERPARAMETERS = {
    "word": {"analyzer": "word", "ngram_range": (1, 2), "min_df": 2, "sublinear_tf": True},
    "char": {"analyzer": "char_wb", "ngram_range": (2, 5), "min_df": 2, "sublinear_tf": True},
    "logistic_regression": {"C": 1.0, "solver": "liblinear", "max_iter": 1000},
}


def build_model(seed: int = SEED) -> Pipeline:
    # A custom preprocessor replaces scikit-learn's own lowercasing; `preprocess` lowercases.
    features = FeatureUnion([
        (name, TfidfVectorizer(preprocessor=preprocess, **HYPERPARAMETERS[name])) for name in ("word", "char")
    ])
    classifier = OneVsRestClassifier(LogisticRegression(random_state=seed, **HYPERPARAMETERS["logistic_regression"]))
    return Pipeline([("features", features), ("classifier", classifier)])


def fit(texts: Sequence[str], labels, seed: int = SEED) -> Pipeline:
    """Fit on texts and a 0/1 label matrix (items × labels)."""
    return build_model(seed).fit(list(texts), np.asarray(labels, dtype=int))


def predict_proba(model: Pipeline, texts: Sequence[str]) -> np.ndarray:
    """P(label = 1) for every text and label, shape (items, labels)."""
    return model.predict_proba(list(texts))


def save_model(model: Pipeline, thresholds: dict[str, float], path: Path) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    joblib.dump({"model": model, "thresholds": thresholds}, path)


def load_model(path: Path) -> tuple[Pipeline, dict[str, float]]:
    saved = joblib.load(path)
    return saved["model"], saved["thresholds"]


# --- The real run (`python -m review_emotion.baseline run ekman6|semeval11`, then `tables`) ---------

RESULTS_DIR = Path(__file__).resolve().parents[1] / "results"
READINGS = ("ekman6", "semeval11")
MODEL_FILE = "models/tfidf-ekman6.joblib"  # under <data>; read by `scoring tfidf`


def _matrix(rows: list[dict], key: str, labels: Sequence[str]) -> np.ndarray:
    return np.array([[row[key][label] for label in labels] for row in rows], dtype=int)


def _peak_rss_mib() -> float:
    import resource

    return resource.getrusage(resource.RUSAGE_SELF).ru_maxrss / 1024  # KiB on Linux


def _environment() -> dict:
    import os
    import platform

    import scipy
    import sklearn
    import threadpoolctl

    cpu = next(
        (line.split(":", 1)[1].strip() for line in Path("/proc/cpuinfo").read_text().splitlines() if line.startswith("model name")),
        platform.processor(),
    ) if Path("/proc/cpuinfo").exists() else platform.processor()
    return {
        "python": platform.python_version(),
        "numpy": np.__version__,
        "scipy": scipy.__version__,
        "scikit_learn": sklearn.__version__,
        "cpu": cpu,
        "logical_cpus": os.cpu_count(),
        "thread_pools": [
            {"api": pool["internal_api"], "threads": pool["num_threads"]} for pool in threadpoolctl.threadpool_info()
        ],
    }


def _feature_count(model: Pipeline) -> int:
    return sum(len(vectorizer.vocabulary_) for _, vectorizer in model.named_steps["features"].transformer_list)


def _readings(gold, probs, labels, groups, thresholds) -> dict:
    from review_emotion.metrics import evaluate, evaluate_groups

    return {"all": evaluate(gold, probs, labels, thresholds), **evaluate_groups(gold, probs, labels, groups, thresholds)}


def run(reading: str, root: Path | None = None) -> dict:
    """Train and score one reading on the real corpora; returns aggregate metrics only."""
    from review_emotion import EMOTIONS
    from review_emotion import splits
    from review_emotion.corpora import SEMEVAL_LABELS, data_dir
    from review_emotion.metrics import tune_thresholds

    semeval, goemotions_train, rule = splits.load_corpora(root)
    manifest = splits.load_manifest()
    if reading == "ekman6":
        labels, key = list(EMOTIONS), "ekman"
        pool = splits.pool_rows(manifest, semeval, goemotions_train, rule)
        train, validation = pool["train"], pool["validation"]
        test = splits.semeval_test(semeval)
    else:
        labels, key = list(SEMEVAL_LABELS), "labels"
        train = [row for (_, split), rows in sorted(semeval.items()) if split != "test" for row in rows]
        validation = []
        test = semeval[("ar", "test")] + semeval[("en", "test")]

    started = time.perf_counter()
    model = fit([row["text"] for row in train], _matrix(train, key, labels))
    fit_seconds = time.perf_counter() - started
    started = time.perf_counter()
    test_probs = predict_proba(model, [row["text"] for row in test])
    predict_seconds = time.perf_counter() - started
    test_gold, test_languages = _matrix(test, key, labels), [row["language"] for row in test]

    results = {"threshold_0.5": {"semeval_test": _readings(test_gold, test_probs, labels, test_languages, 0.5)}}
    output = {"reading": reading, "seed": SEED, "labels": labels}
    if validation:
        val_probs = predict_proba(model, [row["text"] for row in validation])
        val_gold, val_corpora = _matrix(validation, key, labels), [row["corpus"] for row in validation]
        tuned = tune_thresholds(val_gold, val_probs, labels)
        results["threshold_0.5"]["validation"] = _readings(val_gold, val_probs, labels, val_corpora, 0.5)
        results["tuned_on_validation"] = {
            "validation": _readings(val_gold, val_probs, labels, val_corpora, tuned),
            "semeval_test": _readings(test_gold, test_probs, labels, test_languages, tuned),
        }
        output["thresholds_tuned"] = tuned
        save_model(model, tuned, data_dir() / MODEL_FILE)
    count = lambda rows, field: {name: sum(1 for row in rows if row[field] == name) for name in sorted({row[field] for row in rows})}
    output.update({
        "train_rows": count(train, "corpus" if reading == "ekman6" else "language"),
        "validation_rows": count(validation, "corpus") if validation else {},
        "test_rows": count(test, "language"),
        "hyperparameters": HYPERPARAMETERS,
        "sources": manifest["sources"],
        "split_seed": manifest["seed"],
        "cost": {
            "fit_seconds": round(fit_seconds, 2),
            "predict_seconds": round(predict_seconds, 2),
            "peak_rss_mib": round(_peak_rss_mib(), 1),
            "peak_rss_scope": "whole process: corpus loading, training and scoring of this reading",
            "features": _feature_count(model),
        },
        "environment": _environment(),
        "results": results,
    })
    return output


def _f(value) -> str:
    return "n/a" if value is None else f"{value:.3f}"


def _summary_rows(by_set: dict) -> list[str]:
    rows = []
    for name in ("all", "ar", "en"):
        r = by_set[name]
        rows.append(
            f"| {name} | {r['n']} | {_f(r['macro_f1'])} | {_f(r['micro_f1'])} | {_f(r['subset_accuracy'])} | "
            f"{_f(r['hamming_loss'])} | {_f(r['neutral']['accuracy_on_gold_neutral'])} ({r['neutral']['gold']}) | "
            f"{_f(r['neutral']['precision'])} | {_f(r['brier']['mean'])} | {_f(r['ece']['mean'])} |"
        )
    return rows


def _per_label_rows(by_reading: dict[str, dict], labels: Sequence[str]) -> list[str]:
    rows = []
    for label in labels:
        cells = []
        for result in by_reading.values():
            m = result["per_label"][label]
            cells.append(f"{_f(m['precision'])} / {_f(m['recall'])} / {_f(m['f1'])}")
        support = next(iter(by_reading.values()))["per_label"][label]["support"]
        rows.append(f"| {label} | {support} | " + " | ".join(cells) + " |")
    return rows


def tables(ekman6: dict | None, semeval11: dict | None) -> str:
    """Markdown tables for docs/academic/review-emotion/baseline-tfidf.md, from the committed metric JSON."""
    header = (
        "| Test set | n | Macro-F1 | Micro-F1 | Subset acc. | Hamming loss | Neutral acc. (gold n) | "
        "Neutral precision | Brier | ECE |\n| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |"
    )
    out = []
    if ekman6:
        for name, title in (("threshold_0.5", "threshold 0.5 (main reading)"), ("tuned_on_validation", "per-emotion thresholds tuned on Validation")):
            out += [f"#### Ekman 6, SemEval-2018 test, {title}", "", header, *_summary_rows(ekman6["results"][name]["semeval_test"]), ""]
        labels = list(ekman6["results"]["threshold_0.5"]["semeval_test"]["all"]["labels"])
        out += [
            "#### Ekman 6, per emotion, SemEval-2018 test (Arabic + English), precision / recall / F1", "",
            "| Emotion | Support | Threshold 0.5 | Tuned threshold |", "| --- | ---: | ---: | ---: |",
            *_per_label_rows({k: ekman6["results"][k]["semeval_test"]["all"] for k in ("threshold_0.5", "tuned_on_validation")}, labels),
            "",
            "Tuned thresholds: " + ", ".join(f"{k} {v:.2f}" for k, v in ekman6["thresholds_tuned"].items()) + ".",
            "",
        ]
        validation = {k: ekman6["results"][k]["validation"] for k in ("threshold_0.5", "tuned_on_validation")}
        out += ["#### Ekman 6, Validation, Macro-F1 (the tuned column is fitted on these rows)", "",
                "| Corpus | n | Threshold 0.5 | Tuned threshold |", "| --- | ---: | ---: | ---: |"]
        for group, result in validation["threshold_0.5"].items():
            out.append(f"| {group} | {result['n']} | {_f(result['macro_f1'])} | "
                       f"{_f(validation['tuned_on_validation'][group]['macro_f1'])} |")
        out.append("")
    if semeval11:
        out += ["#### Supplementary: 11 SemEval-2018 labels, SemEval-2018 test, threshold 0.5", "", header,
                *_summary_rows(semeval11["results"]["threshold_0.5"]["semeval_test"]), ""]
        labels = semeval11["labels"]
        out += ["| Label | Support | Precision / recall / F1 |", "| --- | ---: | ---: |",
                *_per_label_rows({"t": semeval11["results"]["threshold_0.5"]["semeval_test"]["all"]}, labels), ""]
    cost = ["#### Cost on this laptop", "", "| Reading | Train rows | Features | Fit (s) | Predict test (s) | Peak RSS (MiB) |",
            "| --- | ---: | ---: | ---: | ---: | ---: |"]
    for result in (ekman6, semeval11):
        if result:
            c = result["cost"]
            cost.append(f"| {result['reading']} | {sum(result['train_rows'].values())} | {c['features']} | "
                        f"{c['fit_seconds']} | {c['predict_seconds']} | {c['peak_rss_mib']} |")
    return "\n".join(out + cost) + "\n"


def main(argv: list[str] | None = None) -> int:
    import argparse
    import json

    parser = argparse.ArgumentParser(prog="python -m review_emotion.baseline")
    commands = parser.add_subparsers(dest="command", required=True)
    commands.add_parser("run", help="train and score one reading, write results/tfidf-<reading>.json").add_argument(
        "reading", choices=READINGS
    )
    commands.add_parser("tables", help="print the Markdown tables from results/*.json")
    args = parser.parse_args(argv)
    if args.command == "run":
        output = run(args.reading)
        RESULTS_DIR.mkdir(exist_ok=True)
        path = RESULTS_DIR / f"tfidf-{args.reading}.json"
        path.write_text(json.dumps(output, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
        print(f"wrote {path}")
        return 0
    loaded = {}
    for reading in READINGS:
        path = RESULTS_DIR / f"tfidf-{reading}.json"
        loaded[reading] = json.loads(path.read_text(encoding="utf-8")) if path.exists() else None
    print(tables(loaded["ekman6"], loaded["semeval11"]), end="")
    return 0


if __name__ == "__main__":
    import sys

    sys.exit(main())

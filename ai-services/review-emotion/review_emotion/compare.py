"""Compare the four models on the frozen benchmark test. Prints aggregate metrics only.

    python -m review_emotion.compare

Reads each model's saved test predictions and scores its pre-declared reading: TF-IDF and BiGRU at
threshold 0.5, the Transformer at its Validation thresholds, Jev at its dev thresholds. Intervals
are percentile 95% from 1,000 resamples of the items with seed 134, the settings the protocol fixed
for agreement; every model is scored on the same resamples, so differences are paired. The gate
section evaluates each condition of #94's adoption rule on the point estimates and decides nothing.
Writes `<data>/reports/compare.test.json`.
"""

import argparse
import json
import sys

import numpy as np

from review_emotion import EMOTIONS, scoring
from review_emotion.corpora import data_dir
from review_emotion.metrics import evaluate

RESAMPLES = 1000
SEED = 134
# Model -> thresholds file of its declared reading; None is threshold 0.5.
READINGS = {
    "tfidf": None,
    "bigru": None,
    "transformer": "transformer-ekman6.seed134.thresholds.json",
    "jev": "jev-ekman6.thresholds.json",
}
FROM_SCRATCH = ("bigru", "transformer")


def _macro(y: np.ndarray, pred: np.ndarray) -> tuple[float, np.ndarray]:
    """Macro-F1 and per-label F1, undefined labels as NaN, as `metrics.evaluate` defines them."""
    denominator = pred.sum(axis=0) + y.sum(axis=0)
    f1 = np.divide(2 * (pred & y).sum(axis=0), denominator, out=np.full(len(EMOTIONS), np.nan), where=denominator > 0)
    return (float(f1[~np.isnan(f1)].mean()) if (denominator > 0).any() else float("nan")), f1


def _interval(values) -> list[float] | None:
    values = np.asarray(values, dtype=float)
    values = values[~np.isnan(values)]
    return [float(v) for v in np.percentile(values, [2.5, 97.5])] if len(values) else None


def compare(gold: list[dict], probs: dict[str, np.ndarray], thresholds: dict[str, dict], jev: dict) -> dict:
    y = np.array([[row["labels"][e] for e in EMOTIONS] for row in gold], dtype=int)
    pred = {m: (p >= np.array([thresholds[m][e] for e in EMOTIONS])).astype(int) for m, p in probs.items()}
    groups = {"all": np.ones(len(gold), dtype=bool)}
    for language in ("msa", "syr", "en"):
        groups[language] = np.array([row["language"] == language for row in gold])
    for case in sorted({c for row in gold for c in row["edge_cases"]}):
        groups[case] = np.array([case in row["edge_cases"] for row in gold])

    rng = np.random.default_rng(SEED)
    samples = {m: {g: [] for g in groups} for m in probs}
    per_label = {m: [] for m in probs}
    for _ in range(RESAMPLES):
        drawn = rng.integers(0, len(gold), len(gold))
        for name, member in groups.items():
            index = drawn[member[drawn]]
            for m in probs:
                macro, f1 = _macro(y[index], pred[m][index])
                samples[m][name].append(macro)
                if name == "all":
                    per_label[m].append(f1)

    models = {}
    for m in probs:
        ci = {name: _interval(values) for name, values in samples[m].items()}
        ci |= {f"f1:{e}": _interval(np.array(per_label[m])[:, j]) for j, e in enumerate(EMOTIONS)}
        models[m] = {**scoring.score(gold, probs[m], thresholds[m]), "ci95": ci}

    def macro(m, name):
        return evaluate(y[groups[name]], probs[m][groups[name]], EMOTIONS, thresholds[m])["macro_f1"]

    best = max(FROM_SCRATCH, key=lambda m: macro(m, "all"))
    lead = {
        name: {
            "value": macro("jev", name) - macro(best, name),
            "ci95": _interval(np.array(samples["jev"][name]) - np.array(samples[best][name])),
        }
        for name in ("all", "msa", "syr", "en")
    }
    return {
        "n": len(gold),
        "bootstrap": {"resamples": RESAMPLES, "seed": SEED, "interval": "percentile 95%, items, paired"},
        "models": models,
        "gate": {
            "best_from_scratch": best,
            "jev_minus_local": lead,
            "conditions": {
                "lead_all_at_least_0.10": lead["all"]["value"] >= 0.10,
                "lead_syrian_at_least_0.10": lead["syr"]["value"] >= 0.10,
                "jev_macro_f1_at_least_0.70": macro("jev", "all") >= 0.70,
                "jev_p95_at_most_1500_ms": jev["latency_ms"]["p95"] <= 1500,
                "lead_all_under_0.05": lead["all"]["value"] < 0.05,
                "local_ahead_on_syrian": lead["syr"]["value"] < 0,
                "both_under_0.60_on_syrian": max(macro("jev", "syr"), macro(best, "syr")) < 0.60,
            },
        },
        "jev_latency_ms": jev["latency_ms"],
        "jev_usd_per_1000": jev["usd_per_1000"],
    }


def _cell(value, ci) -> str:
    return "n/a" if value is None else f"{value:.3f} [{ci[0]:.2f}, {ci[1]:.2f}]"


def format_report(report: dict) -> str:
    models = report["models"]
    header = ["", *models]
    lines = ["| " + " | ".join(header) + " |", "| " + " | ".join("---" for _ in header) + " |"]

    def row(label, cell):
        lines.append(f"| {label} | " + " | ".join(cell(m) for m in models.values()) + " |")

    row("Macro-F1", lambda m: _cell(m["overall"]["macro_f1"], m["ci95"]["all"]))
    for language, result in models["jev"]["per_language"].items():
        row(f"{language} (n={result['n']})", lambda m, k=language: _cell(m["per_language"][k]["macro_f1"], m["ci95"][k]))
    for case, result in models["jev"]["per_edge_case"].items():
        if case != scoring.NO_EDGE_CASE:
            row(f"{case} (n={result['n']})", lambda m, k=case: _cell(m["per_edge_case"][k]["macro_f1"], m["ci95"][k]))
    for e in EMOTIONS:
        row(f"F1 {e}", lambda m, k=e: _cell(m["overall"]["per_label"][k]["f1"], m["ci95"][f"f1:{k}"]))
    for label, get in (
        ("Micro-F1", lambda o: o["micro_f1"]),
        ("Subset accuracy", lambda o: o["subset_accuracy"]),
        ("Hamming loss", lambda o: o["hamming_loss"]),
        ("Neutral accuracy", lambda o: o["neutral"]["accuracy_on_gold_neutral"]),
        ("Brier", lambda o: o["brier"]["mean"]),
        ("ECE", lambda o: o["ece"]["mean"]),
    ):
        row(label, lambda m, g=get: scoring._f(g(m["overall"])))
    gate = report["gate"]
    lines += ["", f"Best from-scratch model: {gate['best_from_scratch']}. Jev minus it, Macro-F1:"]
    lines += [f"- {name}: {_cell(d['value'], d['ci95'])}" for name, d in gate["jev_minus_local"].items()]
    lines += ["", "#94 conditions:"] + [f"- {name}: {'yes' if met else 'no'}" for name, met in gate["conditions"].items()]
    lines += ["", f"Jev latency p50 {report['jev_latency_ms']['p50']:.0f} ms, p95 {report['jev_latency_ms']['p95']:.0f} ms; "
              f"${report['jev_usd_per_1000']:.4f} per 1,000 reviews"]
    return "\n".join(lines) + "\n"


def main(argv: list[str] | None = None) -> int:
    argparse.ArgumentParser(prog="python -m review_emotion.compare", description=__doc__.split("\n")[0]).parse_args(argv)
    root = data_dir()
    try:
        gold = scoring.load_gold("test")
        needed = [root / f"predictions/{m}-ekman6.test.jsonl" for m in READINGS] + [root / "jev/test.json"]
        missing = [path.name for path in needed if not path.is_file()]
        if missing:
            raise scoring.ScoringError(f"compare: score the test split first, missing {', '.join(missing)}")
        probs = {m: scoring._aligned(gold, scoring.load_predictions(path)) for m, path in zip(READINGS, needed)}
        thresholds = {m: scoring.load_thresholds(root / "models" / f if f else None) for m, f in READINGS.items()}
        report = compare(gold, probs, thresholds, json.loads((root / "jev/test.json").read_text(encoding="utf-8")))
    except scoring.ScoringError as error:
        print(f"refused: {error}", file=sys.stderr)
        return 2
    out = root / "reports/compare.test.json"
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(report, indent=1) + "\n", encoding="utf-8")
    print(format_report(report), end="")
    return 0


if __name__ == "__main__":
    sys.exit(main())

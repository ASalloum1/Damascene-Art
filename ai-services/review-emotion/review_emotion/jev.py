"""Evaluate Jev on frozen dev, the public SemEval-2018 test or the frozen benchmark test."""

import argparse
import json
import sys
from decimal import Decimal, InvalidOperation

import numpy as np

from review_emotion import EMOTIONS, corpora, metrics, scoring, splits
from review_emotion.benchmark import files
from review_emotion.jev_client import MAX_USD, MODEL, USD_PER_TOKEN, Client, send


def _consistency(client, rows, results, thresholds):
    pairs = sorted(
        ((row, result) for row, result in zip(rows, results, strict=True) if row["edge_cases"]),
        key=lambda pair: pair[0]["id"],
    )[:30]
    flips, tokens = [], 0
    for row, first in pairs:
        second = client.predict(row["text"], repeat=True)
        tokens += second.input_tokens
        flips.append(sum(
            (first.probs[e] >= thresholds[e]) != (second.probs[e] >= thresholds[e]) for e in EMOTIONS
        ))
    changed = sum(count > 0 for count in flips)
    return {
        "target": 30, "n": len(pairs), "input_tokens": tokens, "flipped_reviews": changed,
        "review_flip_rate": changed / len(pairs) if pairs else None,
        "label_flip_rate": sum(flips) / (len(pairs) * len(EMOTIONS)) if pairs else None,
    }


def _semeval() -> list[dict]:
    archive = corpora.corpora_dir() / corpora.SEMEVAL_ZIP
    test = {
        (lang, "test"): corpora.load_semeval(archive, lang, "test", sha256=corpora.SEMEVAL_SHA256)
        for lang in ("ar", "en")
    }
    return splits.semeval_test(test)


def _evaluate(client: Client, record: dict, command: str) -> dict:
    dev = command == "dev"
    thresholds = None if dev else _dev_thresholds(record)
    benchmark = command in ("dev", "test")
    rows = scoring.load_gold(command) if benchmark else _semeval()
    if not rows:
        raise files.BenchmarkError(f"empty {command} split")
    results = [client.predict(row["text"]) for row in rows]
    field = "labels" if benchmark else "ekman"
    gold = [[row[field][e] for e in EMOTIONS] for row in rows]
    probs = np.array([[result.probs[e] for e in EMOTIONS] for result in results])
    root = files.data_dir()
    if dev:
        thresholds = metrics.tune_thresholds(gold, probs, EMOTIONS)
        report = scoring.score(rows, probs, thresholds)
        report["consistency"] = _consistency(client, rows, results, thresholds)
        threshold_path = root / "models/jev-ekman6.thresholds.json"
        threshold_path.parent.mkdir(parents=True, exist_ok=True)
        threshold_path.write_text(json.dumps(thresholds) + "\n", encoding="utf-8")
    elif benchmark:
        report = {**scoring.score(rows, probs, thresholds), "test_sha256": scoring.expected_gold_sha256("test")}
    else:
        languages = [row["language"] for row in rows]
        report = {
            "n": len(rows),
            "thresholds": thresholds,
            "overall": metrics.evaluate(gold, probs, EMOTIONS, thresholds),
            "per_language": metrics.evaluate_groups(gold, probs, EMOTIONS, languages, thresholds),
        }
    files.write_jsonl(
        root / f"predictions/jev-ekman6.{command}.jsonl",
        ({"id": row["id"], "probs": result.probs} for row, result in zip(rows, results, strict=True)),
    )
    p50, p95 = np.percentile([result.latency_ms for result in results], [50, 95])
    tokens = sum(result.input_tokens for result in results)
    return {
        **report,
        "model": MODEL,
        "dev_sha256": record["gold_sha256"],
        "questions_sha256": record["questions"]["sha256"],
        "latency_ms": {"p50": float(p50), "p95": float(p95)},
        "input_tokens": tokens,
        "usd_per_1000": float(tokens * USD_PER_TOKEN * 1000 / len(rows)),
        "ledger": client.ledger(),
    }


def _dev_thresholds(record: dict) -> dict:
    root = files.data_dir()
    report_path = root / "jev/dev.json"
    threshold_path = root / "models/jev-ekman6.thresholds.json"
    if not report_path.is_file() or not threshold_path.is_file():
        raise files.BenchmarkError("run Jev on dev first")
    report = json.loads(report_path.read_text(encoding="utf-8"))
    thresholds = scoring.load_thresholds(threshold_path)
    if (report["model"] != MODEL or report["dev_sha256"] != record["gold_sha256"]
            or report["questions_sha256"] != record["questions"]["sha256"]
            or report["thresholds"] != thresholds):
        raise files.BenchmarkError("Jev thresholds do not match the dev freeze and report")
    return thresholds


def main(argv: list[str] | None = None, *, transport=send) -> int:
    parser = argparse.ArgumentParser(prog="python -m review_emotion.jev")
    parser.add_argument("command", choices=["dev", "semeval", "test"])
    parser.add_argument("--ceiling", default=str(MAX_USD), help="cumulative USD ceiling (may only lower it)")
    args = parser.parse_args(argv)
    try:
        client = Client(transport, ceiling=Decimal(args.ceiling))
        record = files.require_dev_frozen()
        if files.data_dir().resolve().is_relative_to(files.REPO_ROOT):
            raise files.BenchmarkError("keep REVIEW_EMOTION_DATA_DIR outside the checkout")
        if files.sha256_file(files.QUESTIONS_PATH) != record["questions"]["sha256"]:
            raise files.BenchmarkError("Jev requires the exact questions from the dev freeze")
        report = _evaluate(client, record, args.command)
        output = json.dumps(report, indent=2)
        (files.data_dir() / f"jev/{args.command}.json").write_text(output + "\n", encoding="utf-8")
        print(output)
    except InvalidOperation:
        print("refused: invalid Jev ceiling", file=sys.stderr)
        return 2
    except (files.BenchmarkError, scoring.ScoringError, corpora.CorpusError) as error:
        print(f"refused: {error}", file=sys.stderr)
        return 2
    return 0


if __name__ == "__main__":
    sys.exit(main())

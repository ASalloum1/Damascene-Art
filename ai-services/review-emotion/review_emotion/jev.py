"""Evaluate Jev on frozen dev or the public SemEval-2018 test."""

import argparse
import json
import sys
from decimal import Decimal, InvalidOperation

import numpy as np

from review_emotion import EMOTIONS, metrics, scoring
from review_emotion.benchmark import files
from review_emotion.jev_client import MAX_USD, MODEL, USD_PER_TOKEN, Client, send


def _dev(client: Client, record: dict) -> dict:
    rows = scoring.load_gold("dev")
    if not rows:
        raise files.BenchmarkError("empty dev gold")
    results = [client.predict(row["text"]) for row in rows]
    gold = [[row["labels"][e] for e in EMOTIONS] for row in rows]
    probs = np.array([[result.probs[e] for e in EMOTIONS] for result in results])
    thresholds = metrics.tune_thresholds(gold, probs, EMOTIONS)
    report = scoring.score(rows, probs, thresholds)
    root = files.data_dir()
    files.write_jsonl(
        root / "predictions/jev-ekman6.dev.jsonl",
        ({"id": row["id"], "probs": result.probs} for row, result in zip(rows, results, strict=True)),
    )
    threshold_path = root / "models/jev-ekman6.thresholds.json"
    threshold_path.parent.mkdir(parents=True, exist_ok=True)
    threshold_path.write_text(json.dumps(thresholds) + "\n", encoding="utf-8")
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
    }


def main(argv: list[str] | None = None, *, transport=send) -> int:
    parser = argparse.ArgumentParser(prog="python -m review_emotion.jev")
    parser.add_argument("command", choices=["dev", "semeval"])
    parser.add_argument("--ceiling", default=str(MAX_USD), help="cumulative USD ceiling (may only lower it)")
    args = parser.parse_args(argv)
    try:
        client = Client(transport, ceiling=Decimal(args.ceiling))
        record = files.require_dev_frozen()
        if args.command == "dev":
            report = _dev(client, record)
            output = json.dumps(report, indent=2)
            (files.data_dir() / "jev/dev.json").write_text(output + "\n", encoding="utf-8")
            print(output)
    except InvalidOperation:
        print("refused: invalid Jev ceiling", file=sys.stderr)
        return 2
    except (files.BenchmarkError, scoring.ScoringError) as error:
        print(f"refused: {error}", file=sys.stderr)
        return 2
    return 0


if __name__ == "__main__":
    sys.exit(main())

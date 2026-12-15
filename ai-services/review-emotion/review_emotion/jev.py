"""Evaluate Jev on frozen dev or the public SemEval-2018 test."""

import argparse
import sys
from decimal import Decimal, InvalidOperation

from review_emotion import scoring
from review_emotion.benchmark import files
from review_emotion.jev_client import MAX_USD, Client, send


def main(argv: list[str] | None = None, *, transport=send) -> int:
    parser = argparse.ArgumentParser(prog="python -m review_emotion.jev")
    parser.add_argument("command", choices=["dev", "semeval"])
    parser.add_argument("--ceiling", default=str(MAX_USD), help="cumulative USD ceiling (may only lower it)")
    args = parser.parse_args(argv)
    try:
        client = Client(transport, ceiling=Decimal(args.ceiling))
        record = files.require_dev_frozen()
        if args.command == "dev":
            rows = scoring.load_gold("dev")
    except InvalidOperation:
        print("refused: invalid Jev ceiling", file=sys.stderr)
        return 2
    except (files.BenchmarkError, scoring.ScoringError) as error:
        print(f"refused: {error}", file=sys.stderr)
        return 2
    return 0


if __name__ == "__main__":
    sys.exit(main())

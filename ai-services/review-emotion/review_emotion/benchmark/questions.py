"""The six yes/no questions in ``benchmark/questions.json``.

    python -m review_emotion.benchmark.questions --write-js   # regenerate labeling/questions.js

The offline labelling page cannot fetch a JSON file from disk, so it embeds a generated copy.
A test keeps that copy identical to the JSON. #121's Jev runner reads the JSON directly:
``instructions`` is each Noul's question and ``criteria`` its true/false boundary.
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path
from typing import Any

from review_emotion import EMOTIONS
from review_emotion.benchmark.files import EXPERIMENT_DIR, QUESTIONS_PATH

JS_PATH = EXPERIMENT_DIR / "labeling" / "questions.js"


def load(path: Path = QUESTIONS_PATH) -> dict[str, Any]:
    sheet = json.loads(path.read_text(encoding="utf-8"))
    if sheet.get("emotions") != list(EMOTIONS) or [q.get("emotion") for q in sheet.get("questions", [])] != list(EMOTIONS):
        raise ValueError(f"{path.name}: the questions must follow the emotion order {list(EMOTIONS)}")
    for q in sheet["questions"]:
        if not q.get("instructions") or not q.get("criteria", {}).get("true") or not q["criteria"].get("false"):
            raise ValueError(f"{path.name}: {q['emotion']} needs instructions and true/false criteria")
    return sheet


def render_js(sheet: dict[str, Any]) -> str:
    body = json.dumps(sheet, ensure_ascii=False, indent=2)
    return (
        "// Generated from ai-services/review-emotion/benchmark/questions.json; do not edit.\n"
        "// Regenerate: python -m review_emotion.benchmark.questions --write-js\n"
        f"window.BENCHMARK_QUESTIONS = {body};\n"
    )


def main(argv: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(prog="python -m review_emotion.benchmark.questions", description=__doc__.split("\n")[1])
    parser.add_argument("--write-js", action="store_true", help=f"write {JS_PATH.name} for the labelling page")
    args = parser.parse_args(argv)
    sheet = load()
    if args.write_js:
        JS_PATH.parent.mkdir(parents=True, exist_ok=True)
        JS_PATH.write_text(render_js(sheet), encoding="utf-8")
        print(f"wrote {JS_PATH}")
    else:
        for q in sheet["questions"]:
            print(f"{q['emotion']}: {q['instructions']}")


if __name__ == "__main__":
    main()

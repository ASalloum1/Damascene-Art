"""One live round of the #119 model comparison: before/after scenes per model.

Calls Gemini through the service's own generation code (same theme prompt, same image
handling) once per photo and model, then writes the before and after images and a
`results.json` (model, thinking level, theme, latency, output type and size, tokens)
to an output folder outside git. Every call is billed, so it counts the planned calls
first and refuses to start when they exceed --max-generations (default 4, or
LIVE_MAX_GENERATIONS), keeping the live round within its 10 to 12 image budget.

Run from ai-services/scene-generation with GEMINI_API_KEY in its .env:

    .venv/bin/python -m scripts.live_compare \\
        --photo ~/photos/clutch.jpg --photo ~/photos/box.jpg \\
        --theme old_damascus_wall --output ~/scene-evidence/round-1

Each --model may carry its own thinking level (`NAME:LEVEL`, LEVEL one of
off, minimal, low, medium, high); without one, --thinking-level applies
(default: GEMINI_MARKETING_THINKING_LEVEL, as marketing scenes use).
"""
from __future__ import annotations

import argparse
import io
import json
import os
import shutil
import sys
import time
from pathlib import Path

from PIL import Image

from app.config import THINKING_LEVELS, settings
from app.gemini_client import SceneGenerationError, generate_image, get_gemini_client
from app.themes import THEMES

DEFAULT_MODELS = ("gemini-nano-banana-2.1", "gemini-3.1-flash-lite-image")
EXTENSIONS = {"image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp"}
SOURCE_MIMES = {"JPEG": "image/jpeg", "PNG": "image/png", "WEBP": "image/webp"}


def parse_args(argv: list[str]) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    parser.add_argument("--photo", action="append", required=True, type=Path, help="product photo (repeat for each)")
    parser.add_argument("--theme", required=True, help=f"one of: {', '.join(THEMES)}")
    parser.add_argument("--output", required=True, type=Path, help="new folder outside any git checkout")
    parser.add_argument("--model", action="append", help="NAME or NAME:LEVEL (repeatable); default: both approved models")
    parser.add_argument("--thinking-level", default=settings.GEMINI_MARKETING_THINKING_LEVEL, choices=THINKING_LEVELS)
    parser.add_argument(
        "--max-generations",
        type=int,
        default=int(os.environ.get("LIVE_MAX_GENERATIONS", "4")),
        help="refuse to start when photos x models exceeds this (default 4)",
    )
    return parser.parse_args(argv)


def model_plan(args: argparse.Namespace) -> list[tuple[str, str]]:
    plan = []
    for spec in args.model or DEFAULT_MODELS:
        name, _, level = spec.partition(":")
        level = (level or args.thinking_level).lower()
        if level not in THINKING_LEVELS:
            raise ValueError(f"unknown thinking level {level!r} for {name}")
        plan.append((name, level))
    return plan


def inside_git_checkout(path: Path) -> bool:
    for folder in [path, *path.parents]:
        if (folder / ".git").exists():
            return True
    return False


def source_mime(data: bytes) -> str:
    with Image.open(io.BytesIO(data)) as image:
        mime = SOURCE_MIMES.get(image.format or "")
    if mime is None:
        raise ValueError("photos must be JPEG, PNG or WebP")
    return mime


def main(argv: list[str] | None = None, client=None) -> int:
    args = parse_args(sys.argv[1:] if argv is None else argv)
    output = args.output.expanduser().resolve()

    def refuse(message: str) -> int:
        print(f"live_compare: {message}", file=sys.stderr)
        return 2

    theme = THEMES.get(args.theme)
    if theme is None:
        return refuse(f"unknown theme {args.theme!r}; choose one of {', '.join(THEMES)}")
    try:
        models = model_plan(args)
    except ValueError as exc:
        return refuse(str(exc))
    planned = len(args.photo) * len(models)
    if planned > args.max_generations:
        return refuse(f"{planned} generations planned ({len(args.photo)} photos x {len(models)} models), "
                      f"above --max-generations {args.max_generations}; nothing was sent")
    if inside_git_checkout(output):
        return refuse(f"{output} is inside a git checkout; choose a folder outside the repository")
    if output.exists() and any(output.iterdir()):
        return refuse(f"{output} is not empty; choose a new folder for this round")
    photos = []
    for path in args.photo:
        data = path.expanduser().read_bytes()
        try:
            photos.append((path, data, source_mime(data)))
        except (ValueError, OSError) as exc:
            return refuse(f"{path}: {exc}")

    output.mkdir(parents=True, exist_ok=True)
    client = client or get_gemini_client()
    records = []
    for index, (path, data, mime) in enumerate(photos, start=1):
        before = f"{index:02d}-before{path.suffix.lower() or EXTENSIONS[mime]}"
        shutil.copyfile(path.expanduser(), output / before)
        for model, level in models:
            record = {
                "photo": path.name, "before": before, "theme": args.theme,
                "model": model, "thinking_level": level,
                "after": None, "image_mime": None, "bytes": None,
                "input_tokens": None, "output_tokens": None, "error": None,
            }
            started = time.perf_counter()
            try:
                result = generate_image(theme["prompt"], data, mime, model=model, thinking_level=level, client=client)
            except SceneGenerationError as exc:
                record["error"] = str(exc)
            else:
                after = f"{index:02d}-after-{model}{EXTENSIONS[result.mime]}"
                (output / after).write_bytes(result.data)
                record.update(after=after, image_mime=result.mime, bytes=len(result.data),
                              input_tokens=result.input_tokens, output_tokens=result.output_tokens)
            record["latency_seconds"] = round(time.perf_counter() - started, 2)
            records.append(record)
            status = record["error"] or f"{record['image_mime']}, {record['bytes']} bytes"
            print(f"{path.name} | {model} ({level}) | {record['latency_seconds']} s | {status}")

    (output / "results.json").write_text(json.dumps(records, indent=2, ensure_ascii=False) + "\n")
    print(f"live_compare: {len(records)} generations recorded in {output / 'results.json'}")
    return 0 if all(record["error"] is None for record in records) else 1


if __name__ == "__main__":
    raise SystemExit(main())

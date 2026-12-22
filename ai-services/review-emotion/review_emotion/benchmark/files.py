"""Where benchmark files live, how they are read and written, and the freeze-order guard."""

from __future__ import annotations

import hashlib
import json
import os
import sys
from pathlib import Path
from typing import Any, Iterable

EXPERIMENT_DIR = Path(__file__).resolve().parents[2]
REPO_ROOT = EXPERIMENT_DIR.parents[1]
COMMITTED_DIR = EXPERIMENT_DIR / "benchmark"
DEFAULT_MANIFEST = COMMITTED_DIR / "manifest.json"
QUESTIONS_PATH = COMMITTED_DIR / "questions.json"
CHANGELOG_PATH = COMMITTED_DIR / "guideline-changelog.md"
PROMPT_PATH = COMMITTED_DIR / "prompts" / "draft-v1.md"
GUIDELINE_PATH = REPO_ROOT / "docs" / "academic" / "review-emotion" / "annotation-guideline.md"


class BenchmarkError(Exception):
    """A refusal the command line reports without a traceback (and without any review text)."""


def data_dir() -> Path:
    configured = os.environ.get("REVIEW_EMOTION_DATA_DIR")
    if configured:
        return Path(configured).expanduser()
    return Path.home() / ".local" / "share" / "damascene-art" / "review-emotion"


def split_dir(split: str) -> Path:
    return data_dir() / "benchmark" / split


def manifest_path() -> Path:
    configured = os.environ.get("REVIEW_EMOTION_MANIFEST")
    return Path(configured).expanduser() if configured else DEFAULT_MANIFEST


def relative_to_repo(path: Path) -> str:
    try:
        return path.resolve().relative_to(REPO_ROOT).as_posix()
    except ValueError:
        return str(path)


def read_jsonl(path: Path) -> list[dict[str, Any]]:
    if not path.exists():
        raise BenchmarkError(f"missing file: {path.name} in {path.parent}")
    rows = []
    for number, line in enumerate(path.read_text(encoding="utf-8").splitlines(), start=1):
        if not line.strip():
            continue
        try:
            row = json.loads(line)
        except json.JSONDecodeError as error:
            raise BenchmarkError(f"{path.name} line {number}: not JSON ({error.msg})") from None
        if not isinstance(row, dict):
            raise BenchmarkError(f"{path.name} line {number}: not a JSON object")
        rows.append(row)
    return rows


def jsonl_text(rows: Iterable[dict[str, Any]]) -> str:
    return "".join(json.dumps(row, ensure_ascii=False) + "\n" for row in rows)


def write_jsonl(path: Path, rows: Iterable[dict[str, Any]]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(jsonl_text(rows), encoding="utf-8")


def sha256_bytes(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def sha256_file(path: Path) -> str:
    return sha256_bytes(path.read_bytes())


def load_manifest() -> dict[str, Any]:
    path = manifest_path()
    if not path.exists():
        return {"schema_version": 1, "splits": {}}
    return json.loads(path.read_text(encoding="utf-8"))


def save_manifest(manifest: dict[str, Any]) -> None:
    path = manifest_path()
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def require_dev_frozen(
    guideline: Path | None = None,
    questions: Path | None = None,
    changelog: Path | None = None,
) -> dict[str, Any]:
    """Refuse any test-split step until the dev freeze record exists.

    Also refuse when the guideline or the questions changed after the dev freeze and the
    change log does not name the new file's sha256.
    """
    record = load_manifest().get("splits", {}).get("dev")
    if not record or not record.get("frozen_at"):
        raise BenchmarkError(
            "the dev split is not frozen: freeze the guideline and the questions on dev "
            "(python -m review_emotion.benchmark.freeze --split dev) before opening the test split"
        )
    changelog_text = (changelog or CHANGELOG_PATH).read_text(encoding="utf-8") if (changelog or CHANGELOG_PATH).exists() else ""
    for name, path in (("guideline", guideline or GUIDELINE_PATH), ("questions", questions or QUESTIONS_PATH)):
        current = sha256_file(path)
        if current != record[name]["sha256"] and current not in changelog_text:
            raise BenchmarkError(
                f"the {name} file changed after the dev freeze; log the change (date, reason, new sha256 "
                f"{current}) in {(changelog or CHANGELOG_PATH).name} first"
            )
    return record


def run(main_body) -> None:
    """Run a command body, turning refusals into exit status 2 with a one-line message."""
    try:
        main_body()
    except BenchmarkError as error:
        print(f"refused: {error}", file=sys.stderr)
        raise SystemExit(2) from None

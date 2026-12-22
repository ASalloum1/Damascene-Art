"""Compose the generation prompt and record each generator's run.

    python -m review_emotion.benchmark.prompt build --split SPLIT
    python -m review_emotion.benchmark.prompt record --split SPLIT --generator MODEL --route TEXT
        --route-version TEXT --executed-model TEXT --thinking LEVEL [--date YYYY-MM-DD]

``build`` writes ``$REVIEW_EMOTION_DATA_DIR/benchmark/<split>/prompt.md``: the committed
``benchmark/prompts/draft-v1.md`` with its Syrian examples block replaced by
``$REVIEW_EMOTION_DATA_DIR/prompts/syrian-fewshot.md`` when that file exists (its sha256 must
match ``syrian-fewshot.source.json``), or by a note that no examples are included.
Those sentences come from a public corpus and are never committed. The command prints paths
and sha256 values only.

``record`` writes the run's generator record into ``<split>/generators.json``; the freeze
copies it into the manifest. It keeps hashes and the citation, never the sentences, and holds
later runs to the thinking level and executed model recorded at the pilot. A newer route version
(the app updated) is accepted only with the pilot's composed prompt, and the pilot's version is
kept beside it as ``pilot_route_version``.
"""

from __future__ import annotations

import argparse
import datetime as dt
import json
from typing import Any

from review_emotion.benchmark import GENERATORS, SPLITS
from review_emotion.benchmark.files import (
    PROMPT_PATH,
    BenchmarkError,
    data_dir,
    relative_to_repo,
    require_dev_frozen,
    run,
    sha256_bytes,
    sha256_file,
    split_dir,
)

BEGIN = "<!-- SYRIAN-FEWSHOT:BEGIN -->"
END = "<!-- SYRIAN-FEWSHOT:END -->"

WITH_EXAMPLES = (
    "These are real sentences written by Syrians online, taken from a public corpus. They are not "
    "reviews and carry no labels. Use them only to hear how Syrians write: spelling, word choice, rhythm. "
    "Never copy or adapt one of them into a text.\n\n"
)
WITHOUT_EXAMPLES = "No Syrian examples are included in this prompt. Follow the register rules above."


def fewshot_paths():
    folder = data_dir() / "prompts"
    return folder / "syrian-fewshot.md", folder / "syrian-fewshot.source.json"


def _fewshot() -> tuple[str | None, str | None, str | None]:
    """Return (sentences, sha256, citation), or three Nones when no examples file exists."""
    path, source_path = fewshot_paths()
    if not path.exists():
        return None, None, None
    if not source_path.exists():
        raise BenchmarkError(f"{path.name} has no {source_path.name} (citation, terms, sha256)")
    source = json.loads(source_path.read_text(encoding="utf-8"))
    digest = sha256_file(path)
    if source.get("sha256") != digest:
        raise BenchmarkError(f"{path.name} does not match the sha256 recorded in {source_path.name}")
    if not source.get("citation"):
        raise BenchmarkError(f"{source_path.name} has no citation")
    return path.read_text(encoding="utf-8").strip(), digest, source["citation"]


def compose() -> tuple[str, str | None, str | None]:
    template = PROMPT_PATH.read_text(encoding="utf-8")
    if template.count(BEGIN) != 1 or template.count(END) != 1:
        raise BenchmarkError(f"{PROMPT_PATH.name} must hold exactly one Syrian examples block")
    head, rest = template.split(BEGIN)
    _, tail = rest.split(END)
    sentences, digest, citation = _fewshot()
    block = WITH_EXAMPLES + sentences if sentences else WITHOUT_EXAMPLES
    return head + block + tail, digest, citation


def build(split: str) -> None:
    if split == "test":
        require_dev_frozen()
    text, digest, _ = compose()
    path = split_dir(split) / "prompt.md"
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text, encoding="utf-8")
    print(f"wrote {path}")
    print(f"sha256 {sha256_file(path)}  composed prompt")
    print(f"sha256 {sha256_file(PROMPT_PATH)}  {relative_to_repo(PROMPT_PATH)}")
    print(f"sha256 {digest}  syrian-fewshot.md" if digest else "no Syrian examples file: composed without examples")


def _records(split: str) -> dict[str, Any]:
    path = split_dir(split) / "generators.json"
    return json.loads(path.read_text(encoding="utf-8")) if path.exists() else {}


def record(split: str, generator: str, route: str, route_version: str, executed_model: str, thinking: str, date: str) -> None:
    if split == "test":
        require_dev_frozen()
    composed = split_dir(split) / "prompt.md"
    if not composed.exists():
        raise BenchmarkError(f"build the {split} prompt first (python -m review_emotion.benchmark.prompt build --split {split})")
    text, digest, citation = compose()
    if sha256_bytes(text.encode("utf-8")) != sha256_file(composed):
        raise BenchmarkError(f"the {split} prompt.md is stale; rebuild it before recording")
    pilot = _records("pilot").get(generator) if split != "pilot" else None
    if pilot:
        current = {"thinking_level": thinking, "executed_model": executed_model}
        for key, value in current.items():
            if pilot[key] != value:
                raise BenchmarkError(f"{generator} ran the pilot with {key} {pilot[key]!r}; every later run must use the same")
        if pilot["route_version"] != route_version and pilot["composed_prompt_sha256"] != sha256_file(composed):
            raise BenchmarkError(
                f"{generator} ran the pilot with route_version {pilot['route_version']!r}; a newer one is recorded "
                "only with the pilot's composed prompt"
            )
    records = _records(split)
    records[generator] = {
        "model_id": generator,
        "executed_model": executed_model,
        "route": route,
        "route_version": route_version,
        "thinking_level": thinking,
        "date": date,
        "prompt_file": relative_to_repo(PROMPT_PATH),
        "prompt_sha256": sha256_file(PROMPT_PATH),
        "composed_prompt_sha256": sha256_file(composed),
        "fewshot_sha256": digest,
        "fewshot_source": citation,
    }
    if pilot and pilot["route_version"] != route_version:
        records[generator]["pilot_route_version"] = pilot["route_version"]
    path = split_dir(split) / "generators.json"
    path.write_text(json.dumps(records, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"recorded {generator} for {split} in {path}")


def main(argv: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(prog="python -m review_emotion.benchmark.prompt", description=__doc__.split("\n")[0])
    sub = parser.add_subparsers(dest="command", required=True)
    b = sub.add_parser("build", help="compose prompt.md for a split")
    b.add_argument("--split", required=True, choices=SPLITS)
    r = sub.add_parser("record", help="record a generator's run for a split")
    r.add_argument("--split", required=True, choices=SPLITS)
    r.add_argument("--generator", required=True, choices=GENERATORS)
    r.add_argument("--route", required=True, help="e.g. 'T3 delegate_task, antigravity provider'")
    r.add_argument("--route-version", required=True, help="the route version the generator reports")
    r.add_argument("--executed-model", required=True, help="the executedModel T3 reports")
    r.add_argument("--thinking", required=True, help="thought_level (Antigravity) or effort (Claude)")
    r.add_argument("--date", default=dt.date.today().isoformat())
    args = parser.parse_args(argv)
    if args.command == "build":
        run(lambda: build(args.split))
    else:
        run(lambda: record(args.split, args.generator, args.route, args.route_version, args.executed_model, args.thinking, args.date))


if __name__ == "__main__":
    main()

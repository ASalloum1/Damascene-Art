"""The generation prompt builder and the generator run records, with synthetic few-shot text."""

import json

import pytest

from review_emotion.benchmark import prompt
from review_emotion.benchmark.files import PROMPT_PATH, sha256_file

FEWSHOT_SENTINEL = "جملةتجريبيةسرية"


@pytest.fixture(autouse=True)
def isolated(tmp_path, monkeypatch):
    monkeypatch.setenv("REVIEW_EMOTION_DATA_DIR", str(tmp_path / "data"))
    monkeypatch.setenv("REVIEW_EMOTION_MANIFEST", str(tmp_path / "manifest.json"))


@pytest.fixture
def fewshot(tmp_path):
    folder = tmp_path / "data" / "prompts"
    folder.mkdir(parents=True)
    path = folder / "syrian-fewshot.md"
    path.write_text(f"- {FEWSHOT_SENTINEL} واحد\n- {FEWSHOT_SENTINEL} اتنين\n", encoding="utf-8")
    source = {"citation": "Synthetic test corpus (2026)", "terms": "test only", "sha256": sha256_file(path)}
    (folder / "syrian-fewshot.source.json").write_text(json.dumps(source), encoding="utf-8")
    return path


def composed(tmp_path, split="dev"):
    return tmp_path / "data" / "benchmark" / split / "prompt.md"


def record_args(split="dev", generator="claude-opus-5-5", thinking="high", route_version="test-1.0", executed=None):
    return [
        "record", "--split", split, "--generator", generator, "--route", "T3 delegate_task, claudeAgent provider",
        "--route-version", route_version, "--executed-model", executed or generator, "--thinking", thinking, "--date", "2026-12-11",
    ]


def test_committed_prompt_has_one_insertion_point_and_no_examples():
    text = PROMPT_PATH.read_text(encoding="utf-8")
    assert text.count(prompt.BEGIN) == 1 and text.count(prompt.END) == 1
    assert "syrian-fewshot.md" in text


def test_build_without_examples_composes_a_clean_prompt(tmp_path, capsys):
    prompt.main(["build", "--split", "dev"])
    text = composed(tmp_path).read_text(encoding="utf-8")
    assert prompt.BEGIN not in text and prompt.END not in text
    assert "No Syrian examples are included" in text
    assert '{"id"' in text  # the output format survives composition
    out = capsys.readouterr().out
    assert sha256_file(composed(tmp_path)) in out


def test_build_inserts_the_external_examples_without_printing_them(tmp_path, fewshot, capsys):
    prompt.main(["build", "--split", "dev"])
    text = composed(tmp_path).read_text(encoding="utf-8")
    assert f"{FEWSHOT_SENTINEL} واحد" in text and "No Syrian examples" not in text
    assert prompt.BEGIN not in text
    captured = capsys.readouterr()
    assert FEWSHOT_SENTINEL not in captured.out + captured.err
    assert sha256_file(fewshot) in captured.out


def test_build_refuses_examples_whose_source_record_does_not_match(tmp_path, fewshot):
    fewshot.write_text(fewshot.read_text(encoding="utf-8") + f"- {FEWSHOT_SENTINEL} تلاتة\n", encoding="utf-8")
    with pytest.raises(SystemExit) as exc:
        prompt.main(["build", "--split", "dev"])
    assert exc.value.code == 2
    (fewshot.parent / "syrian-fewshot.source.json").unlink()
    with pytest.raises(SystemExit):
        prompt.main(["build", "--split", "dev"])
    assert not composed(tmp_path).exists()


def test_record_keeps_hashes_and_citation_but_never_the_sentences(tmp_path, fewshot, capsys):
    prompt.main(["build", "--split", "dev"])
    prompt.main(record_args())
    raw = (tmp_path / "data" / "benchmark" / "dev" / "generators.json").read_text(encoding="utf-8")
    assert FEWSHOT_SENTINEL not in raw
    rec = json.loads(raw)["claude-opus-5-5"]
    assert rec == {
        "model_id": "claude-opus-5-5",
        "executed_model": "claude-opus-5-5",
        "route": "T3 delegate_task, claudeAgent provider",
        "route_version": "test-1.0",
        "thinking_level": "high",
        "date": "2026-12-11",
        "prompt_file": "ai-services/review-emotion/benchmark/prompts/draft-v1.md",
        "prompt_sha256": sha256_file(PROMPT_PATH),
        "composed_prompt_sha256": sha256_file(composed(tmp_path)),
        "fewshot_sha256": sha256_file(fewshot),
        "fewshot_source": "Synthetic test corpus (2026)",
    }


def test_record_without_examples_says_so(tmp_path):
    prompt.main(["build", "--split", "dev"])
    prompt.main(record_args())
    rec = json.loads((tmp_path / "data" / "benchmark" / "dev" / "generators.json").read_text())["claude-opus-5-5"]
    assert rec["fewshot_sha256"] is None and rec["fewshot_source"] is None


def test_record_refuses_before_the_prompt_is_built():
    with pytest.raises(SystemExit) as exc:
        prompt.main(record_args())
    assert exc.value.code == 2


@pytest.mark.parametrize("change", [{"thinking": "low"}, {"executed": "claude-opus-5-6"}])
def test_later_runs_must_keep_the_pilot_values(change):
    prompt.main(["build", "--split", "pilot"])
    prompt.main(record_args(split="pilot"))
    prompt.main(["build", "--split", "dev"])
    with pytest.raises(SystemExit) as exc:
        prompt.main(record_args(split="dev", **change))
    assert exc.value.code == 2
    prompt.main(record_args(split="dev"))


def test_a_newer_route_version_is_recorded_beside_the_pilot_one(tmp_path):
    prompt.main(["build", "--split", "pilot"])
    prompt.main(record_args(split="pilot"))
    prompt.main(["build", "--split", "dev"])
    prompt.main(record_args(split="dev", route_version="test-2.0"))
    record = json.loads((tmp_path / "data" / "benchmark" / "dev" / "generators.json").read_text())["claude-opus-5-5"]
    assert record["route_version"] == "test-2.0"
    assert record["pilot_route_version"] == "test-1.0"


def test_a_newer_route_version_is_refused_when_the_composed_prompt_changed(tmp_path):
    prompt.main(["build", "--split", "pilot"])
    prompt.main(record_args(split="pilot"))
    pilot_path = tmp_path / "data" / "benchmark" / "pilot" / "generators.json"
    pilot = json.loads(pilot_path.read_text())
    pilot["claude-opus-5-5"]["composed_prompt_sha256"] = "0" * 64
    pilot_path.write_text(json.dumps(pilot))
    prompt.main(["build", "--split", "dev"])
    with pytest.raises(SystemExit) as exc:
        prompt.main(record_args(split="dev", route_version="test-2.0"))
    assert exc.value.code == 2


def test_test_prompt_is_refused_before_the_dev_freeze(tmp_path):
    with pytest.raises(SystemExit) as exc:
        prompt.main(["build", "--split", "test"])
    assert exc.value.code == 2
    assert not composed(tmp_path, "test").exists()

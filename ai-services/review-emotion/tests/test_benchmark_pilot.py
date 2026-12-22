"""Pilot blinding: the owner rates 20 Syrian drafts without knowing which model wrote each."""

import json

import pytest

from review_emotion.benchmark import pilot, quota

GENERATORS = ("claude-opus-5-5", "gemini-4-neon")
SENTINEL = "اختبارسري"
NOTE_SENTINEL = "notesentinel"


@pytest.fixture(autouse=True)
def isolated(tmp_path, monkeypatch):
    monkeypatch.setenv("REVIEW_EMOTION_DATA_DIR", str(tmp_path / "data"))
    monkeypatch.setenv("REVIEW_EMOTION_MANIFEST", str(tmp_path / "manifest.json"))


@pytest.fixture
def folder(tmp_path):
    quota.main(["--split", "pilot"])
    folder = tmp_path / "data" / "benchmark" / "pilot"
    for generator in GENERATORS:
        rows = []
        for line in (folder / f"slots.{generator}.jsonl").read_text(encoding="utf-8").splitlines():
            slot = json.loads(line)
            mixed = " fine ok" if "code_mixing" in slot["edge_cases"] else ""
            tag = "كلود" if generator == GENERATORS[0] else "جيميناي"
            rows.append({"id": slot["id"], "text": f"{SENTINEL} مسودة {tag} رقم {slot['id'][-3:]}{mixed}"})
        (folder / f"drafts.{generator}.jsonl").write_text(
            "".join(json.dumps(r, ensure_ascii=False) + "\n" for r in rows), encoding="utf-8"
        )
    return folder


def read_jsonl(path):
    return [json.loads(line) for line in path.read_text(encoding="utf-8").splitlines()]


def test_blind_sheet_hides_the_generator_and_the_slot(folder, capsys):
    pilot.main(["blind"])
    captured = capsys.readouterr()
    assert SENTINEL not in captured.out + captured.err
    sheet = read_jsonl(folder / "sheet.jsonl")
    assert len(sheet) == 20
    assert all(set(row) == {"id", "language", "text"} for row in sheet)
    assert all(row["id"].startswith("P") and "pilot-" not in row["id"] for row in sheet)
    key = json.loads((folder / ".blind-key.json").read_text())
    assert set(key) == {row["id"] for row in sheet}
    order = [key[row["id"]]["generator"] for row in sheet]
    assert order[:10] != [order[0]] * 10  # the two generators are interleaved
    assert sorted(v["generator"] for v in key.values()) == sorted(GENERATORS * 10)


def rate(folder, ratings):
    sheet = read_jsonl(folder / "sheet.jsonl")
    key = json.loads((folder / ".blind-key.json").read_text())
    rows = [{"id": row["id"], "rating": ratings[key[row["id"]]["generator"]], "note": NOTE_SENTINEL} for row in sheet]
    (folder / "ratings.jsonl").write_text("".join(json.dumps(r) + "\n" for r in rows), encoding="utf-8")
    return rows


def test_reveal_refuses_until_every_draft_is_rated(folder):
    pilot.main(["blind"])
    rows = rate(folder, {GENERATORS[0]: "usable", GENERATORS[1]: "unusable"})
    (folder / "ratings.jsonl").write_text("".join(json.dumps(r) + "\n" for r in rows[:-1]), encoding="utf-8")
    with pytest.raises(SystemExit) as exc:
        pilot.main(["reveal"])
    assert exc.value.code == 2


def test_reveal_prints_counts_per_generator_without_notes(folder, capsys):
    pilot.main(["blind"])
    rate(folder, {GENERATORS[0]: "usable_after_edits", GENERATORS[1]: "unusable"})
    capsys.readouterr()
    pilot.main(["reveal"])
    out = capsys.readouterr().out
    assert NOTE_SENTINEL not in out and SENTINEL not in out
    lines = {line.split()[0]: line.split()[1:] for line in out.splitlines() if line.split() and line.split()[0] in GENERATORS}
    assert lines[GENERATORS[0]] == ["0", "10", "0", "10"]
    assert lines[GENERATORS[1]] == ["0", "0", "10", "10"]


def test_reveal_rejects_an_unknown_rating(folder):
    pilot.main(["blind"])
    rate(folder, {GENERATORS[0]: "great", GENERATORS[1]: "usable"})
    with pytest.raises(SystemExit) as exc:
        pilot.main(["reveal"])
    assert exc.value.code == 2


def test_reveal_records_the_aggregates_and_the_owner_decision(folder, tmp_path):
    pilot.main(["blind"])
    rate(folder, {GENERATORS[0]: "usable", GENERATORS[1]: "unusable"})
    pilot.main(["reveal", "--record", "--syrian-writer", GENERATORS[0]])
    manifest = json.loads((tmp_path / "manifest.json").read_text())
    assert manifest["pilot"]["ratings"][GENERATORS[1]] == {"usable": 0, "usable_after_edits": 0, "unusable": 10}
    assert manifest["pilot"]["syrian_writer"] == GENERATORS[0]
    assert NOTE_SENTINEL not in json.dumps(manifest)

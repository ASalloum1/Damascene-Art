"""Draft checks and the merge into items.jsonl, on synthetic drafts only."""

import json
import re

import pytest

from review_emotion.benchmark import drafts, quota
from review_emotion.benchmark.files import sha256_file

GENERATORS = ("claude-opus-5-5", "gemini-4-neon")
SENTINELS = ("zqxsentinel", "اختبارسري")


@pytest.fixture(autouse=True)
def isolated(tmp_path, monkeypatch):
    monkeypatch.setenv("REVIEW_EMOTION_DATA_DIR", str(tmp_path / "data"))
    monkeypatch.setenv("REVIEW_EMOTION_MANIFEST", str(tmp_path / "manifest.json"))


@pytest.fixture
def folder(tmp_path):
    quota.main(["--split", "dev"])
    return tmp_path / "data" / "benchmark" / "dev"


def slots(folder, generator=None):
    rows = [json.loads(line) for line in (folder / "slots.jsonl").read_text(encoding="utf-8").splitlines()]
    return [s for s in rows if generator is None or s["generator"] == generator]


def synthetic_text(slot):
    number = slot["id"][-3:]
    mixed = "code_mixing" in slot["edge_cases"]
    if slot["language"] == "en":
        return f"zqxsentinel synthetic fixture line {number} for {slot['split']}" + (" مرحبا" if mixed else "")
    dialect = "فصحى" if slot["language"] == "msa" else "شامي"
    return f"اختبارسري نص تجريبي {dialect} رقم {number} للتجربة" + (" fine ok" if mixed else "")


def write_drafts(folder, generator, rows):
    path = folder / f"drafts.{generator}.jsonl"
    path.write_text("".join(json.dumps(r, ensure_ascii=False) + "\n" for r in rows), encoding="utf-8")
    return path


def good_drafts(folder, generator):
    return [{"id": s["id"], "text": synthetic_text(s)} for s in slots(folder, generator)]


def assert_no_text(output):
    for sentinel in SENTINELS:
        assert sentinel not in output


def test_valid_drafts_print_counts_and_sha256_only(folder, capsys):
    path = write_drafts(folder, GENERATORS[0], good_drafts(folder, GENERATORS[0]))
    drafts.main(["validate", "--split", "dev", "--generator", GENERATORS[0]])
    captured = capsys.readouterr()
    assert_no_text(captured.out + captured.err)
    assert sha256_file(path) in captured.out
    assert re.search(r"\b24\b", captured.out)  # 24 slots for this generator on dev


def test_each_broken_rule_is_reported_by_id_without_text(folder, capsys):
    rows = good_drafts(folder, GENERATORS[0])
    en = next(r for r in rows if "-en-" in r["id"] and "مرحبا" not in r["text"])
    arabic = [r for r in rows if "-en-" not in r["id"] and "fine ok" not in r["text"]]
    missing = rows.pop()  # one slot left without a draft
    en["text"] = "اختبارسري نص عربي في خانة إنكليزية"  # wrong script
    arabic[0]["text"] = "   "  # empty
    arabic[1]["text"] = arabic[2]["text"]  # duplicate text
    arabic[3]["text"] = "اختبارسري " + "كلمة " * 200  # too long
    arabic[4]["stars"] = 5  # a generator returns only id and text
    rows.append({"id": "dev-msa-999", "text": "اختبارسري نص لخانة غير موجودة"})  # unexpected id
    rows.append(dict(rows[0]))  # duplicate id
    write_drafts(folder, GENERATORS[0], rows)

    with pytest.raises(SystemExit) as exc:
        drafts.main(["validate", "--split", "dev", "--generator", GENERATORS[0]])
    assert exc.value.code == 1
    captured = capsys.readouterr()
    out = captured.out + captured.err
    assert_no_text(out)
    for rule in ("missing", "unexpected_id", "duplicate_id", "empty", "script", "too_long", "duplicate_text", "extra_fields"):
        assert rule in out, rule
    for row_id in (missing["id"], en["id"], arabic[0]["id"], "dev-msa-999"):
        assert row_id in out


def test_code_mixing_slots_need_both_scripts(folder, capsys):
    rows = good_drafts(folder, GENERATORS[0])
    mixed_ids = {s["id"] for s in slots(folder, GENERATORS[0]) if "code_mixing" in s["edge_cases"]}
    assert mixed_ids
    for r in rows:
        if r["id"] in mixed_ids:
            r["text"] = r["text"].replace(" fine ok", "").replace(" مرحبا", "")
    write_drafts(folder, GENERATORS[0], rows)
    with pytest.raises(SystemExit):
        drafts.main(["validate", "--split", "dev", "--generator", GENERATORS[0]])
    out = capsys.readouterr().out
    assert all(i in out for i in mixed_ids)


def test_merge_writes_public_fields_only_in_a_shuffled_order(folder, capsys):
    for generator in GENERATORS:
        write_drafts(folder, generator, good_drafts(folder, generator))
    drafts.main(["merge", "--split", "dev"])
    captured = capsys.readouterr()
    assert_no_text(captured.out + captured.err)
    items = [json.loads(line) for line in (folder / "items.jsonl").read_text(encoding="utf-8").splitlines()]
    assert all(set(i) == {"id", "split", "language", "source", "text"} for i in items)
    assert sorted(i["id"] for i in items) == sorted(s["id"] for s in slots(folder))
    assert [i["id"] for i in items] != sorted(i["id"] for i in items)
    expected = {s["id"]: synthetic_text(s) for s in slots(folder)}
    assert all(i["text"] == expected[i["id"]] for i in items)


def test_merge_refuses_until_every_generator_delivered_valid_drafts(folder, capsys):
    write_drafts(folder, GENERATORS[0], good_drafts(folder, GENERATORS[0]))
    with pytest.raises(SystemExit) as exc:
        drafts.main(["merge", "--split", "dev"])
    assert exc.value.code != 0
    assert not (folder / "items.jsonl").exists()


def test_merge_refuses_the_same_text_from_both_generators(folder):
    first = good_drafts(folder, GENERATORS[0])
    second = good_drafts(folder, GENERATORS[1])
    arabic_first = next(r for r in first if "-en-" not in r["id"] and "fine ok" not in r["text"])
    arabic_second = next(r for r in second if "-en-" not in r["id"] and "fine ok" not in r["text"])
    arabic_second["text"] = arabic_first["text"]
    write_drafts(folder, GENERATORS[0], first)
    write_drafts(folder, GENERATORS[1], second)
    with pytest.raises(SystemExit):
        drafts.main(["merge", "--split", "dev"])
    assert not (folder / "items.jsonl").exists()


def test_test_split_drafts_are_refused_before_the_dev_freeze(capsys):
    for command in (["validate", "--split", "test", "--generator", GENERATORS[0]], ["merge", "--split", "test"]):
        with pytest.raises(SystemExit) as exc:
            drafts.main(command)
        assert exc.value.code == 2
        assert "dev split is not frozen" in capsys.readouterr().err

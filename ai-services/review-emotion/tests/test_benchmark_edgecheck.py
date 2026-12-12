"""The owner's edge-case check: the sheet it builds and the order it may be built in."""

import json
import re

import pytest

from review_emotion.benchmark import agreement, edgecheck, freeze
from test_benchmark_freeze import (  # noqa: F401 (isolated is autouse)
    AR_SENTINEL,
    SENTINEL,
    SLOT_ID,
    isolated,
    prepare,
    read_jsonl,
    write_edge_check,
    write_jsonl,
)

SHEET_KEYS = {"id", "text", "edge_cases", "item_hash"}


@pytest.fixture
def dev(tmp_path):
    return prepare(tmp_path, "dev", edge_check=False)


def prepare_test(tmp_path):
    """Freeze dev, then prepare test up to the agreement report, with B disagreeing on two items."""
    dev_folder = tmp_path / "data" / "benchmark" / "dev"
    write_edge_check(dev_folder, read_jsonl(dev_folder / "slots.jsonl"))
    freeze.main(["--split", "dev"])
    folder, slots = prepare(tmp_path, "test", edge_check=False)
    agreement.main(["sample"])
    ids = json.loads((folder / "sample.json").read_text())["ids"]
    intended = {s["id"]: s["intended"] for s in slots}
    rows = []
    for n, i in enumerate(ids):
        labels = dict(intended[i])
        if n < 2:
            labels["fear"] = 1 - labels["fear"]
        rows.append({"id": i, "annotator": "B", "labels": labels, "unclear": False, "note": "", "labelled_at": "2026-12-14T00:00:00Z"})
    write_jsonl(folder / "labels.B.jsonl", rows)
    agreement.main(["report", "--resamples", "20"])
    return folder, slots


def decide(folder):
    rows = read_jsonl(folder / "adjudication.jsonl")
    for row in rows:
        row["decided"], row["adjudicator"] = True, "owner"
    write_jsonl(folder / "adjudication.jsonl", rows)


def test_build_writes_the_edited_text_and_intended_cases_only(dev, capsys):
    folder, slots = dev
    capsys.readouterr()
    edgecheck.main(["build", "--split", "dev"])
    out = capsys.readouterr().out
    assert SENTINEL not in out and AR_SENTINEL not in out and not SLOT_ID.search(out)

    sheet = read_jsonl(folder / "edge-check.sheet.jsonl")
    with_cases = {s["id"]: s for s in slots if s["edge_cases"]}
    edited = {r["id"]: r for r in read_jsonl(folder / "edited.jsonl")}
    assert {row["id"] for row in sheet} == set(with_cases)
    assert len(sheet) == len(with_cases) == 11  # dev quota: 3 sarcasm, 2 negation, 3 mixing, 3 conflict, one case per slot
    for row in sheet:
        slot = with_cases[row["id"]]
        conflict = "star_text_conflict" in slot["edge_cases"]
        assert set(row) == (SHEET_KEYS | {"stars"} if conflict else SHEET_KEYS)
        assert row["text"] == edited[row["id"]]["text"]
        assert row["edge_cases"] == slot["edge_cases"]
        if conflict:
            assert row["stars"] == slot["stars"]
        assert re.fullmatch(r"[0-9a-f]{64}", row["item_hash"])
    assert len({row["item_hash"] for row in sheet}) == len(sheet)
    # counts per case are printed, never texts
    assert "sarcasm 3" in out and "syrian_negation 2" in out and "code_mixing 3" in out and "star_text_conflict 3" in out


def refused(argv, capsys):
    capsys.readouterr()
    with pytest.raises(SystemExit) as exc:
        edgecheck.main(argv)
    assert exc.value.code == 2
    return capsys.readouterr().err


def test_dev_waits_for_annotator_a_to_label_every_item(dev, capsys):
    folder, _ = dev
    labels = read_jsonl(folder / "labels.A.jsonl")
    write_jsonl(folder / "labels.A.jsonl", labels[:-1])
    err = refused(["build", "--split", "dev"], capsys)
    assert "1 missing" in err and not SLOT_ID.search(err)
    assert not (folder / "edge-check.sheet.jsonl").exists()
    write_jsonl(folder / "labels.A.jsonl", labels)
    edgecheck.main(["build", "--split", "dev"])


def test_test_waits_for_the_dev_freeze_and_a_decided_adjudication(dev, tmp_path, capsys):
    assert "dev split is not frozen" in refused(["build", "--split", "test"], capsys)
    folder, slots = prepare_test(tmp_path)
    assert "adjudication" in refused(["build", "--split", "test"], capsys)
    agreement.main(["adjudication"])
    assert "not decided" in refused(["build", "--split", "test"], capsys)
    decide(folder)
    edgecheck.main(["build", "--split", "test"])
    sheet = read_jsonl(folder / "edge-check.sheet.jsonl")
    assert {r["id"] for r in sheet} == {s["id"] for s in slots if s["edge_cases"]}


def test_test_sheet_waits_for_every_adjudication_line(dev, tmp_path, capsys):
    folder, _ = prepare_test(tmp_path)
    agreement.main(["adjudication"])
    decide(folder)
    rows = read_jsonl(folder / "adjudication.jsonl")
    rows[-1]["decided"] = False
    write_jsonl(folder / "adjudication.jsonl", rows)
    assert "1 of" in refused(["build", "--split", "test"], capsys)
    assert not (folder / "edge-check.sheet.jsonl").exists()


@pytest.mark.parametrize("existing", ["edge-check.sheet.jsonl", "edge-check.jsonl"])
def test_an_existing_sheet_or_result_needs_replace_and_no_freeze(dev, capsys, existing):
    folder, _ = dev
    edgecheck.main(["build", "--split", "dev"])
    (folder / "edge-check.jsonl").write_text("{}\n", encoding="utf-8")
    if existing == "edge-check.jsonl":
        (folder / "edge-check.sheet.jsonl").unlink()
    assert "--replace" in refused(["build", "--split", "dev"], capsys)
    edgecheck.main(["build", "--split", "dev", "--replace"])
    assert (folder / "edge-check.sheet.jsonl").exists()
    assert (folder / "edge-check.jsonl").read_text() == "{}\n"  # the owner's result is never deleted


def test_replace_is_refused_once_the_split_is_frozen(dev, tmp_path, capsys):
    folder, _ = dev
    edgecheck.main(["build", "--split", "dev"])
    manifest = tmp_path / "manifest.json"
    manifest.write_text(json.dumps({"schema_version": 1, "splits": {"dev": {"frozen_at": "2026-12-13T00:00:00Z"}}}))
    before = (folder / "edge-check.sheet.jsonl").read_bytes()
    assert "frozen" in refused(["build", "--split", "dev", "--replace"], capsys)
    assert (folder / "edge-check.sheet.jsonl").read_bytes() == before


def test_build_refuses_an_edit_pass_that_lacks_an_item(dev, capsys):
    folder, _ = dev
    edited = read_jsonl(folder / "edited.jsonl")
    write_jsonl(folder / "edited.jsonl", edited[1:])
    err = refused(["build", "--split", "dev"], capsys)
    assert "edited.jsonl" in err and not SLOT_ID.search(err)


def page_export(sheet, present=lambda item_id, case: True):
    """What the edge-check page exports for a sheet: every binding copied unchanged from its line."""
    binding = lambda line: {"item_hash": line["item_hash"]} if "item_hash" in line else {}  # noqa: E731
    return [{"id": line["id"], **binding(line), "checks": {c: present(line["id"], c) for c in line["edge_cases"]}, "note": ""} for line in sheet]


def test_freeze_refuses_a_check_made_before_the_text_changed_and_the_sheet_was_rebuilt(dev, capsys):
    folder, _ = dev
    edgecheck.main(["build", "--split", "dev"])
    old_sheet = read_jsonl(folder / "edge-check.sheet.jsonl")
    write_jsonl(folder / "edge-check.jsonl", page_export(old_sheet))
    changed = old_sheet[0]["id"]
    edited = read_jsonl(folder / "edited.jsonl")
    next(r for r in edited if r["id"] == changed)["text"] += " reworded after the check"
    write_jsonl(folder / "edited.jsonl", edited)
    edgecheck.main(["build", "--split", "dev", "--replace"])  # the owner's old result is kept

    capsys.readouterr()
    with pytest.raises(SystemExit) as exc:
        freeze.main(["--split", "dev"])
    assert exc.value.code == 2
    err = capsys.readouterr().err
    assert "1 " in err and "recheck" in err and not SLOT_ID.search(err)
    assert not (folder / "gold.jsonl").exists()

    # Rechecking only the changed item is enough: the other answers still match their text.
    new_sheet = {r["id"]: r for r in read_jsonl(folder / "edge-check.sheet.jsonl")}
    result = read_jsonl(folder / "edge-check.jsonl")
    for row in result:
        if row["id"] == changed:
            row["item_hash"] = new_sheet[changed]["item_hash"]
    write_jsonl(folder / "edge-check.jsonl", result)
    freeze.main(["--split", "dev"])

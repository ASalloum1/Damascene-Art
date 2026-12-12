"""The owner's edge-case check: the sheet it builds and the order it may be built in."""

import json

import pytest

from review_emotion.benchmark import edgecheck
from test_benchmark_freeze import AR_SENTINEL, SENTINEL, SLOT_ID, isolated, prepare, read_jsonl  # noqa: F401 (isolated is autouse)

SHEET_KEYS = {"id", "text", "edge_cases"}


@pytest.fixture
def dev(tmp_path):
    return prepare(tmp_path, "dev")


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
    # counts per case are printed, never texts
    assert "sarcasm 3" in out and "syrian_negation 2" in out and "code_mixing 3" in out and "star_text_conflict 3" in out

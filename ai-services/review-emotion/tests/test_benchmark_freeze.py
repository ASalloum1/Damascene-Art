"""The gold freeze and the committed manifest, run end to end on synthetic dev and test data."""

import json
import re
import shutil

import pytest

from review_emotion import EMOTIONS
from review_emotion.benchmark import agreement, drafts, files, freeze, prompt, quota
from review_emotion.benchmark.files import sha256_file

GENERATORS = ("claude-opus-5-5", "gemini-4-neon")
SENTINEL = "zqxsentinel"
AR_SENTINEL = "اختبارسري"
SLOT_ID = re.compile(r"(dev|test)-(msa|syr|en)-\d{3}")
GOLD_KEYS = {"id", "split", "language", "source", "stars", "text", "labels", "edge_cases", "generator"}


@pytest.fixture(autouse=True)
def isolated(tmp_path, monkeypatch):
    monkeypatch.setenv("REVIEW_EMOTION_DATA_DIR", str(tmp_path / "data"))
    monkeypatch.setenv("REVIEW_EMOTION_MANIFEST", str(tmp_path / "manifest.json"))
    # Work on copies of the guideline, questions and change log so a test may change them.
    for name in ("GUIDELINE_PATH", "QUESTIONS_PATH", "CHANGELOG_PATH"):
        copy = tmp_path / "committed" / getattr(files, name).name
        copy.parent.mkdir(exist_ok=True)
        shutil.copy(getattr(files, name), copy)
        monkeypatch.setattr(files, name, copy)


def read_jsonl(path):
    return [json.loads(line) for line in path.read_text(encoding="utf-8").splitlines()]


def write_jsonl(path, rows):
    path.write_text("".join(json.dumps(r, ensure_ascii=False) + "\n" for r in rows), encoding="utf-8")


def synthetic_text(slot):
    mixed = "code_mixing" in slot["edge_cases"]
    if slot["language"] == "en":
        return f"{SENTINEL} synthetic fixture line {slot['id'][-3:]}" + (" مرحبا" if mixed else "")
    dialect = "فصحى" if slot["language"] == "msa" else "شامي"
    return f"{AR_SENTINEL} نص {dialect} رقم {slot['id'][-3:]}" + (" fine ok" if mixed else "")


def write_edge_check(folder, slots, present=lambda item_id, case: True):
    """The owner's edge-case sheet and check, as the edgecheck command and the page would write them."""
    edited = {r["id"]: r for r in read_jsonl(folder / "edited.jsonl")}
    carriers = [s for s in sorted(slots, key=lambda s: s["id"]) if s["edge_cases"]]
    sheet = [dict({"id": s["id"], "text": edited[s["id"]]["text"], "edge_cases": s["edge_cases"]},
                  **({"stars": s["stars"]} if "star_text_conflict" in s["edge_cases"] else {})) for s in carriers]
    write_jsonl(folder / "edge-check.sheet.jsonl", sheet)
    checks = [{"id": s["id"], "checks": {c: present(s["id"], c) for c in s["edge_cases"]}, "note": SENTINEL} for s in carriers]
    write_jsonl(folder / "edge-check.jsonl", checks)
    return checks


def prepare(tmp_path, split, edge_check=True):
    """Quota, drafts, merge, edit pass, prompt records, annotator A's labels and the owner's edge-case check."""
    quota.main(["--split", split])
    folder = tmp_path / "data" / "benchmark" / split
    slots = read_jsonl(folder / "slots.jsonl")
    for generator in GENERATORS:
        write_jsonl(folder / f"drafts.{generator}.jsonl", [{"id": s["id"], "text": synthetic_text(s)} for s in slots if s["generator"] == generator])
    drafts.main(["merge", "--split", split])
    items = read_jsonl(folder / "items.jsonl")
    edited = [dict(i, flags=[], note="") for i in items]
    edited[0]["text"] += " edited"
    edited[0]["flags"] = ["not_realistic"]
    write_jsonl(folder / "edited.jsonl", edited)
    prompt.main(["build", "--split", split])
    for generator in GENERATORS:
        prompt.main(["record", "--split", split, "--generator", generator, "--route", "T3 delegate_task", "--route-version", "1",
                     "--executed-model", generator, "--thinking", "high", "--date", "2026-12-11"])
    labels = [{"id": s["id"], "annotator": "A", "labels": s["intended"], "unclear": s["id"].endswith("1"), "note": SENTINEL,
               "labelled_at": "2026-12-12T00:00:00Z"} for s in slots]
    write_jsonl(folder / "labels.A.jsonl", labels)
    if edge_check:
        write_edge_check(folder, slots)
    return folder, slots


@pytest.fixture
def dev(tmp_path):
    return prepare(tmp_path, "dev")


def test_dev_freeze_writes_gold_and_the_manifest_record(dev, tmp_path, capsys):
    folder, slots = dev
    capsys.readouterr()
    freeze.main(["--split", "dev"])
    out = capsys.readouterr().out
    assert SENTINEL not in out and AR_SENTINEL not in out and not SLOT_ID.search(out)

    gold = read_jsonl(folder / "gold.jsonl")
    edited = {r["id"]: r for r in read_jsonl(folder / "edited.jsonl")}
    by_id = {s["id"]: s for s in slots}
    assert len(gold) == 48
    for row in gold:
        slot = by_id[row["id"]]
        assert set(row) == GOLD_KEYS
        assert row["text"] == edited[row["id"]]["text"]
        assert row["labels"] == slot["intended"]  # A labelled the intents in this fixture
        assert (row["stars"], row["edge_cases"], row["generator"]) == (slot["stars"], slot["edge_cases"], slot["generator"])

    record = json.loads((tmp_path / "manifest.json").read_text())["splits"]["dev"]
    assert record["items"] == 48 and record["frozen_at"]
    assert record["gold_sha256"] == sha256_file(folder / "gold.jsonl")
    assert record["slots_sha256"] == sha256_file(folder / "slots.jsonl")
    assert record["drafts_sha256"] == {g: sha256_file(folder / f"drafts.{g}.jsonl") for g in GENERATORS}
    assert record["guideline"]["sha256"] == sha256_file(files.GUIDELINE_PATH)
    assert record["questions"]["sha256"] == sha256_file(files.QUESTIONS_PATH)
    for g in GENERATORS:
        rec = record["generators"][g]
        assert rec["model_id"] == g and rec["thinking_level"] == "high" and rec["route"] == "T3 delegate_task"
        assert rec["prompt_sha256"] == sha256_file(files.PROMPT_PATH)
        assert rec["items"] == 24
    assert record["edit_pass"]["flags"] == {"not_realistic": 1}
    assert record["unclear_a"] == sum(s["id"].endswith("1") for s in slots)
    assert record["edge_check_sha256"] == sha256_file(folder / "edge-check.jsonl")
    assert record["edge_check_sheet_sha256"] == sha256_file(folder / "edge-check.sheet.jsonl")
    assert SENTINEL not in json.dumps(record)


def test_gold_keeps_only_the_edge_cases_the_owner_saw_come_through(dev, tmp_path, capsys):
    folder, slots = dev
    carriers = sorted(s["id"] for s in slots if s["edge_cases"])
    missed = set(carriers[:3])
    write_edge_check(folder, slots, present=lambda item_id, case: item_id not in missed)
    capsys.readouterr()
    freeze.main(["--split", "dev"])
    out = capsys.readouterr().out
    assert SENTINEL not in out and AR_SENTINEL not in out and not SLOT_ID.search(out)

    by_id = {s["id"]: s for s in slots}
    gold = {r["id"]: r for r in read_jsonl(folder / "gold.jsonl")}
    for item_id, row in gold.items():
        assert row["edge_cases"] == ([] if item_id in missed else by_id[item_id]["edge_cases"])
    intended = {"sarcasm": 3, "syrian_negation": 2, "code_mixing": 3, "star_text_conflict": 3}
    not_through = dict.fromkeys(intended, 0)
    for item_id in missed:
        for case in by_id[item_id]["edge_cases"]:
            not_through[case] += 1
    record = json.loads((tmp_path / "manifest.json").read_text())["splits"]["dev"]
    assert record["edge_check"] == {
        "intended": intended,
        "came_through": {c: intended[c] - not_through[c] for c in intended},
        "not": not_through,
    }
    assert "edge check" in out


def test_a_frozen_split_cannot_be_frozen_again(dev):
    freeze.main(["--split", "dev"])
    with pytest.raises(SystemExit) as exc:
        freeze.main(["--split", "dev"])
    assert exc.value.code == 2


@pytest.mark.parametrize(
    "breakage",
    [
        "missing_label", "missing_record", "flag_without_edit", "bad_vector",
        "missing_edge_check", "edge_check_missing_item", "edge_check_extra_item", "edge_check_duplicate",
        "edge_check_missing_case", "edge_check_extra_case", "edge_check_not_boolean", "edge_check_stale_text",
        "edge_check_sheet_missing", "edge_check_sheet_missing_item",
    ],
)
def test_freeze_refuses_incomplete_inputs(dev, tmp_path, capsys, breakage):
    folder, slots = dev
    checks = read_jsonl(folder / "edge-check.jsonl")
    no_case = next(s["id"] for s in slots if not s["edge_cases"])
    if breakage == "missing_edge_check":
        (folder / "edge-check.jsonl").unlink()
    elif breakage == "edge_check_missing_item":
        write_jsonl(folder / "edge-check.jsonl", checks[1:])
    elif breakage == "edge_check_extra_item":
        write_jsonl(folder / "edge-check.jsonl", checks + [{"id": no_case, "checks": {"sarcasm": True}, "note": ""}])
    elif breakage == "edge_check_duplicate":
        write_jsonl(folder / "edge-check.jsonl", checks + checks[:1])
    elif breakage == "edge_check_missing_case":
        checks[0]["checks"] = {}
        write_jsonl(folder / "edge-check.jsonl", checks)
    elif breakage == "edge_check_extra_case":
        checks[0]["checks"]["syrian_negation" if "syrian_negation" not in checks[0]["checks"] else "sarcasm"] = True
        write_jsonl(folder / "edge-check.jsonl", checks)
    elif breakage == "edge_check_not_boolean":
        checks[0]["checks"] = {case: 1 for case in checks[0]["checks"]}
        write_jsonl(folder / "edge-check.jsonl", checks)
    elif breakage == "edge_check_sheet_missing":
        (folder / "edge-check.sheet.jsonl").unlink()
    elif breakage == "edge_check_sheet_missing_item":
        write_jsonl(folder / "edge-check.sheet.jsonl", read_jsonl(folder / "edge-check.sheet.jsonl")[1:])
    elif breakage == "edge_check_stale_text":
        edited = read_jsonl(folder / "edited.jsonl")
        target = next(r for r in edited if r["id"] == checks[0]["id"])
        target["text"] += " rewritten after the check"
        write_jsonl(folder / "edited.jsonl", edited)
    elif breakage == "missing_label":
        write_jsonl(folder / "labels.A.jsonl", read_jsonl(folder / "labels.A.jsonl")[:-1])
    elif breakage == "missing_record":
        records = json.loads((folder / "generators.json").read_text())
        del records[GENERATORS[1]]
        (folder / "generators.json").write_text(json.dumps(records))
    elif breakage == "flag_without_edit":
        edited = read_jsonl(folder / "edited.jsonl")
        edited[1]["flags"] = ["edge_case_missing"]  # flagged but the text was never fixed
        write_jsonl(folder / "edited.jsonl", edited)
    else:
        labels = read_jsonl(folder / "labels.A.jsonl")
        labels[0]["labels"]["joy"] = 2
        write_jsonl(folder / "labels.A.jsonl", labels)
    with pytest.raises(SystemExit) as exc:
        freeze.main(["--split", "dev"])
    assert exc.value.code == 2
    assert not (folder / "gold.jsonl").exists()
    assert "edge" in capsys.readouterr().err if breakage.startswith(("missing_edge", "edge_check")) else True
    assert "dev" not in json.loads((tmp_path / "manifest.json").read_text() if (tmp_path / "manifest.json").exists() else "{}").get("splits", {})


def test_test_split_is_refused_before_the_dev_freeze(tmp_path, capsys):
    with pytest.raises(SystemExit) as exc:
        freeze.main(["--split", "test"])
    assert exc.value.code == 2
    assert "dev split is not frozen" in capsys.readouterr().err


def test_a_guideline_change_after_the_dev_freeze_needs_a_change_log_entry(dev):
    freeze.main(["--split", "dev"])
    files.GUIDELINE_PATH.write_text(files.GUIDELINE_PATH.read_text(encoding="utf-8") + "\nA later clarification.\n", encoding="utf-8")
    with pytest.raises(SystemExit) as exc:
        quota.main(["--split", "test"])
    assert exc.value.code == 2
    new_sha = sha256_file(files.GUIDELINE_PATH)
    with files.CHANGELOG_PATH.open("a", encoding="utf-8") as log:
        log.write(f"| 2026-12-20 | v1.1 | guideline | {new_sha} | A clarification after the dev freeze. |\n")
    quota.main(["--split", "test"])


def test_test_freeze_applies_the_adjudicated_labels(dev, tmp_path, capsys):
    freeze.main(["--split", "dev"])
    folder, slots = prepare(tmp_path, "test")
    agreement.main(["sample"])
    ids = json.loads((folder / "sample.json").read_text())["ids"]
    intended = {s["id"]: s["intended"] for s in slots}
    b_rows = []
    for n, i in enumerate(ids):
        labels = dict(intended[i])
        if n < 4:
            labels["fear"] = 1 - labels["fear"]
        b_rows.append({"id": i, "annotator": "B", "labels": labels, "unclear": False, "note": "", "labelled_at": "2026-12-14T00:00:00Z"})
    write_jsonl(folder / "labels.B.jsonl", b_rows)

    with pytest.raises(SystemExit):  # agreement must be measured before adjudication
        freeze.main(["--split", "test"])
    agreement.main(["report", "--resamples", "50"])
    agreement.main(["adjudication"])
    with pytest.raises(SystemExit):  # undecided adjudication lines block the freeze
        freeze.main(["--split", "test"])

    adjudicated = read_jsonl(folder / "adjudication.jsonl")
    for row in adjudicated[:2]:
        row["final"] = row["B"]  # the owner sides with B on two items
    for row in adjudicated:
        row["decided"], row["adjudicator"] = True, "owner"
    write_jsonl(folder / "adjudication.jsonl", adjudicated)
    capsys.readouterr()
    freeze.main(["--split", "test"])
    out = capsys.readouterr().out
    assert SENTINEL not in out and AR_SENTINEL not in out and not SLOT_ID.search(out)

    gold = {r["id"]: r for r in read_jsonl(folder / "gold.jsonl")}
    assert len(gold) == 300
    for row in adjudicated[:2]:
        assert gold[row["id"]]["labels"] == row["B"]
    for row in adjudicated[2:]:
        assert gold[row["id"]]["labels"] == row["A"]
    record = json.loads((tmp_path / "manifest.json").read_text())["splits"]["test"]
    assert record["gold_sha256"] == sha256_file(folder / "gold.jsonl")
    assert record["labels_sha256"]["B"] == sha256_file(folder / "labels.B.jsonl")
    assert record["adjudication"] == {"sample_items": 60, "disagreements": 4, "changed_from_a": 2}

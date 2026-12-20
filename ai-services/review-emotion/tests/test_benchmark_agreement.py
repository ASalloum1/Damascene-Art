"""Second-labeller sample, agreement statistics and the adjudication list, on synthetic data."""

import json
import math
import re

import pytest

from review_emotion import EMOTIONS
from review_emotion.benchmark import agreement, quota
from review_emotion.benchmark.files import GUIDELINE_PATH, QUESTIONS_PATH, sha256_file

SENTINEL = "zqxsentinel"


def vec(*names):
    return {e: int(e in names) for e in EMOTIONS}


@pytest.fixture(autouse=True)
def isolated(tmp_path, monkeypatch):
    monkeypatch.setenv("REVIEW_EMOTION_DATA_DIR", str(tmp_path / "data"))
    monkeypatch.setenv("REVIEW_EMOTION_MANIFEST", str(tmp_path / "manifest.json"))


@pytest.fixture
def dev_frozen(tmp_path):
    record = {
        "frozen_at": "2026-12-12T10:00:00Z",
        "guideline": {"sha256": sha256_file(GUIDELINE_PATH)},
        "questions": {"sha256": sha256_file(QUESTIONS_PATH)},
    }
    (tmp_path / "manifest.json").write_text(json.dumps({"schema_version": 1, "splits": {"dev": record}}))


@pytest.fixture
def test_folder(tmp_path, dev_frozen):
    quota.main(["--split", "test"])
    folder = tmp_path / "data" / "benchmark" / "test"
    slots = [json.loads(line) for line in (folder / "slots.jsonl").read_text().splitlines()]
    edited = [
        {"id": s["id"], "split": "test", "language": s["language"], "source": s["source"], "text": f"{SENTINEL} {s['id']}"}
        for s in slots
    ]
    (folder / "edited.jsonl").write_text("".join(json.dumps(r) + "\n" for r in edited))
    return folder


def read_jsonl(path):
    return [json.loads(line) for line in path.read_text(encoding="utf-8").splitlines()]


# ---------- statistics, against hand-worked values ----------


def test_cohen_kappa_matches_a_hand_worked_example():
    a = [1, 1, 1, 1, 0, 0, 0, 0, 0, 0]
    b = [1, 1, 1, 0, 0, 0, 0, 0, 0, 1]
    # p_o = 0.8; p_e = 0.4*0.4 + 0.6*0.6 = 0.52; kappa = 0.28 / 0.48
    assert agreement.kappa(a, b) == pytest.approx(0.28 / 0.48)


def test_alpha_masi_matches_a_hand_worked_example():
    a = [{"joy"}, {"anger"}]
    b = [{"joy"}, {"sadness"}]
    # Krippendorff: D_o = (1/4)(1 + 1) = 0.5; D_e = 10/12; alpha = 1 - 0.5 / (10/12) = 0.4
    assert agreement.alpha_masi(a, b) == pytest.approx(0.4)
    assert agreement.alpha_masi(a, a) == pytest.approx(1.0)


def test_alpha_masi_treats_two_neutral_answers_as_agreement():
    # NLTK's masi_distance divides by zero on two empty sets; both neutral means distance 0.
    # Same arithmetic as above, with the empty set in place of joy.
    assert agreement.alpha_masi([set(), {"anger"}], [set(), {"sadness"}]) == pytest.approx(0.4)


def test_report_marks_undefined_labels_and_leaves_them_out_of_the_mean():
    a = [vec("joy"), vec("joy", "anger"), vec(), vec("sadness"), vec("joy")]
    b = [vec("joy"), vec("joy"), vec(), vec("sadness"), vec("anger")]
    stats = agreement.statistics(a, b, resamples=200, seed=1)
    assert math.isnan(stats["labels"]["fear"]["kappa"])  # nobody marked fear
    assert stats["labels"]["fear"]["kappa_defined"] is False
    defined = [e for e in EMOTIONS if stats["labels"][e]["kappa_defined"]]
    assert stats["mean_kappa"]["labels_covered"] == len(defined) == 3  # joy, sadness, anger
    assert stats["mean_kappa"]["value"] == pytest.approx(
        sum(stats["labels"][e]["kappa"] for e in defined) / len(defined)
    )
    assert stats["labels"]["joy"]["positives_a"] == 3 and stats["labels"]["joy"]["positives_b"] == 2
    assert stats["labels"]["joy"]["percent_agreement"] == pytest.approx(0.8)
    assert "neutral" in stats["labels"]
    low, high = stats["labels"]["joy"]["ci95"]
    assert low <= stats["labels"]["joy"]["kappa"] <= high
    assert agreement.statistics(a, b, resamples=200, seed=1) == stats


# ---------- sample ----------


def test_sample_takes_20_per_language_with_positives_for_every_emotion(test_folder, capsys):
    agreement.main(["sample"])
    out = capsys.readouterr().out
    assert SENTINEL not in out
    sample = json.loads((test_folder / "sample.json").read_text())
    slots = {s["id"]: s for s in read_jsonl(test_folder / "slots.jsonl")}
    chosen = [slots[i] for i in sample["ids"]]
    assert len(chosen) == 60
    assert {lang: sum(s["language"] == lang for s in chosen) for lang in ("msa", "syr", "en")} == {"msa": 20, "syr": 20, "en": 20}
    for language in ("msa", "syr", "en"):
        group = [s for s in chosen if s["language"] == language]
        for e in EMOTIONS:
            assert sum(s["intended"][e] for s in group) >= 4, (language, e)
        assert sum(not any(s["intended"].values()) for s in group) >= 3
    b_items = read_jsonl(test_folder / "items.B.jsonl")
    assert sorted(i["id"] for i in b_items) == sorted(sample["ids"])
    assert all(set(i) == {"id", "split", "language", "source", "text"} for i in b_items)


def test_sample_ignores_the_primary_labellers_labels(test_folder):
    agreement.main(["sample"])
    first = json.loads((test_folder / "sample.json").read_text())["ids"]
    (test_folder / "sample.json").unlink()
    (test_folder / "items.B.jsonl").unlink()
    labels = [{"id": s["id"], "annotator": "A", "labels": vec("joy"), "unclear": False, "note": "", "labelled_at": "2026-12-13T00:00:00Z"}
              for s in read_jsonl(test_folder / "slots.jsonl")]
    (test_folder / "labels.A.jsonl").write_text("".join(json.dumps(r) + "\n" for r in labels))
    agreement.main(["sample"])
    assert json.loads((test_folder / "sample.json").read_text())["ids"] == first


def test_sample_is_refused_before_the_dev_freeze(tmp_path, capsys):
    with pytest.raises(SystemExit) as exc:
        agreement.main(["sample"])
    assert exc.value.code == 2
    assert "dev split is not frozen" in capsys.readouterr().err


# ---------- report and adjudication ----------


def labels_file(folder, annotator, vectors):
    rows = [{"id": i, "annotator": annotator, "labels": v, "unclear": False, "note": SENTINEL, "labelled_at": "2026-12-13T00:00:00Z"}
            for i, v in vectors.items()]
    (folder / f"labels.{annotator}.jsonl").write_text("".join(json.dumps(r) + "\n" for r in rows))


@pytest.fixture
def labelled(test_folder):
    agreement.main(["sample"])
    ids = json.loads((test_folder / "sample.json").read_text())["ids"]
    slots = {s["id"]: s for s in read_jsonl(test_folder / "slots.jsonl")}
    a = {i: slots[i]["intended"] for i in slots}
    b = {i: dict(slots[i]["intended"]) for i in ids}
    flipped = ids[:5]
    for i in flipped:
        b[i]["surprise"] = 1 - b[i]["surprise"]
    labels_file(test_folder, "A", a)
    labels_file(test_folder, "B", b)
    return test_folder, flipped


def test_report_prints_aggregates_and_writes_them(labelled, capsys):
    folder, _ = labelled
    capsys.readouterr()
    agreement.main(["report", "--resamples", "200"])
    out = capsys.readouterr().out
    assert SENTINEL not in out and not re.search(r"test-(msa|syr|en)-\d{3}", out)
    for e in (*EMOTIONS, "neutral", "alpha_masi", "mean"):
        assert e in out
    saved = json.loads((folder / "agreement.json").read_text())
    assert saved["n_items"] == 60
    assert saved["labels"]["joy"]["kappa"] == pytest.approx(1.0)
    assert saved["labels"]["surprise"]["kappa"] < 1.0
    assert 0 < saved["alpha_masi"] < 1  # defined although many items are neutral for both
    assert "NaN" not in (folder / "agreement.json").read_text()  # strict JSON: undefined is null


def test_report_refuses_when_b_did_not_label_the_whole_sample(labelled):
    folder, _ = labelled
    rows = read_jsonl(folder / "labels.B.jsonl")[:-1]
    (folder / "labels.B.jsonl").write_text("".join(json.dumps(r) + "\n" for r in rows))
    with pytest.raises(SystemExit) as exc:
        agreement.main(["report"])
    assert exc.value.code == 2


def test_adjudication_lists_exactly_the_disagreements(labelled, capsys):
    folder, flipped = labelled
    agreement.main(["adjudication"])
    out = capsys.readouterr().out
    assert SENTINEL not in out
    rows = read_jsonl(folder / "adjudication.jsonl")
    assert sorted(r["id"] for r in rows) == sorted(flipped)
    for r in rows:
        assert r["disagree"] == ["surprise"]
        assert r["final"] == r["A"] and r["decided"] is False
    with pytest.raises(SystemExit):
        agreement.main(["adjudication"])  # never overwrite the owner's decisions


def test_adjudication_writes_the_owner_sheet_without_the_intended_labels(labelled, capsys):
    folder, flipped = labelled
    agreement.main(["adjudication"])
    out = capsys.readouterr().out
    assert SENTINEL not in out and "adjudicate.html" in out
    sheet = read_jsonl(folder / "adjudication.sheet.jsonl")
    edited = {r["id"]: r for r in read_jsonl(folder / "edited.jsonl")}
    labels_a = {r["id"]: r["labels"] for r in read_jsonl(folder / "labels.A.jsonl")}
    labels_b = {r["id"]: r["labels"] for r in read_jsonl(folder / "labels.B.jsonl")}
    assert [r["id"] for r in sheet] == [r["id"] for r in read_jsonl(folder / "adjudication.jsonl")]
    for r in sheet:
        assert set(r) == {"id", "text", "disagree", "A", "B"}  # never the intended labels, generator or notes
        assert r["text"] == edited[r["id"]]["text"]
        assert r["A"] == labels_a[r["id"]] and r["B"] == labels_b[r["id"]]
        assert r["disagree"] == ["surprise"]
    assert sorted(r["id"] for r in sheet) == sorted(flipped)

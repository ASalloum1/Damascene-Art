"""Benchmark scoring: refuses unverified gold, prints aggregate metrics only. Synthetic fixtures only."""

import hashlib
import json

import numpy as np
import pytest

from review_emotion import EMOTIONS
from review_emotion.baseline import fit, save_model
from review_emotion.scoring import main


@pytest.fixture(autouse=True)
def isolated(tmp_path, monkeypatch):
    monkeypatch.setenv("REVIEW_EMOTION_DATA_DIR", str(tmp_path / "data"))
    monkeypatch.setenv("REVIEW_EMOTION_MANIFEST", str(tmp_path / "committed" / "manifest.json"))


def six(*positives):
    return {e: int(e in positives) for e in EMOTIONS}


SECRET = "zqxsecretreviewtext"


def gold_rows():
    return [
        {"id": "t-msa-1", "split": "test", "language": "msa", "source": "product_review", "stars": 5,
         "text": f"{SECRET} سعيدة", "labels": six("joy"), "edge_cases": [], "generator": "claude-opus-5-5"},
        {"id": "t-syr-1", "split": "test", "language": "syr", "source": "store_rating", "stars": 1,
         "text": f"{SECRET} غاضب", "labels": six("anger", "disgust"), "edge_cases": ["sarcasm"], "generator": "gemini-4-neon"},
        {"id": "t-en-1", "split": "test", "language": "en", "source": "product_review", "stars": 3,
         "text": f"{SECRET} plain parcel", "labels": six(), "edge_cases": ["sarcasm", "code_mixing"], "generator": "gemini-4-neon"},
    ]


def write_gold(tmp_path, rows=None, recorded_sha=None, split="test"):
    folder = tmp_path / "data" / "benchmark" / split
    folder.mkdir(parents=True)
    data = "".join(json.dumps(row, ensure_ascii=False) + "\n" for row in (rows or gold_rows())).encode("utf-8")
    (folder / "gold.jsonl").write_bytes(data)
    # The record shape written by part B's freeze step (review_emotion/benchmark/freeze.py).
    manifest = {"schema_version": 1, "splits": {split: {
        "items": len(rows or gold_rows()),
        "frozen_at": "2026-12-10T00:00:00Z",
        "gold_sha256": recorded_sha or hashlib.sha256(data).hexdigest(),
    }}}
    path = tmp_path / "committed" / "manifest.json"
    path.parent.mkdir(parents=True)
    path.write_text(json.dumps(manifest), encoding="utf-8")


def write_predictions(tmp_path, probs_by_id):
    path = tmp_path / "predictions.jsonl"
    path.write_text("".join(json.dumps({"id": i, "probs": p}) + "\n" for i, p in probs_by_id.items()), encoding="utf-8")
    return path


def perfect():
    return {
        "t-msa-1": {**dict.fromkeys(EMOTIONS, 0.1), "joy": 0.9},
        "t-syr-1": {**dict.fromkeys(EMOTIONS, 0.1), "anger": 0.8, "disgust": 0.7},
        "t-en-1": dict.fromkeys(EMOTIONS, 0.1),
    }


def score(tmp_path, capsys, *extra):
    code = main(["score", "--split", "test", "--predictions", str(tmp_path / "predictions.jsonl"), *extra])
    out = capsys.readouterr()
    return code, out.out, out.err


def test_score_prints_overall_and_every_breakdown(tmp_path, capsys):
    write_gold(tmp_path)
    write_predictions(tmp_path, perfect())

    code, out, _ = score(tmp_path, capsys)

    assert code == 0
    for heading in ("Overall", "Per language", "Per source", "Per edge case", "Per generator (descriptive only)"):
        assert heading in out
    for group in ("msa", "syr", "en", "product_review", "store_rating", "sarcasm", "code_mixing", "(none)",
                  "claude-opus-5-5", "gemini-4-neon"):
        assert f"| {group} |" in out
    assert "| all | 3 | 1.000 |" in out


def test_score_never_prints_review_text_or_ids(tmp_path, capsys):
    write_gold(tmp_path)
    write_predictions(tmp_path, perfect())

    _, out, err = score(tmp_path, capsys)

    assert SECRET not in out + err
    assert "t-msa-1" not in out + err


def test_score_applies_per_emotion_thresholds(tmp_path, capsys):
    write_gold(tmp_path)
    write_predictions(tmp_path, perfect())
    thresholds = tmp_path / "thresholds.json"
    thresholds.write_text(json.dumps({**dict.fromkeys(EMOTIONS, 0.5), "joy": 0.95}), encoding="utf-8")

    _, out, _ = score(tmp_path, capsys, "--thresholds", str(thresholds))

    assert "| all | 3 | 1.000 |" not in out
    assert "joy 0.95" in out


def test_score_writes_the_aggregate_report_as_json(tmp_path, capsys):
    write_gold(tmp_path)
    write_predictions(tmp_path, perfect())

    score(tmp_path, capsys, "--json", str(tmp_path / "report.json"))

    report = json.loads((tmp_path / "report.json").read_text(encoding="utf-8"))
    assert report["overall"]["macro_f1"] == pytest.approx(1.0)
    assert set(report["per_generator_descriptive"]) == {"claude-opus-5-5", "gemini-4-neon"}
    assert SECRET not in json.dumps(report)


def test_score_refuses_gold_whose_hash_differs_from_the_manifest(tmp_path, capsys):
    write_gold(tmp_path, recorded_sha="0" * 64)
    write_predictions(tmp_path, perfect())

    code, out, err = score(tmp_path, capsys)

    assert code == 2
    assert "sha256" in err
    assert "Macro-F1" not in out


def test_score_refuses_when_the_manifest_has_no_gold_hash_for_the_split(tmp_path, capsys):
    write_gold(tmp_path, split="dev")
    (tmp_path / "data" / "benchmark" / "test").mkdir()
    write_predictions(tmp_path, perfect())

    code, _, err = score(tmp_path, capsys)

    assert code == 2
    assert "manifest" in err


def test_score_refuses_when_the_manifest_is_missing(tmp_path, capsys):
    write_gold(tmp_path)
    (tmp_path / "committed" / "manifest.json").unlink()
    write_predictions(tmp_path, perfect())

    code, _, err = score(tmp_path, capsys)

    assert code == 2
    assert "manifest" in err


@pytest.mark.parametrize(
    ("change", "message"),
    [
        (lambda p: p.pop("t-en-1"), "1 gold item(s) have no prediction"),
        (lambda p: p.update({"extra": dict.fromkeys(EMOTIONS, 0.1)}), "1 prediction(s) are not in the gold set"),
    ],
)
def test_score_refuses_predictions_that_do_not_match_the_gold_ids(tmp_path, capsys, change, message):
    write_gold(tmp_path)
    predictions = perfect()
    change(predictions)
    write_predictions(tmp_path, predictions)

    code, _, err = score(tmp_path, capsys)

    assert code == 2
    assert message in err
    assert "t-en-1" not in err and "extra" not in err


def test_score_refuses_duplicate_predictions(tmp_path, capsys):
    write_gold(tmp_path)
    path = write_predictions(tmp_path, perfect())
    path.write_text(path.read_text(encoding="utf-8") * 2, encoding="utf-8")

    code, _, err = score(tmp_path, capsys)

    assert code == 2
    assert "3 duplicate" in err


def test_score_refuses_a_prediction_outside_zero_to_one(tmp_path, capsys):
    write_gold(tmp_path)
    predictions = perfect()
    predictions["t-msa-1"]["joy"] = 1.5
    write_predictions(tmp_path, predictions)

    code, _, err = score(tmp_path, capsys)

    assert code == 2
    assert "probabilities" in err


def test_score_refuses_gold_with_a_malformed_label_vector(tmp_path, capsys):
    rows = gold_rows()
    rows[0]["labels"] = {"joy": 1}
    write_gold(tmp_path, rows=rows)
    write_predictions(tmp_path, perfect())

    code, _, err = score(tmp_path, capsys)

    assert code == 2
    assert "labels" in err


def save_tiny_model(tmp_path):
    texts, labels = [], []
    for i in range(6):
        for word, emotion in (("سعيدة", "joy"), ("حزين", "sadness"), ("غاضب", "anger"), ("خائف", "fear"),
                              ("مقرف", "disgust"), ("wow", "surprise"), ("parcel", None)):
            texts.append(f"{word} {i}")
            labels.append([int(e == emotion) for e in EMOTIONS])
    save_model(fit(texts, np.array(labels)), dict.fromkeys(EMOTIONS, 0.3), tmp_path / "data" / "models" / "tfidf-ekman6.joblib")


def test_tfidf_command_predicts_a_benchmark_split_and_scores_it(tmp_path, capsys):
    write_gold(tmp_path)
    save_tiny_model(tmp_path)

    code = main(["tfidf", "--split", "test"])
    out = capsys.readouterr().out

    assert code == 0
    predictions = [json.loads(line) for line in (tmp_path / "data" / "predictions" / "tfidf-ekman6.test.jsonl").read_text().splitlines()]
    assert sorted(p["id"] for p in predictions) == ["t-en-1", "t-msa-1", "t-syr-1"]
    assert set(predictions[0]["probs"]) == set(EMOTIONS)
    assert "threshold 0.5" in out and "thresholds tuned on Validation" in out
    assert "Per generator (descriptive only)" in out
    assert SECRET not in out


def test_tfidf_command_refuses_unverified_gold_before_predicting(tmp_path, capsys):
    write_gold(tmp_path, recorded_sha="0" * 64)
    save_tiny_model(tmp_path)

    code = main(["tfidf", "--split", "test"])

    assert code == 2
    assert not (tmp_path / "data" / "predictions").exists()


def test_tfidf_command_refuses_to_write_predictions_inside_the_benchmark_folder(tmp_path, capsys):
    write_gold(tmp_path)
    save_tiny_model(tmp_path)

    code = main(["tfidf", "--split", "test", "--out", str(tmp_path / "data" / "benchmark" / "test" / "preds.jsonl")])

    assert code == 2
    assert not (tmp_path / "data" / "benchmark" / "test" / "preds.jsonl").exists()


def test_score_refuses_to_write_its_report_inside_the_benchmark_folder(tmp_path, capsys):
    write_gold(tmp_path)
    write_predictions(tmp_path, perfect())
    target = tmp_path / "data" / "benchmark" / "test" / "report.json"

    code, _, err = score(tmp_path, capsys, "--json", str(target))

    assert code == 2
    assert "benchmark folder" in err
    assert not target.exists()


# --- The from-scratch models (#121): torch and sentencepiece only; skipped where they are missing ---

SCRATCH_MODELS = ("bigru", "transformer")


@pytest.fixture
def scratch_checkpoint(tmp_path, request):
    pytest.importorskip("torch")
    pytest.importorskip("sentencepiece")
    from review_emotion.neural import save_checkpoint, train
    from review_emotion.scratch import checkpoint_file
    from review_emotion.tokenizer import Tokenizer, train_tokenizer

    texts, labels = [], []
    for i in range(6):
        for word, emotion in (("سعيدة", "joy"), ("حزين", "sadness"), ("غاضب", "anger"), ("خائف", "fear"),
                              ("مقرف", "disgust"), ("wow", "surprise"), ("parcel", None)):
            texts.append(f"{word} number {i} plain parcel today")
            labels.append([int(e == emotion) for e in EMOTIONS])
    train_tokenizer(texts * 4, tmp_path / "spm.model", vocab_size=300)
    tiny = {"shared": {"max_len": 8, "batch_size": 8, "max_epochs": 2},
            "bigru": {"embedding_dim": 8, "hidden_size": 8},
            "transformer": {"d_model": 8, "num_layers": 1, "num_heads": 2, "ff_dim": 16, "warmup_epochs": 0}}
    model = request.param
    trained = train(model, texts, np.array(labels), texts, np.array(labels), Tokenizer.load(tmp_path / "spm.model"),
                    seed=1, device="cpu", hyperparameters=tiny)
    save_checkpoint(trained, checkpoint_file(model))
    return model


@pytest.mark.parametrize("scratch_checkpoint", SCRATCH_MODELS, indirect=True)
def test_scratch_model_command_predicts_a_benchmark_split_and_scores_both_readings(tmp_path, capsys, scratch_checkpoint):
    model = scratch_checkpoint
    write_gold(tmp_path)

    code = main([model, "--split", "test"])
    out = capsys.readouterr().out

    assert code == 0
    path = tmp_path / "data" / "predictions" / f"{model}-ekman6.test.jsonl"
    predictions = [json.loads(line) for line in path.read_text().splitlines()]
    assert sorted(p["id"] for p in predictions) == ["t-en-1", "t-msa-1", "t-syr-1"]
    assert all(set(p["probs"]) == set(EMOTIONS) for p in predictions)
    primary, secondary = ("threshold 0.5", "thresholds tuned on Validation") if model == "bigru" else (
        "thresholds tuned on Validation", "threshold 0.5")
    assert f"{primary} (primary)" in out and f"{secondary} (secondary)" in out
    assert out.index("(primary)") < out.index("(secondary)")
    assert "seed-134 checkpoint" in out
    assert "Per generator (descriptive only)" in out
    assert SECRET not in out and "t-msa-1" not in out


@pytest.mark.parametrize("scratch_checkpoint", SCRATCH_MODELS, indirect=True)
def test_scratch_model_command_refuses_unverified_gold_before_predicting(tmp_path, capsys, scratch_checkpoint):
    write_gold(tmp_path, recorded_sha="0" * 64)

    code = main([scratch_checkpoint, "--split", "test"])

    assert code == 2
    assert not (tmp_path / "data" / "predictions").exists()


@pytest.mark.parametrize("scratch_checkpoint", SCRATCH_MODELS, indirect=True)
def test_scratch_model_command_refuses_to_write_predictions_inside_the_benchmark_folder(tmp_path, capsys, scratch_checkpoint):
    write_gold(tmp_path)
    target = tmp_path / "data" / "benchmark" / "test" / "preds.jsonl"

    code = main([scratch_checkpoint, "--split", "test", "--out", str(target)])

    assert code == 2
    assert not target.exists()


@pytest.mark.parametrize("model", SCRATCH_MODELS)
def test_scratch_model_command_refuses_without_a_trained_checkpoint(tmp_path, capsys, model):
    write_gold(tmp_path)

    code = main([model, "--split", "test"])

    assert code == 2
    assert f"scratch train {model} --seed 134" in capsys.readouterr().err

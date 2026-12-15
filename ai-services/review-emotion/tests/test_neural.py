"""The two from-scratch models (#94 §4): BiGRU + pooling and the compact Transformer encoder.

Tiny settings on CPU with synthetic text; the real settings are fixed in `neural.HYPERPARAMETERS`.
"""

import numpy as np
import pytest

pytest.importorskip("torch")
pytest.importorskip("sentencepiece")

from review_emotion import EMOTIONS  # noqa: E402
from review_emotion.metrics import evaluate, tune_thresholds  # noqa: E402
from review_emotion.neural import load_checkpoint, pos_weight, predict_proba, save_checkpoint, train  # noqa: E402
from review_emotion.tokenizer import Tokenizer, train_tokenizer  # noqa: E402

WORDS = {
    "joy": ["happy", "delighted", "سعيدة"],
    "sadness": ["sad", "gloomy", "حزين"],
    "anger": ["angry", "furious", "غاضب"],
    "fear": ["scared", "afraid", "خائف"],
    "disgust": ["gross", "nasty", "مقرف"],
    "surprise": ["shocked", "unexpected", "مفاجأة"],
}
TINY = {
    "shared": {"max_len": 16, "batch_size": 16, "max_epochs": 30, "patience": 3, "eval_batch_size": 64},
    "bigru": {"embedding_dim": 24, "hidden_size": 24, "learning_rate": 0.01},
    "transformer": {"d_model": 24, "num_layers": 1, "num_heads": 2, "ff_dim": 48, "learning_rate": 0.003, "warmup_epochs": 0},
}
MODELS = ("bigru", "transformer")


def synthetic(repeats=6):
    texts, labels = [], []
    for i in range(repeats):
        for j, emotion in enumerate(EMOTIONS):
            for word in WORDS[emotion]:
                texts.append(f"{word} today number {i}")
                labels.append([int(k == j) for k in range(len(EMOTIONS))])
        texts.append(f"plain text about the parcel {i}")
        labels.append([0] * len(EMOTIONS))
    return texts, np.array(labels)


@pytest.fixture(autouse=True)
def isolated(tmp_path, monkeypatch):
    monkeypatch.setenv("REVIEW_EMOTION_DATA_DIR", str(tmp_path / "data"))


@pytest.fixture(scope="module")
def tokenizer(tmp_path_factory):
    path = tmp_path_factory.mktemp("models") / "spm.model"
    texts, _ = synthetic()
    train_tokenizer(texts * 3, path, vocab_size=330)
    return Tokenizer.load(path)


def fit(name, tokenizer, seed=7, train_labels=None, **shared):
    texts, labels = synthetic()
    hyperparameters = {**TINY, "shared": {**TINY["shared"], **shared}}
    train_labels = labels if train_labels is None else train_labels
    return train(name, texts, train_labels, texts, labels, tokenizer, seed=seed, device="cpu", hyperparameters=hyperparameters)


def noisy(labels, seed=0):
    """Every third row gets another row's labels: training on these overfits, so Validation peaks then falls."""
    rng = np.random.default_rng(seed)
    out = labels.copy()
    rows = np.arange(0, len(labels), 3)
    out[rows] = labels[rng.permutation(rows)]
    return out


@pytest.fixture(scope="module", params=MODELS)
def trained(request, tokenizer):
    return fit(request.param, tokenizer)


def test_model_gives_one_probability_per_emotion(trained):
    probs = predict_proba(trained, ["so happy", "nothing here"], device="cpu")

    assert probs.shape == (2, len(EMOTIONS))
    assert ((probs >= 0) & (probs <= 1)).all()


def test_model_learns_the_emotion_words(trained):
    probs = predict_proba(trained, ["furious today", "سعيدة today"], device="cpu")

    assert probs[0].argmax() == EMOTIONS.index("anger")
    assert probs[1].argmax() == EMOTIONS.index("joy")


def test_model_is_fixed_by_the_seed(tokenizer):
    texts, _ = synthetic(1)
    for name in MODELS:
        first = predict_proba(fit(name, tokenizer, seed=3, max_epochs=2), texts, device="cpu")
        second = predict_proba(fit(name, tokenizer, seed=3, max_epochs=2), texts, device="cpu")
        third = predict_proba(fit(name, tokenizer, seed=4, max_epochs=2), texts, device="cpu")

        assert np.array_equal(first, second)
        assert not np.array_equal(first, third)


def test_a_text_reads_the_same_alone_and_in_a_batch_of_other_lengths(trained):
    text = "furious today"
    alone = predict_proba(trained, [text], device="cpu")
    batch = predict_proba(trained, ["a much longer text about a happy parcel today", text, "sad"], device="cpu")

    assert np.allclose(alone[0], batch[1], atol=1e-5)


def test_model_reads_empty_and_overlong_texts(trained):
    probs = predict_proba(trained, ["", "   ", "happy " * 1000], device="cpu")

    assert probs.shape == (3, len(EMOTIONS))
    assert np.isfinite(probs).all()


@pytest.mark.parametrize("name", MODELS)
def test_training_stops_after_patience_epochs_without_gain_and_keeps_the_best_epoch(tokenizer, name):
    texts, labels = synthetic()
    trained = fit(name, tokenizer, train_labels=noisy(labels), max_epochs=60, patience=2)
    scores = [epoch["validation_macro_f1"] for epoch in trained.history]

    assert len(trained.history) == trained.best_epoch + 2 < 60
    assert scores[trained.best_epoch - 1] == max(scores)
    probs = predict_proba(trained, texts, device="cpu")
    restored = evaluate(labels, probs, EMOTIONS, trained.primary_thresholds)["macro_f1"]
    assert restored == pytest.approx(max(scores), abs=1e-6)


def test_saved_thresholds_are_tuned_on_validation_with_the_restored_weights(trained):
    texts, labels = synthetic()
    probs = predict_proba(trained, texts, device="cpu")

    assert trained.thresholds_tuned == tune_thresholds(labels, probs, EMOTIONS)


def test_primary_reading_is_threshold_half_for_bigru_and_tuned_for_transformer(trained):
    expected = dict.fromkeys(EMOTIONS, 0.5) if trained.name == "bigru" else trained.thresholds_tuned

    assert trained.primary_thresholds == expected


def test_pos_weight_is_negatives_over_positives_per_emotion():
    labels = [[1, 0], [0, 0], [1, 1], [0, 0]]

    assert pos_weight(labels).tolist() == [1.0, 3.0]


def test_checkpoint_keeps_weights_thresholds_and_tokenizer(trained, tmp_path):
    path = tmp_path / "models" / f"{trained.name}.pt"
    texts = ["so sad", "سعيدة جدا", ""]

    save_checkpoint(trained, path)
    loaded = load_checkpoint(path)

    assert loaded.name == trained.name and loaded.seed == trained.seed
    assert loaded.thresholds_tuned == trained.thresholds_tuned
    assert loaded.tokenizer.sha256 == trained.tokenizer.sha256
    assert np.array_equal(predict_proba(loaded, texts, device="cpu"), predict_proba(trained, texts, device="cpu"))


def test_latency_reports_percentiles_for_single_reviews(trained):
    from review_emotion.neural import latency

    result = latency(trained, ["so sad"] * 30, device="cpu", warmup=5)

    assert result["device"] == "cpu" and result["n"] == 30
    assert 0 < result["p50_ms"] <= result["p95_ms"]

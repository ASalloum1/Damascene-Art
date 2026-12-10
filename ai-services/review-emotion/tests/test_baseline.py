"""The TF-IDF (char + word n-grams) One-vs-Rest Logistic Regression baseline."""

import numpy as np
import pytest

from review_emotion import EMOTIONS
from review_emotion.baseline import fit, load_model, predict_proba, save_model
from review_emotion.text import normalize

WORDS = {
    "joy": ["happy", "delighted", "سعيدة"],
    "sadness": ["sad", "gloomy", "حزين"],
    "anger": ["angry", "furious", "غاضب"],
    "fear": ["scared", "afraid", "خائف"],
    "disgust": ["gross", "nasty", "مقرف"],
    "surprise": ["shocked", "unexpected", "مفاجأة"],
}


def synthetic():
    texts, labels = [], []
    for i in range(8):
        for j, emotion in enumerate(EMOTIONS):
            for word in WORDS[emotion]:
                texts.append(f"{word} today number {i}")
                labels.append([int(k == j) for k in range(len(EMOTIONS))])
        texts.append(f"plain text about the parcel {i}")
        labels.append([0] * len(EMOTIONS))
    return texts, np.array(labels)


@pytest.fixture(scope="module")
def model():
    texts, labels = synthetic()
    return fit(texts, labels, seed=7)


def test_arabic_normalisation_unifies_alef_teh_marbuta_alef_maqsura_and_drops_tatweel():
    assert normalize("أإآٱ") == "اااا"
    assert normalize("مكتبة") == "مكتبه"
    assert normalize("على") == "علي"
    assert normalize("جـمـيـل") == "جميل"
    assert normalize("Great DAY") == "Great DAY"


def test_baseline_gives_one_probability_per_label(model):
    probs = predict_proba(model, ["so happy", "nothing here"])

    assert probs.shape == (2, len(EMOTIONS))
    assert ((probs >= 0) & (probs <= 1)).all()


def test_baseline_learns_the_emotion_words(model):
    probs = predict_proba(model, ["furious today", "سعيدة today"])

    assert probs[0, EMOTIONS.index("anger")] == probs[0].max()
    assert probs[1, EMOTIONS.index("joy")] == probs[1].max()


def test_baseline_reads_arabic_spelling_variants_as_the_same_text(model):
    probs = predict_proba(model, ["سعيدة جدا", "سعيده جدا", "سعـيـدة جدا"])

    assert np.allclose(probs[0], probs[1])
    assert np.allclose(probs[0], probs[2])


def test_baseline_is_fixed_by_the_seed():
    texts, labels = synthetic()
    first = predict_proba(fit(texts, labels, seed=3), texts)
    second = predict_proba(fit(texts, labels, seed=3), texts)

    assert np.array_equal(first, second)


def test_saved_model_keeps_its_thresholds_and_predictions(model, tmp_path):
    path = tmp_path / "models" / "tfidf.joblib"
    thresholds = dict.fromkeys(EMOTIONS, 0.4)

    save_model(model, thresholds, path)
    loaded, loaded_thresholds = load_model(path)

    assert loaded_thresholds == thresholds
    assert np.array_equal(predict_proba(loaded, ["so sad"]), predict_proba(model, ["so sad"]))


def test_doc_tables_are_rendered_from_the_metric_json():
    from review_emotion.baseline import tables
    from review_emotion.metrics import evaluate

    result = evaluate([[1, 0, 0, 0, 0, 0], [0, 0, 0, 0, 0, 0]], [[0.9] + [0.1] * 5, [0.1] * 6], EMOTIONS)
    ekman6 = {
        "reading": "ekman6",
        "train_rows": {"semeval-ar": 1}, "cost": {"fit_seconds": 1.5, "predict_seconds": 0.25, "peak_rss_mib": 300.0, "features": 10},
        "results": {
            "threshold_0.5": {"semeval_test": {"all": result, "ar": result, "en": result}, "validation": {"all": result}},
            "tuned_on_validation": {"semeval_test": {"all": result, "ar": result, "en": result}, "validation": {"all": result}},
        },
        "thresholds_tuned": dict.fromkeys(EMOTIONS, 0.3),
    }

    markdown = tables(ekman6, None)

    assert "| Test set | n | Macro-F1 |" in markdown
    assert "| all | 2 | 1.000 |" in markdown
    assert "#### Ekman 6, Validation, Macro-F1" in markdown
    assert "300" in markdown

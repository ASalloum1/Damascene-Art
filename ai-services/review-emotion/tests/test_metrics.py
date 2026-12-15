"""Multi-label metrics. Expected values are worked by hand in the comments."""

import pytest

from review_emotion.metrics import evaluate, evaluate_groups, tune_thresholds

LABELS = ["a", "b"]
GOLD = [[1, 0], [0, 1], [1, 1], [0, 0]]
PROBS = [[0.9, 0.2], [0.6, 0.7], [0.4, 0.8], [0.1, 0.3]]
# At 0.5 the predictions are [[1,0],[1,1],[0,1],[0,0]].
# a: TP 1 (row 0), FP 1 (row 1), FN 1 (row 2) -> P 0.5, R 0.5, F1 0.5
# b: TP 2 (rows 1, 2), no FP/FN              -> P 1,   R 1,   F1 1


def test_per_label_precision_recall_f1_and_support():
    result = evaluate(GOLD, PROBS, LABELS)

    assert result["per_label"]["a"] == {"precision": 0.5, "recall": 0.5, "f1": 0.5, "support": 2, "predicted": 2}
    assert result["per_label"]["b"] == {"precision": 1.0, "recall": 1.0, "f1": 1.0, "support": 2, "predicted": 2}


def test_macro_and_micro_f1():
    result = evaluate(GOLD, PROBS, LABELS)

    assert result["macro_f1"] == pytest.approx(0.75)  # (0.5 + 1) / 2
    assert result["macro_f1_over"] == ["a", "b"]
    assert result["micro_f1"] == pytest.approx(0.75)  # 2·3 / (2·3 + 1 FP + 1 FN)


def test_subset_accuracy_and_hamming_loss():
    result = evaluate(GOLD, PROBS, LABELS)

    assert result["n"] == 4
    assert result["subset_accuracy"] == pytest.approx(0.5)  # rows 0 and 3 match exactly
    assert result["hamming_loss"] == pytest.approx(0.25)  # 2 wrong cells of 8


def test_neutral_accuracy_on_gold_neutral_items_and_neutral_precision():
    gold = [[0, 0], [0, 0], [1, 0], [0, 1]]
    probs = [[0.1, 0.1], [0.7, 0.1], [0.2, 0.3], [0.1, 0.9]]
    # Predicted neutral: rows 0 and 2. Gold neutral: rows 0 and 1.

    neutral = evaluate(gold, probs, LABELS)["neutral"]

    assert neutral == {"gold": 2, "predicted": 2, "accuracy_on_gold_neutral": 0.5, "precision": 0.5}


def test_neutral_scores_are_undefined_without_neutral_items():
    neutral = evaluate([[1, 0]], [[0.9, 0.1]], LABELS)["neutral"]

    assert neutral == {"gold": 0, "predicted": 0, "accuracy_on_gold_neutral": None, "precision": None}


def test_brier_score_per_label_then_averaged():
    brier = evaluate(GOLD, PROBS, LABELS)["brier"]

    assert brier["per_label"]["a"] == pytest.approx(0.185)  # (0.01 + 0.36 + 0.36 + 0.01) / 4
    assert brier["per_label"]["b"] == pytest.approx(0.065)  # (0.04 + 0.09 + 0.04 + 0.09) / 4
    assert brier["mean"] == pytest.approx(0.125)


def test_ece_uses_ten_equal_width_bins_on_the_positive_probability():
    gold = [[0], [1], [1], [1]]
    probs = [[0.15], [0.15], [0.95], [0.95]]
    # Bin [0.1, 0.2): mean p 0.15, positive rate 0.5 -> 0.35 × 2/4
    # Bin [0.9, 1.0]: mean p 0.95, positive rate 1.0 -> 0.05 × 2/4

    ece = evaluate(gold, probs, ["c"])["ece"]

    assert ece["per_label"]["c"] == pytest.approx(0.2)
    assert ece["bins"] == 10


def test_ece_is_averaged_over_labels():
    ece = evaluate(GOLD, PROBS, LABELS)["ece"]

    # Every item sits alone in its bin: a -> (0.1 + 0.6 + 0.6 + 0.1) / 4; b -> (0.2 + 0.3 + 0.2 + 0.3) / 4
    assert ece["per_label"]["a"] == pytest.approx(0.35)
    assert ece["per_label"]["b"] == pytest.approx(0.25)
    assert ece["mean"] == pytest.approx(0.3)


def test_a_probability_of_exactly_one_falls_in_the_last_bin():
    assert evaluate([[1]], [[1.0]], ["c"])["ece"]["per_label"]["c"] == pytest.approx(0.0)


def test_per_label_thresholds():
    result = evaluate(GOLD, PROBS, LABELS, thresholds={"a": 0.65, "b": 0.5})
    # a at 0.65 predicts row 0 only: TP 1, FN 1 -> P 1, R 0.5, F1 2/3

    assert result["per_label"]["a"]["f1"] == pytest.approx(2 / 3)
    assert result["thresholds"] == {"a": 0.65, "b": 0.5}


def test_f1_is_undefined_and_left_out_of_macro_when_a_label_has_no_gold_and_no_predictions():
    result = evaluate([[1, 0], [0, 0]], [[0.8, 0.1], [0.2, 0.2]], LABELS)

    assert result["per_label"]["b"] == {"precision": None, "recall": None, "f1": None, "support": 0, "predicted": 0}
    assert result["macro_f1"] == pytest.approx(1.0)
    assert result["macro_f1_over"] == ["a"]


def test_missed_positives_give_zero_f1_and_undefined_precision():
    result = evaluate([[1, 0]], [[0.1, 0.1]], LABELS)

    assert result["per_label"]["a"] == {"precision": None, "recall": 0.0, "f1": 0.0, "support": 1, "predicted": 0}


def test_metrics_work_for_any_number_of_labels():
    labels = [f"l{i}" for i in range(11)]
    gold = [[1] * 11, [0] * 11]
    probs = [[0.9] * 11, [0.1] * 11]

    result = evaluate(gold, probs, labels)

    assert result["macro_f1"] == pytest.approx(1.0)
    assert set(result["per_label"]) == set(labels)


def test_every_metric_runs_per_group_and_an_item_may_belong_to_several_groups():
    groups = [["x"], ["y"], ["x", "y"], []]

    result = evaluate_groups(GOLD, PROBS, LABELS, groups)

    assert set(result) == {"x", "y"}
    assert result["x"]["n"] == 2  # rows 0 and 2
    assert result["x"]["per_label"]["a"]["f1"] == pytest.approx(2 / 3)  # TP row 0, FN row 2
    assert result["y"]["n"] == 2  # rows 1 and 2
    assert result["y"]["subset_accuracy"] == pytest.approx(0.0)


def test_groups_may_be_given_as_one_name_per_item():
    result = evaluate_groups(GOLD, PROBS, LABELS, ["ar", "ar", "en", "en"])

    assert result["ar"]["n"] == 2
    assert result["en"]["n"] == 2


def test_tuned_threshold_maximises_f1_on_the_grid():
    gold = [[1], [1], [0], [0]]
    probs = [[0.9], [0.35], [0.3], [0.1]]

    assert tune_thresholds(gold, probs, ["c"]) == {"c": 0.35}


def test_tied_thresholds_prefer_the_one_closest_to_one_half():
    assert tune_thresholds([[1], [0]], [[0.9], [0.1]], ["c"]) == {"c": 0.5}


def test_scores_agree_with_scikit_learn_on_random_data():
    import numpy as np
    from sklearn.metrics import accuracy_score, f1_score, hamming_loss

    rng = np.random.default_rng(0)
    gold = (rng.random((200, 6)) < 0.3).astype(int)
    probs = rng.random((200, 6))
    pred = (probs >= 0.5).astype(int)

    result = evaluate(gold, probs, [str(i) for i in range(6)])

    assert result["macro_f1"] == pytest.approx(f1_score(gold, pred, average="macro"))
    assert result["micro_f1"] == pytest.approx(f1_score(gold, pred, average="micro"))
    assert result["subset_accuracy"] == pytest.approx(accuracy_score(gold, pred))
    assert result["hamming_loss"] == pytest.approx(hamming_loss(gold, pred))

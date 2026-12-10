"""The 11/28-to-Ekman collapse: one rule, applied as a code step."""

import pytest

from review_emotion import EMOTIONS
from review_emotion.ekman import SEMEVAL_TO_EKMAN, collapse, goemotions_rule

SEMEVAL_ZERO = {
    "anger": 0, "anticipation": 0, "disgust": 0, "fear": 0, "joy": 0, "love": 0,
    "optimism": 0, "pessimism": 0, "sadness": 0, "surprise": 0, "trust": 0,
}


def semeval(**positives):
    return {**SEMEVAL_ZERO, **positives}


def six(**positives):
    return {e: positives.get(e, 0) for e in EMOTIONS}


def test_love_and_optimism_become_joy():
    assert collapse(semeval(love=1), SEMEVAL_TO_EKMAN) == six(joy=1)
    assert collapse(semeval(optimism=1, joy=1), SEMEVAL_TO_EKMAN) == six(joy=1)


def test_pessimism_becomes_sadness():
    assert collapse(semeval(pessimism=1, anger=1), SEMEVAL_TO_EKMAN) == six(sadness=1, anger=1)


def test_ekman_labels_keep_their_own_name():
    row = semeval(anger=1, disgust=1, fear=1, sadness=1, surprise=1)
    assert collapse(row, SEMEVAL_TO_EKMAN) == six(anger=1, disgust=1, fear=1, sadness=1, surprise=1)


def test_a_row_whose_only_labels_were_dropped_is_removed():
    assert collapse(semeval(trust=1), SEMEVAL_TO_EKMAN) is None
    assert collapse(semeval(trust=1, anticipation=1), SEMEVAL_TO_EKMAN) is None


def test_a_row_that_was_neutral_in_the_original_stays_neutral():
    assert collapse(semeval(), SEMEVAL_TO_EKMAN) == six()


def test_dropped_labels_beside_a_kept_one_do_not_remove_the_row():
    assert collapse(semeval(trust=1, surprise=1), SEMEVAL_TO_EKMAN) == six(surprise=1)


def test_output_follows_the_project_emotion_order():
    assert list(collapse(semeval(fear=1), SEMEVAL_TO_EKMAN)) == list(EMOTIONS)


def test_an_unknown_source_label_is_refused():
    with pytest.raises(KeyError):
        collapse({**SEMEVAL_ZERO, "boredom": 1}, SEMEVAL_TO_EKMAN)


def test_goemotions_rule_comes_from_the_official_mapping_file():
    mapping = {
        "anger": ["anger", "annoyance"],
        "joy": ["joy", "gratitude"],
        "surprise": ["surprise", "curiosity"],
    }
    rule = goemotions_rule(mapping)
    assert rule == {
        "anger": "anger", "annoyance": "anger", "joy": "joy", "gratitude": "joy",
        "surprise": "surprise", "curiosity": "surprise",
    }
    row = {"anger": 0, "annoyance": 0, "joy": 0, "gratitude": 1, "surprise": 0, "curiosity": 1}
    assert collapse(row, rule) == six(joy=1, surprise=1)


def test_goemotions_mapping_with_a_non_ekman_group_is_refused():
    with pytest.raises(ValueError):
        goemotions_rule({"joy": ["joy"], "neutral": ["neutral"]})


def test_goemotions_mapping_listing_a_label_twice_is_refused():
    with pytest.raises(ValueError):
        goemotions_rule({"joy": ["love"], "sadness": ["love"]})

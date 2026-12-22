"""GoEmotions sample and the pooled, stratified 85/15 Train/Validation split."""

import json
from collections import Counter

import pytest

from review_emotion import EMOTIONS
from review_emotion.ekman import goemotions_rule
from review_emotion.splits import (
    SplitError,
    build_manifest,
    label_stats,
    pool_rows,
    prepare_goemotions,
    sample_goemotions,
    stratified_split,
)

RULE = goemotions_rule({
    "joy": ["joy", "gratitude"], "sadness": ["sadness"], "anger": ["anger"],
    "fear": ["fear"], "disgust": ["disgust"], "surprise": ["surprise", "curiosity"],
})


def six(*positives):
    return {e: int(e in positives) for e in EMOTIONS}


def go_row(row_id, *labels):
    return {"id": row_id, "text": f"text {row_id}", "language": "en", "labels": list(labels)}


def test_goemotions_neutral_rows_become_all_zero_and_contradictory_rows_are_left_out():
    rows = [go_row("a", "neutral"), go_row("b", "neutral", "joy"), go_row("c", "gratitude", "curiosity")]

    kept, excluded = prepare_goemotions(rows, RULE)

    assert [(r["id"], r["ekman"]) for r in kept] == [("a", six()), ("c", six("joy", "surprise"))]
    assert excluded == {"neutral_plus_emotion": 1}


def ekman_row(row_id, *positives, corpus="goemotions"):
    return {"id": row_id, "corpus": corpus, "ekman": six(*positives)}


def test_sample_caps_each_stratum_and_keeps_small_strata_whole():
    rows = (
        [ekman_row(f"j{i}", "joy") for i in range(10)]
        + [ekman_row(f"n{i}") for i in range(6)]
        + [ekman_row(f"f{i}", "fear") for i in range(2)]
    )

    sample, strata = sample_goemotions(rows, cap=4, seed=1)

    assert strata == {"joy": 4, "neutral": 4, "fear": 2}
    assert len(sample) == 10


def test_a_multi_label_row_counts_toward_its_rarest_emotion():
    rows = [ekman_row(f"j{i}", "joy") for i in range(5)] + [ekman_row("jf", "joy", "fear")]

    _, strata = sample_goemotions(rows, cap=10, seed=1)

    assert strata == {"joy": 5, "fear": 1}


def test_sample_is_fixed_by_the_seed():
    rows = [ekman_row(f"j{i:02d}", "joy") for i in range(40)]
    ids = lambda seed: [r["id"] for r in sample_goemotions(rows, cap=5, seed=seed)[0]]

    assert ids(7) == ids(7)
    assert ids(7) != ids(8)
    assert ids(7) == [r["id"] for r in sample_goemotions(list(reversed(rows)), cap=5, seed=7)[0]]


def test_split_puts_fifteen_percent_of_each_stratum_in_validation():
    rows = [{"id": f"a{i:03d}", "key": "a"} for i in range(100)] + [{"id": f"b{i:03d}", "key": "b"} for i in range(20)]

    assignment = stratified_split(rows, key=lambda r: r["key"], fraction=0.15, seed=3)

    assert set(assignment) == {r["id"] for r in rows}
    validation = Counter(r["key"] for r in rows if assignment[r["id"]] == "validation")
    assert validation == {"a": 15, "b": 3}


def test_split_is_fixed_by_the_seed_and_not_by_input_order():
    rows = [{"id": f"a{i:03d}", "key": "a"} for i in range(50)]
    split = lambda data, seed: stratified_split(data, key=lambda r: r["key"], fraction=0.15, seed=seed)

    assert split(rows, 3) == split(list(reversed(rows)), 3)
    assert split(rows, 3) != split(rows, 4)


def semeval_row(row_id, language, **labels):
    base = dict.fromkeys(
        ["anger", "anticipation", "disgust", "fear", "joy", "love", "optimism", "pessimism", "sadness", "surprise", "trust"], 0
    )
    return {"id": row_id, "text": f"tweet {row_id}", "language": language, "labels": {**base, **labels}}


def fake_semeval():
    data = {}
    for language in ("ar", "en"):
        for split in ("train", "dev", "test"):
            prefix = f"{language}-{split}"
            data[(language, split)] = (
                [semeval_row(f"{prefix}-joy{i}", language, joy=1) for i in range(30)]
                + [semeval_row(f"{prefix}-love{i}", language, love=1) for i in range(5)]
                + [semeval_row(f"{prefix}-neutral{i}", language) for i in range(3)]
                + [semeval_row(f"{prefix}-trust{i}", language, trust=1) for i in range(2)]
            )
    return data


def fake_goemotions():
    return (
        [go_row(f"g-joy{i}", "joy") for i in range(30)]
        + [go_row(f"g-neutral{i}", "neutral") for i in range(30)]
        + [go_row(f"g-mixed{i}", "neutral", "anger") for i in range(4)]
    )


def test_manifest_pools_semeval_train_and_dev_with_the_goemotions_sample_and_never_the_test():
    manifest = build_manifest(fake_semeval(), fake_goemotions(), RULE, seed=5, cap=10)

    ids = {i for part in manifest["rows"].values() for corpus_ids in part.values() for i in corpus_ids}
    assert not any("-test-" in i for i in ids)
    assert {i for i in ids if i.startswith("ar-dev-joy")} == {f"ar-dev-joy{i}" for i in range(30)}
    assert {i for i in ids if i.startswith("g-")} == {i for i in ids if i.startswith("g-joy") or i.startswith("g-neutral")}
    assert len([i for i in ids if i.startswith("g-")]) == 20
    assert manifest["goemotions"]["strata"] == {"joy": 10, "neutral": 10}
    assert manifest["goemotions"]["excluded"] == {"neutral_plus_emotion": 4}


def test_manifest_removes_rows_left_empty_by_the_collapse_but_keeps_original_neutral_rows():
    manifest = build_manifest(fake_semeval(), fake_goemotions(), RULE, seed=5, cap=10)

    ids = {i for part in manifest["rows"].values() for corpus_ids in part.values() for i in corpus_ids}
    assert not any("trust" in i for i in ids)
    assert {f"en-train-neutral{i}" for i in range(3)} <= ids
    removed = manifest["removed_newly_empty"]
    assert removed["semeval-ar"]["test"] == ["ar-test-trust0", "ar-test-trust1"]
    assert removed["semeval-en"]["train"] == ["en-train-trust0", "en-train-trust1"]


def test_manifest_holds_ids_only():
    manifest = build_manifest(fake_semeval(), fake_goemotions(), RULE, seed=5, cap=10)

    assert "tweet" not in json.dumps(manifest)
    assert "text " not in json.dumps(manifest)


def test_manifest_splits_each_corpus_about_85_15():
    manifest = build_manifest(fake_semeval(), fake_goemotions(), RULE, seed=5, cap=10)

    for corpus in ("semeval-ar", "semeval-en", "goemotions"):
        train = len(manifest["rows"]["train"][corpus])
        validation = len(manifest["rows"]["validation"][corpus])
        assert validation == pytest.approx(0.15 * (train + validation), abs=2)


def test_pool_rows_returns_the_manifest_rows_with_their_ekman_labels():
    semeval, goemotions = fake_semeval(), fake_goemotions()
    manifest = build_manifest(semeval, goemotions, RULE, seed=5, cap=10)

    pool = pool_rows(manifest, semeval, goemotions, RULE)

    assert {r["id"] for r in pool["validation"]} == {
        i for corpus_ids in manifest["rows"]["validation"].values() for i in corpus_ids
    }
    love = next(r for r in pool["train"] + pool["validation"] if r["id"] == "ar-train-love0")
    assert love["ekman"] == six("joy")
    assert love["corpus"] == "semeval-ar"
    assert love["text"] == "tweet ar-train-love0"


def test_pool_rows_refuses_a_manifest_id_missing_from_the_corpora():
    semeval, goemotions = fake_semeval(), fake_goemotions()
    manifest = build_manifest(semeval, goemotions, RULE, seed=5, cap=10)
    manifest["rows"]["train"]["semeval-en"].append("not-in-corpus")

    with pytest.raises(SplitError, match="1 id"):
        pool_rows(manifest, semeval, goemotions, RULE)


def test_label_stats_count_positives_neutral_and_multi_label_rows():
    rows = [ekman_row("a", "joy", "fear"), ekman_row("b", "joy"), ekman_row("c")]

    stats = label_stats({"train/all": rows})

    assert stats == {"train/all": {
        "n": 3,
        "positives": {"joy": 2, "sadness": 0, "anger": 0, "fear": 1, "disgust": 0, "surprise": 0},
        "neutral": 1,
        "multi_label": 1,
    }}

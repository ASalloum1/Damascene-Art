"""Quota sheet for the #120 benchmark: every quota from #94 §5 and the protocol note."""

import json
import re
from collections import Counter

import pytest

from review_emotion import EMOTIONS
from review_emotion.benchmark import quota

GENERATORS = ("claude-opus-5-5", "gemini-4-neon")
NEGATIVE = {"sadness", "anger", "fear", "disgust"}


@pytest.fixture(autouse=True)
def isolated(tmp_path, monkeypatch):
    monkeypatch.setenv("REVIEW_EMOTION_DATA_DIR", str(tmp_path / "data"))
    monkeypatch.setenv("REVIEW_EMOTION_MANIFEST", str(tmp_path / "manifest.json"))


def positives(slots):
    return {e: sum(s["intended"][e] for s in slots) for e in EMOTIONS}


def n_labels(slot):
    return sum(slot["intended"].values())


def by(slots, key):
    groups = {}
    for s in slots:
        groups.setdefault(key(s), []).append(s)
    return groups


@pytest.fixture(scope="module")
def test_slots():
    return quota.build_slots("test", seed=134)


def test_test_split_has_100_slots_per_language_across_both_sources(test_slots):
    assert len(test_slots) == 300
    assert Counter(s["language"] for s in test_slots) == {"msa": 100, "syr": 100, "en": 100}
    for language, group in by(test_slots, lambda s: s["language"]).items():
        assert Counter(s["source"] for s in group) == {"product_review": 50, "store_rating": 50}, language


def test_generators_split_half_and_half_within_each_language_and_source(test_slots):
    for cell, group in by(test_slots, lambda s: (s["language"], s["source"])).items():
        assert Counter(s["generator"] for s in group) == {GENERATORS[0]: 25, GENERATORS[1]: 25}, cell


def test_each_emotion_has_at_least_45_positives_and_12_per_language(test_slots):
    assert min(positives(test_slots).values()) >= 45
    for language, group in by(test_slots, lambda s: s["language"]).items():
        assert min(positives(group).values()) >= 12, language


def test_neutral_and_multi_label_shares(test_slots):
    for group in [test_slots, *by(test_slots, lambda s: s["language"]).values()]:
        neutral = sum(n_labels(s) == 0 for s in group) / len(group)
        multi = sum(n_labels(s) >= 2 for s in group) / len(group)
        assert 0.15 <= neutral <= 0.20
        assert 0.25 <= multi <= 0.30


def test_edge_cases(test_slots):
    counts = Counter((s["language"], e) for s in test_slots for e in s["edge_cases"])
    for language in ("msa", "syr", "en"):
        for edge in ("sarcasm", "code_mixing", "star_text_conflict"):
            assert counts[(language, edge)] >= 6, (language, edge)
    assert counts[("syr", "syrian_negation")] >= 10
    assert counts[("msa", "syrian_negation")] == counts[("en", "syrian_negation")] == 0
    assert sum(bool(s["edge_cases"]) for s in test_slots) >= 30  # #94 §6 reruns 30 edge reviews
    for s in test_slots:
        if "sarcasm" in s["edge_cases"] or "star_text_conflict" in s["edge_cases"]:
            assert n_labels(s) > 0, s["id"]


# Independent of the quota module: what stars fit a set of intended emotions.
def stars_fit(labels: set[str]) -> set[int]:
    if not labels:
        return {3, 4}
    if "joy" in labels and not labels & NEGATIVE:
        return {4, 5}
    if labels == {"surprise"}:
        return {3, 4}
    if labels <= NEGATIVE | {"surprise"} and "joy" not in labels:
        return {2, 3} if labels == {"fear"} else {1, 2}
    return {2, 3, 4}  # mixed joy and a negative emotion


def test_stars_fit_the_intents_except_under_star_text_conflict(test_slots):
    conflicts = 0
    for s in test_slots:
        labels = {e for e in EMOTIONS if s["intended"][e]}
        if "star_text_conflict" in s["edge_cases"]:
            conflicts += 1
            if "joy" in labels:
                assert not labels & NEGATIVE and s["stars"] <= 2, s["id"]
            else:
                assert labels <= NEGATIVE | {"surprise"} and s["stars"] >= 4, s["id"]
        else:
            assert s["stars"] in stars_fit(labels), (s["id"], labels, s["stars"])
    assert conflicts > 0


def test_slot_schema_and_product_context(test_slots):
    keys = {"id", "split", "language", "source", "stars", "intended", "edge_cases", "generator", "product_context"}
    ids = set()
    for s in test_slots:
        assert set(s) == keys
        assert s["split"] == "test"
        assert re.fullmatch(rf"test-{s['language']}-\d{{3}}", s["id"])
        assert list(s["intended"]) == list(EMOTIONS)
        assert set(s["intended"].values()) <= {0, 1}
        assert s["product_context"] in quota.PRODUCT_CONTEXTS
        ids.add(s["id"])
    assert len(ids) == 300


def test_ids_do_not_reveal_composition(test_slots):
    first_ten = [s for s in sorted(test_slots, key=lambda s: s["id"]) if s["language"] == "syr"][:10]
    assert len({s["generator"] for s in first_ten}) == 2
    assert len({s["source"] for s in first_ten}) == 2


def test_same_seed_same_sheet_and_quotas_hold_for_other_seeds():
    assert quota.build_slots("test", seed=7) == quota.build_slots("test", seed=7)
    other = quota.build_slots("test", seed=8)
    assert other != quota.build_slots("test", seed=7)
    assert min(positives(other).values()) >= 45


def test_one_generator_can_take_the_whole_syrian_stratum():
    slots = quota.build_slots("test", seed=134, syrian_generator="gemini-4-neon")
    assert {s["generator"] for s in slots if s["language"] == "syr"} == {"gemini-4-neon"}
    msa = [s for s in slots if s["language"] == "msa"]
    assert Counter(s["generator"] for s in msa) == {GENERATORS[0]: 50, GENERATORS[1]: 50}


def test_dev_split_has_about_50_slots_with_similar_shares():
    slots = quota.build_slots("dev", seed=134)
    assert len(slots) == 48
    for cell, group in by(slots, lambda s: (s["language"], s["source"])).items():
        assert Counter(s["generator"] for s in group) == {GENERATORS[0]: 4, GENERATORS[1]: 4}, cell
    neutral = sum(n_labels(s) == 0 for s in slots) / len(slots)
    multi = sum(n_labels(s) >= 2 for s in slots) / len(slots)
    assert 0.15 <= neutral <= 0.20 and 0.25 <= multi <= 0.30
    assert min(positives(slots).values()) >= 7
    edges = Counter(e for s in slots for e in s["edge_cases"])
    assert set(edges) == {"sarcasm", "code_mixing", "star_text_conflict", "syrian_negation"}


def test_pilot_split_gives_each_generator_the_same_ten_syrian_slots():
    slots = quota.build_slots("pilot", seed=134)
    assert len(slots) == 20 and {s["language"] for s in slots} == {"syr"}
    per_generator = by(slots, lambda s: s["generator"])
    assert sorted(len(g) for g in per_generator.values()) == [10, 10]

    def shape(group):
        return sorted((s["source"], tuple(s["intended"].values()), tuple(s["edge_cases"]), s["stars"]) for s in group)

    assert shape(per_generator[GENERATORS[0]]) == shape(per_generator[GENERATORS[1]])


def test_cli_writes_slots_and_a_per_generator_view_and_prints_aggregates_only(tmp_path, capsys):
    quota.main(["--split", "dev", "--seed", "134"])
    folder = tmp_path / "data" / "benchmark" / "dev"
    lines = (folder / "slots.jsonl").read_text(encoding="utf-8").splitlines()
    slots = [json.loads(line) for line in lines]
    assert slots == quota.build_slots("dev", seed=134)
    for generator in GENERATORS:
        own = [json.loads(line) for line in (folder / f"slots.{generator}.jsonl").read_text().splitlines()]
        assert own == [s for s in slots if s["generator"] == generator]
    out = capsys.readouterr().out
    assert "dev-" not in out  # tables only, no slot ids
    assert "48" in out


def test_cli_refuses_to_overwrite_a_different_sheet(tmp_path, capsys):
    quota.main(["--split", "dev", "--seed", "134"])
    quota.main(["--split", "dev", "--seed", "134"])  # identical: no-op
    with pytest.raises(SystemExit) as exc:
        quota.main(["--split", "dev", "--seed", "135"])
    assert exc.value.code != 0


def test_cli_dry_run_writes_nothing(tmp_path):
    quota.main(["--split", "test", "--dry-run"])
    assert not (tmp_path / "data").exists()


def test_cli_refuses_to_write_test_slots_before_the_dev_freeze(tmp_path):
    with pytest.raises(SystemExit) as exc:
        quota.main(["--split", "test"])
    assert exc.value.code != 0
    assert not (tmp_path / "data" / "benchmark" / "test").exists()


def test_replace_rewrites_a_sheet_only_while_nothing_depends_on_it(tmp_path):
    folder = tmp_path / "data" / "benchmark" / "dev"
    quota.main(["--split", "dev"])
    # The pilot handed the Syrian stratum to one writer: the dev sheet must be rewritten.
    quota.main(["--split", "dev", "--syrian-generator", "gemini-4-neon", "--replace"])
    slots = [json.loads(line) for line in (folder / "slots.jsonl").read_text().splitlines()]
    assert {s["generator"] for s in slots if s["language"] == "syr"} == {"gemini-4-neon"}
    (folder / "drafts.gemini-4-neon.jsonl").write_text("")
    with pytest.raises(SystemExit) as exc:
        quota.main(["--split", "dev", "--replace"])
    assert exc.value.code == 2

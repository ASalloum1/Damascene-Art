"""The frozen-test comparison: gate readings, paired bootstrap intervals and #94's conditions, on synthetic data."""

import json

import pytest

from review_emotion import EMOTIONS, compare
from review_emotion.benchmark import files

SENTINEL = "zqxsentinel"
CUTS = {
    "models/jev-ekman6.thresholds.json": 0.2,
    "models/transformer-ekman6.seed134.thresholds.json": 0.3,
}


@pytest.fixture(autouse=True)
def experiment(tmp_path, monkeypatch):
    monkeypatch.setenv("REVIEW_EMOTION_DATA_DIR", str(tmp_path))
    monkeypatch.setenv("REVIEW_EMOTION_MANIFEST", str(tmp_path / "manifest.json"))
    gold = []
    for i in range(36):
        emotion = EMOTIONS[i % 6]
        gold.append({
            "id": f"test-{i:03d}", "split": "test", "language": ("msa", "syr", "en")[i // 12], "source": "product_review",
            "stars": 3, "text": f"{SENTINEL} {i}", "labels": {e: int(e == emotion) for e in EMOTIONS},
            "edge_cases": ["sarcasm"] if i % 9 == 0 else [], "generator": "fixture",
        })
    path = files.split_dir("test") / "gold.jsonl"
    files.write_jsonl(path, gold)
    files.save_manifest({"splits": {"test": {"gold_sha256": files.sha256_file(path)}}})
    (tmp_path / "models").mkdir()
    for name, cut in CUTS.items():
        (tmp_path / name).write_text(json.dumps(dict.fromkeys(EMOTIONS, cut)))

    def predictions(model, hit):
        files.write_jsonl(tmp_path / f"predictions/{model}-ekman6.test.jsonl", (
            {"id": row["id"], "probs": {e: hit(i) if row["labels"][e] else 0.0 for e in EMOTIONS}}
            for i, row in enumerate(gold)
        ))

    predictions("jev", lambda i: 0.25)  # right only at Jev's own dev cut
    predictions("transformer", lambda i: 0.35 if i % 12 < 6 else 0.0)  # half right, only at its tuned cut
    predictions("bigru", lambda i: 0.4)  # nothing reaches its gate cut, 0.5
    predictions("tfidf", lambda i: 0.6)
    (tmp_path / "jev").mkdir()
    (tmp_path / "jev/test.json").write_text(json.dumps({"latency_ms": {"p50": 500, "p95": 1600}, "usd_per_1000": 0.05}))


def test_compare_uses_each_declared_reading_and_checks_every_gate_condition(tmp_path, capsys):
    assert compare.main([]) == 0
    out = capsys.readouterr().out
    assert SENTINEL not in out and "test-0" not in out
    report = json.loads((tmp_path / "reports/compare.test.json").read_text())
    macro = {name: model["overall"]["macro_f1"] for name, model in report["models"].items()}
    assert macro == pytest.approx({"tfidf": 1, "bigru": 0, "transformer": 2 / 3, "jev": 1})
    gate = report["gate"]
    assert gate["best_from_scratch"] == "transformer"  # TF-IDF is the reference, not a from-scratch candidate
    assert gate["jev_minus_local"]["all"]["value"] == pytest.approx(1 / 3)
    assert gate["conditions"] == {
        "lead_all_at_least_0.10": True, "lead_syrian_at_least_0.10": True, "jev_macro_f1_at_least_0.70": True,
        "jev_p95_at_most_1500_ms": False, "lead_all_under_0.05": False, "local_ahead_on_syrian": False,
        "both_under_0.60_on_syrian": False,
    }


def test_intervals_are_paired_reproducible_and_contain_the_estimate(tmp_path):
    compare.main([])
    first = (tmp_path / "reports/compare.test.json").read_text()
    compare.main([])
    assert (tmp_path / "reports/compare.test.json").read_text() == first
    report = json.loads(first)
    assert report["models"]["jev"]["ci95"]["all"] == [1, 1]
    low, high = report["models"]["transformer"]["ci95"]["all"]
    assert low < 2 / 3 < high < 1
    low, high = report["gate"]["jev_minus_local"]["all"]["ci95"]
    assert 0 < low < 1 / 3 < high
    assert set(report["models"]["jev"]["ci95"]) == {"all", "msa", "syr", "en", "sarcasm", *(f"f1:{e}" for e in EMOTIONS)}


def test_compare_refuses_a_changed_gold_file(capsys):
    path = files.split_dir("test") / "gold.jsonl"
    path.write_bytes(path.read_bytes() + b"\n")
    assert compare.main([]) == 2
    assert "sha256" in capsys.readouterr().err

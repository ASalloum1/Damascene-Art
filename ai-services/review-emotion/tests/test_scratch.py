"""The from-scratch experiment driver: per-seed runs into one results file, and the comparison tables.

No torch: hand-built run records with the metric shape of `metrics.evaluate`.
"""

import copy

import pytest

from review_emotion import EMOTIONS
from review_emotion.metrics import evaluate
from review_emotion.scratch import ScratchError, assemble, comparison_tables, machine_load

GOLD = [[1, 0, 0, 0, 0, 0], [0, 1, 0, 0, 0, 0], [0, 0, 0, 0, 0, 0]]
PROBS = [[0.9] + [0.1] * 5, [0.1, 0.8] + [0.1] * 4, [0.1] * 6]
SETS = {"validation": ("all", "goemotions", "semeval-ar", "semeval-en"), "semeval_test": ("all", "ar", "en")}


@pytest.fixture(autouse=True)
def isolated(tmp_path, monkeypatch):
    monkeypatch.setenv("REVIEW_EMOTION_DATA_DIR", str(tmp_path / "data"))


def metric(macro_f1, joy_f1=1.0):
    result = evaluate(GOLD, PROBS, EMOTIONS)
    result["macro_f1"] = macro_f1
    result["per_label"]["joy"]["f1"] = joy_f1
    return result


def run(seed, macro_f1, model="bigru", **changes):
    results = {
        reading: {name: {group: metric(macro_f1 + shift) for group in groups} for name, groups in SETS.items()}
        for reading, shift in (("threshold_0.5", 0.0), ("tuned_on_validation", 0.05))
    }
    record = {
        "model": model,
        "seed": seed,
        "architecture": f"{model} layers",
        "hyperparameters": {"shared": {"batch_size": 32}, model: {"learning_rate": 0.001}},
        "tokenizer_sha256": "a" * 64,
        "split_seed": 134,
        "sources": {"semeval2018_ec": {}},
        "train_rows": {"semeval-ar": 2},
        "validation_rows": {"semeval-ar": 1},
        "test_rows": {"ar": 1},
        "results": results,
        "thresholds_tuned": dict.fromkeys(EMOTIONS, 0.3 + seed / 10_000),
        "cost": {
            "train_seconds": 100.0 + seed - 134,
            "epochs_run": 10,
            "best_epoch": 5,
            "history": [],
            "peak_vram_allocated_mib": 300.0 + seed - 134,
            "peak_vram_reserved_mib": 400.0,
            "peak_rss_mib": 2000.0,
            "parameters": 1234,
        },
        "machine_load": {"start": {"load_average": [1.0, 1.0, 1.0]}, "end": {"load_average": [2.0, 2.0, 2.0]}},
        "environment": {"torch": "2.15.0"},
    }
    for key, value in changes.items():
        record[key] = value
    return record


def three_runs(model="bigru"):
    return {134: run(134, 0.5, model), 135: run(135, 0.6, model), 136: run(136, 0.7, model)}


REPORT_EXTRA = {
    "latency": {"gpu": {"p50_ms": 1.0, "p95_ms": 2.0}, "cpu": {"p50_ms": 3.0, "p95_ms": 4.0}},
    "tokenizer": {"vocab_size": 8000},
    "machine_load": {"start": {}, "end": {}},
}


def test_report_gives_mean_and_sample_sd_over_the_three_seeds():
    report = assemble("bigru", three_runs(), **REPORT_EXTRA)

    summary = report["summary_over_seeds"]["threshold_0.5"]["semeval_test"]["all"]["macro_f1"]
    assert summary["mean"] == pytest.approx(0.6)
    assert summary["sd"] == pytest.approx(0.1)
    assert summary["values"] == pytest.approx([0.5, 0.6, 0.7])
    assert report["summary_over_seeds"]["tuned_on_validation"]["validation"]["semeval-ar"]["macro_f1"]["mean"] == pytest.approx(0.65)


def test_report_keeps_the_seed_134_checkpoint_as_its_results_in_the_tfidf_shape():
    runs = three_runs()

    report = assemble("bigru", runs, **REPORT_EXTRA)

    assert report["checkpoint_seed"] == 134
    assert report["results"] == runs[134]["results"]
    assert report["thresholds_tuned"] == runs[134]["thresholds_tuned"]
    assert report["readings"] == {"primary": "threshold_0.5", "secondary": "tuned_on_validation"}


def test_report_names_the_transformer_primary_reading_as_tuned_thresholds():
    report = assemble("transformer", three_runs("transformer"), **REPORT_EXTRA)

    assert report["readings"] == {"primary": "tuned_on_validation", "secondary": "threshold_0.5"}
    assert "seed 134" in report["gate_reading"] and "tuned_on_validation" in report["gate_reading"]


def test_report_adds_up_training_cost_over_seeds():
    report = assemble("bigru", three_runs(), **REPORT_EXTRA)

    assert report["cost"]["total_training_seconds"] == pytest.approx(100.0 + 101.0 + 102.0)
    assert report["cost"]["total_epochs"] == 30
    assert report["cost"]["peak_vram_allocated_mib_max"] == pytest.approx(302.0)
    assert report["cost"]["parameters"] == 1234
    assert report["cost"]["latency_single_review"] == REPORT_EXTRA["latency"]
    assert set(report["machine_load"]) == {"seed_134", "seed_135", "seed_136", "latency"}


@pytest.mark.parametrize(
    ("runs", "message"),
    [
        ({134: run(134, 0.5), 135: run(135, 0.6)}, "seed 136"),
        ({**three_runs(), 136: run(136, 0.7, hyperparameters={"shared": {"batch_size": 64}})}, "hyperparameters"),
        ({**three_runs(), 135: run(135, 0.6, tokenizer_sha256="b" * 64)}, "tokenizer"),
        ({**three_runs(), 134: run(134, 0.5, architecture="other layers")}, "architecture"),
        ({**three_runs(), 135: run(135, 0.6, model="transformer")}, "model"),
    ],
)
def test_report_refuses_runs_that_differ_or_are_missing(runs, message):
    with pytest.raises(ScratchError, match=message):
        assemble("bigru", runs, **REPORT_EXTRA)


def tfidf_result():
    result = {reading: {name: {group: metric(0.4) for group in groups} for name, groups in SETS.items()}
              for reading in ("threshold_0.5", "tuned_on_validation")}
    return {"reading": "ekman6", "results": result, "thresholds_tuned": dict.fromkeys(EMOTIONS, 0.3),
            "train_rows": {"semeval-ar": 2},
            "cost": {"fit_seconds": 11.0, "predict_seconds": 0.7, "peak_rss_mib": 446.1, "features": 10}}


def test_comparison_table_puts_the_three_models_side_by_side_with_seed_134_and_mean_sd():
    bigru = assemble("bigru", three_runs(), **REPORT_EXTRA)
    transformer = assemble("transformer", three_runs("transformer"), **REPORT_EXTRA)

    markdown = comparison_tables(tfidf_result(), bigru, transformer)

    assert "| TF-IDF | threshold 0.5 (primary) | 0.400 |" in markdown
    assert "| BiGRU | threshold 0.5 (primary) | 0.500 (0.600 ± 0.100) |" in markdown
    assert "| BiGRU | tuned on Validation (secondary) | 0.550 (0.650 ± 0.100) |" in markdown
    assert "| Transformer | tuned on Validation (primary) | 0.550 (0.650 ± 0.100) |" in markdown
    for emotion in EMOTIONS:
        assert f"| {emotion} |" in markdown


def test_comparison_table_works_before_the_neural_results_exist():
    markdown = comparison_tables(tfidf_result(), None, None)

    assert "| TF-IDF | threshold 0.5 (primary) |" in markdown
    assert "BiGRU" not in markdown


def test_machine_load_without_nvidia_smi_still_reports_the_load_average(monkeypatch):
    monkeypatch.setenv("PATH", "")

    snapshot = machine_load()

    assert len(snapshot["load_average"]) == 3
    assert snapshot["gpu"] is None
    assert snapshot["gpu_processes"] is None


def test_runs_are_not_changed_by_assembling_them():
    runs = three_runs()
    before = copy.deepcopy(runs)

    assemble("bigru", runs, **REPORT_EXTRA)

    assert runs == before


def test_saved_thresholds_file_is_the_one_benchmark_scoring_reads():
    from review_emotion.scoring import load_thresholds
    from review_emotion.scratch import thresholds_file, write_thresholds

    thresholds = {**dict.fromkeys(EMOTIONS, 0.3), "fear": 0.95}

    write_thresholds("transformer", thresholds)

    assert load_thresholds(thresholds_file("transformer")) == thresholds

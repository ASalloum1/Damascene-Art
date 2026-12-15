"""Part A command-line contracts, using only synthetic text and temporary outputs."""

import json
import random
import string

import pytest

from review_emotion import EMOTIONS, scratch, splits
from review_emotion.tokenizer import Tokenizer


@pytest.fixture(autouse=True)
def data(tmp_path, monkeypatch):
    root = tmp_path / "data"
    monkeypatch.setenv("REVIEW_EMOTION_DATA_DIR", str(root))
    monkeypatch.setattr(scratch, "RESULTS_DIR", tmp_path / "results")
    return root


def test_tokenizer_refuses_missing_corpora(data, capsys):
    assert scratch.main(["tokenizer"]) == 2
    assert "corpora download" in capsys.readouterr().err
    assert not (data / "models").exists()


@pytest.fixture
def corpus(data, monkeypatch):
    # Enough distinct subwords for the production 8,000-piece vocabulary in 12 Train rows.
    rng = random.Random(134)
    rows = {}
    for language in ("ar", "en"):
        for split in ("train", "dev", "test"):
            batch = []
            for emotion in EMOTIONS:
                if split == "train":
                    words = ("".join(rng.choices(string.ascii_lowercase, k=12)) for _ in range(120))
                    text = "مرحبا parcel " + " ".join(words)
                else:
                    text = "held out ω" if split == "dev" else "test ж"
                batch.append({"id": f"{language}-{split}-{emotion}", "text": text,
                              "language": language, "labels": {emotion: 1}})
            rows[language, split] = batch
    monkeypatch.setattr(splits, "load_corpora", lambda: (rows, [], {}))
    monkeypatch.setattr(splits, "SPLITS_DIR", data)
    manifest = {"seed": 134, "sources": {}, "rows": {
        part: {f"semeval-{lang}": [row["id"] for row in rows[lang, split]] for lang in ("ar", "en")}
        for part, split in (("train", "train"), ("validation", "dev"))
    }}
    data.mkdir()
    (data / "manifest.json").write_text(json.dumps(manifest))


def test_tokenizer_writes_model_and_vocabulary_from_train_only(data, corpus, capsys):
    assert scratch.main(["tokenizer"]) == 0

    model = data / "models/spm-bpe8000-ekman6.model"
    tokenizer = Tokenizer.load(model)
    vocab = model.with_suffix(".vocab").read_text(encoding="utf-8")
    assert tokenizer.vocab_size == len(vocab.splitlines()) == 8000
    assert tokenizer.sha256 in capsys.readouterr().out
    assert "م" in vocab and "ω" not in vocab and "ж" not in vocab


def test_tokenizer_refuses_split_ids_missing_from_corpora(data, corpus, capsys):
    path = data / "manifest.json"
    manifest = json.loads(path.read_text())
    manifest["rows"]["train"]["semeval-ar"].append("missing")
    path.write_text(json.dumps(manifest))

    assert scratch.main(["tokenizer"]) == 2
    assert "not in the verified corpora" in capsys.readouterr().err
    assert not (data / "models").exists()


@pytest.mark.parametrize("argv", [
    ["tokenizer", "--seed", "134"],
    ["train", "bigru"],
    ["train", "bigru", "--seed", "137"],
    ["train", "unknown", "--seed", "134"],
    ["report", "unknown"],
])
def test_scratch_rejects_invalid_arguments(argv, capsys):
    with pytest.raises(SystemExit) as exc:
        scratch.main(argv)
    assert exc.value.code == 2
    assert "usage:" in capsys.readouterr().err


def test_train_protects_existing_run_and_requires_cuda_for_replacement(data, monkeypatch, capsys):
    torch = pytest.importorskip("torch")
    monkeypatch.setattr(torch.cuda, "is_available", lambda: False)
    run = data / "runs/transformer/seed-135.json"
    run.parent.mkdir(parents=True)
    run.write_text("original")
    argv = ["train", "transformer", "--seed", "135"]

    assert scratch.main(argv) == 2
    assert "--replace" in capsys.readouterr().err
    assert scratch.main([*argv, "--replace"]) == 2
    assert "no CUDA GPU" in capsys.readouterr().err
    assert run.read_text() == "original"


def test_train_refuses_missing_tokenizer(data, monkeypatch, capsys):
    pytest.importorskip("torch")
    monkeypatch.setattr(scratch, "_gpu_device", lambda command: "cpu")
    assert scratch.main(["train", "bigru", "--seed", "134"]) == 2
    assert "no tokenizer" in capsys.readouterr().err
    assert not (data / "runs").exists()


def test_report_refuses_missing_checkpoint(tmp_path, capsys):
    pytest.importorskip("torch")
    assert scratch.main(["report", "bigru"]) == 2
    assert "no seed-134 checkpoint" in capsys.readouterr().err
    assert not (tmp_path / "results").exists()


@pytest.fixture
def trained_runs(corpus, monkeypatch):
    """Run the GPU-only commands with real CPU training and no hardware telemetry."""
    torch = pytest.importorskip("torch")
    from review_emotion import neural

    monkeypatch.setenv("PATH", "")  # no nvidia-smi
    monkeypatch.setenv("CUBLAS_WORKSPACE_CONFIG", ":4096:8")
    monkeypatch.setattr(torch.cuda, "is_available", lambda: False)
    monkeypatch.setattr(torch.cuda, "reset_peak_memory_stats", lambda: None)
    monkeypatch.setattr(torch.cuda, "max_memory_allocated", lambda: 0)
    monkeypatch.setattr(torch.cuda, "max_memory_reserved", lambda: 0)
    monkeypatch.setattr(neural, "HYPERPARAMETERS", neural.merged({
        "shared": {"max_len": 8, "max_epochs": 1}, "bigru": {"embedding_dim": 8, "hidden_size": 8},
    }))
    monkeypatch.setattr(scratch, "LATENCY_SAMPLE", 2)
    assert scratch.main(["tokenizer"]) == 0

    with monkeypatch.context() as hardware:
        hardware.setattr(scratch, "_gpu_device", lambda command: "cpu")
        for seed in (134, 135, 136):
            assert scratch.main(["train", "bigru", "--seed", str(seed)]) == 0


def test_train_writes_each_run_but_only_seed_134_checkpoint_and_thresholds(data, trained_runs):
    from review_emotion.neural import load_checkpoint

    for seed in (134, 135, 136):
        record = json.loads((data / f"runs/bigru/seed-{seed}.json").read_text())
        assert (record["model"], record["seed"]) == ("bigru", seed)
        assert record["train_rows"] == {"semeval-ar": 6, "semeval-en": 6}
        assert record["test_rows"] == {"ar": 6, "en": 6}

    (checkpoint,) = (data / "models").glob("*.pt")
    (thresholds,) = (data / "models").glob("*.thresholds.json")
    assert checkpoint.name == "bigru-ekman6.seed134.pt"
    assert thresholds.name == "bigru-ekman6.seed134.thresholds.json"
    trained = load_checkpoint(checkpoint)
    assert trained.seed == 134
    assert json.loads(thresholds.read_text()) == trained.thresholds_tuned


def test_report_writes_three_seed_summary_and_checkpoint_results(data, trained_runs, monkeypatch, tmp_path, capsys):
    monkeypatch.setattr(scratch, "_gpu_device", lambda command: "cpu")
    assert scratch.main(["report", "bigru"]) == 0

    target = tmp_path / "results/bigru-ekman6.json"
    assert f"wrote {target}" in capsys.readouterr().out
    report = json.loads(target.read_text())
    runs = [json.loads((data / f"runs/bigru/seed-{seed}.json").read_text()) for seed in (134, 135, 136)]
    assert report["seeds"] == [134, 135, 136]
    assert report["results"] == runs[0]["results"]
    assert report["tokenizer"]["sha256"] == runs[0]["tokenizer_sha256"]
    summary = report["summary_over_seeds"]["threshold_0.5"]["validation"]["all"]
    assert summary["macro_f1"]["values"] == [
        run["results"]["threshold_0.5"]["validation"]["all"]["macro_f1"] for run in runs
    ]
    assert report["cost"]["latency_single_review"]["cpu"]["n"] == 2


def test_report_refuses_without_cuda_instead_of_publishing_gpu_latency(trained_runs, tmp_path, capsys):
    assert scratch.main(["report", "bigru"]) == 2
    assert "no CUDA GPU" in capsys.readouterr().err
    assert not (tmp_path / "results").exists()


@pytest.mark.parametrize(("field", "value"), [("seed", 134), ("tokenizer_sha256", "0" * 64)])
def test_report_refuses_inconsistent_seed_runs_before_latency(data, trained_runs, tmp_path, capsys, field, value):
    path = data / "runs/bigru/seed-135.json"
    run = json.loads(path.read_text())
    run[field] = value
    path.write_text(json.dumps(run))

    assert scratch.main(["report", "bigru"]) == 2
    assert field in capsys.readouterr().err
    assert not (tmp_path / "results").exists()

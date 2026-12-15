"""The two from-scratch experiments of #121 (decision #94 §4): BiGRU and the compact Transformer.

    python -m review_emotion.scratch tokenizer            # SentencePiece BPE on Train -> <data>/models/
    python -m review_emotion.scratch train bigru --seed 134   # one seed, one process -> <data>/runs/bigru/seed-134.json
    python -m review_emotion.scratch report bigru         # 3 seeds + latency -> results/bigru-ekman6.json
    python -m review_emotion.scratch tables               # Markdown comparison with TF-IDF

Each seed trains in its own process, so peak RAM and VRAM are per seed and an out-of-memory seed is
rerun alone with the same settings. Seed 134 is the pre-declared checkpoint for every later
benchmark score; its weights and tuned thresholds go to `<data>/models/`. Results files hold
aggregate metrics only. This module imports torch only inside the commands that train or predict.
"""

import argparse
import datetime
import json
import os
import shutil
import statistics
import subprocess
import sys
from collections.abc import Callable
from pathlib import Path

from review_emotion import EMOTIONS, splits
from review_emotion.corpora import CorpusError, data_dir

MODELS = ("bigru", "transformer")
SEEDS = (134, 135, 136)
CHECKPOINT_SEED = 134  # pre-declared before any reported run; never the best seed
PRIMARY_READING = {"bigru": "threshold_0.5", "transformer": "tuned_on_validation"}
OTHER_READING = {"threshold_0.5": "tuned_on_validation", "tuned_on_validation": "threshold_0.5"}
RESULTS_DIR = Path(__file__).resolve().parents[1] / "results"
TITLES = {"tfidf": "TF-IDF", "bigru": "BiGRU", "transformer": "Transformer"}
READING_TITLES = {"threshold_0.5": "threshold 0.5", "tuned_on_validation": "tuned on Validation"}


class ScratchError(RuntimeError):
    """The runs cannot be combined or a required file is missing."""


def run_file(model: str, seed: int) -> Path:
    return data_dir() / "runs" / model / f"seed-{seed}.json"


def checkpoint_file(model: str) -> Path:
    return data_dir() / "models" / f"{model}-ekman6.seed{CHECKPOINT_SEED}.pt"


def thresholds_file(model: str) -> Path:
    return data_dir() / "models" / f"{model}-ekman6.seed{CHECKPOINT_SEED}.thresholds.json"


def write_thresholds(model: str, thresholds: dict[str, float]) -> None:
    """The seed-134 tuned thresholds, as the flat object `scoring score --thresholds` reads."""
    path = thresholds_file(model)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps({e: thresholds[e] for e in EMOTIONS}, indent=1) + "\n", encoding="utf-8")


def tokenizer_file() -> Path:
    from review_emotion.tokenizer import MODEL_FILE

    return data_dir() / MODEL_FILE


# --- Machine load: other sessions share this laptop -------------------------------------------------

def _nvidia_smi(smi: str, query: str) -> list[list[str]]:
    done = subprocess.run(
        [smi, f"--query-{query}", "--format=csv,noheader,nounits"], capture_output=True, text=True, timeout=30
    )
    return [[cell.strip() for cell in line.split(",")] for line in done.stdout.splitlines() if line.strip()]


def machine_load() -> dict:
    """Load average and GPU use now, with every GPU process's executable name and memory (no paths)."""
    snapshot = {
        "at": datetime.datetime.now(datetime.UTC).isoformat(timespec="seconds"),
        "load_average": [round(value, 2) for value in os.getloadavg()],
        "logical_cpus": os.cpu_count(),
        "gpu": None,
        "gpu_processes": None,
    }
    smi = shutil.which("nvidia-smi")
    if not smi:
        return snapshot
    try:
        gpu = _nvidia_smi(smi, "gpu=memory.used,memory.total,utilization.gpu")
        apps = _nvidia_smi(smi, "compute-apps=pid,process_name,used_memory")
    except (OSError, subprocess.SubprocessError):
        return snapshot
    if gpu:
        used, total, utilisation = gpu[0][:3]
        snapshot["gpu"] = {"memory_used_mib": _number(used), "memory_total_mib": _number(total),
                           "utilization_percent": _number(utilisation)}
    snapshot["gpu_processes"] = [
        {"name": Path(name).name, "used_mib": _number(memory), "this_run": pid == str(os.getpid())}
        for pid, name, memory in (row[:3] for row in apps if len(row) >= 3)
    ]
    return snapshot


def _number(text: str) -> float | None:
    try:
        return float(text)
    except ValueError:
        return None


# --- Combining the three seeds -----------------------------------------------------------------------

SUMMARY_METRICS: dict[str, Callable[[dict], float | None]] = {
    "macro_f1": lambda r: r["macro_f1"],
    "micro_f1": lambda r: r["micro_f1"],
    "subset_accuracy": lambda r: r["subset_accuracy"],
    "hamming_loss": lambda r: r["hamming_loss"],
    "neutral_accuracy": lambda r: r["neutral"]["accuracy_on_gold_neutral"],
    "neutral_precision": lambda r: r["neutral"]["precision"],
    "brier": lambda r: r["brier"]["mean"],
    "ece": lambda r: r["ece"]["mean"],
}
SD_DEFINITION = "sample standard deviation (n - 1) over seeds 134, 135 and 136"


def _stats(values: list[float | None]) -> dict:
    if any(value is None for value in values):
        return {"mean": None, "sd": None, "values": values}
    return {"mean": statistics.fmean(values), "sd": statistics.stdev(values), "values": values}


def summarize(ordered: list[dict]) -> dict:
    """Mean, sd and per-seed values of the main metrics, for every reading, set and group."""
    out: dict = {}
    for reading, sets in ordered[0]["results"].items():
        for set_name, groups in sets.items():
            for group in groups:
                results = [run["results"][reading][set_name][group] for run in ordered]
                entry = {name: _stats([get(r) for r in results]) for name, get in SUMMARY_METRICS.items()}
                entry["per_label_f1"] = {e: _stats([r["per_label"][e]["f1"] for r in results]) for e in EMOTIONS}
                out.setdefault(reading, {}).setdefault(set_name, {})[group] = entry
    return out


def _validate_runs(model: str, runs: dict[int, dict]) -> None:
    for seed in SEEDS:
        if seed not in runs:
            raise ScratchError(f"assemble: no run for seed {seed}; train it first")
        if runs[seed].get("seed") != seed:
            raise ScratchError(f"assemble: the run for seed {seed} does not record that seed")
    ordered = [runs[seed] for seed in SEEDS]
    for key in ("model", "architecture", "hyperparameters", "tokenizer_sha256", "split_seed"):
        if len({json.dumps(run[key], sort_keys=True) for run in ordered}) > 1:
            raise ScratchError(f"assemble: the seeds' runs differ in {key}; every seed must use the same settings")
    if ordered[0]["model"] != model:
        raise ScratchError(f"assemble: the runs are for model {ordered[0]['model']}, not {model}")


def assemble(model: str, runs: dict[int, dict], *, latency: dict, tokenizer: dict, machine_load: dict) -> dict:
    """The results file of one model: seed 134's full metrics, mean ± sd over the seeds, cost, environment."""
    _validate_runs(model, runs)
    ordered = [runs[seed] for seed in SEEDS]
    main = runs[CHECKPOINT_SEED]
    primary = PRIMARY_READING[model]
    costs = {str(seed): runs[seed]["cost"] for seed in SEEDS}
    return {
        "model": model,
        "reading": "ekman6",
        "labels": list(EMOTIONS),
        "seeds": list(SEEDS),
        "checkpoint_seed": CHECKPOINT_SEED,
        "readings": {"primary": primary, "secondary": OTHER_READING[primary]},
        "gate_reading": f"seed {CHECKPOINT_SEED} checkpoint at the primary reading ({primary})",
        "thresholds_tuned": main["thresholds_tuned"],
        "thresholds_tuned_per_seed": {str(seed): runs[seed]["thresholds_tuned"] for seed in SEEDS},
        "train_rows": main["train_rows"],
        "validation_rows": main["validation_rows"],
        "test_rows": main["test_rows"],
        "tokenizer": tokenizer,
        "architecture": main["architecture"],
        "hyperparameters": main["hyperparameters"],
        "sources": main["sources"],
        "split_seed": main["split_seed"],
        "cost": {
            "per_seed": costs,
            "total_training_seconds": round(sum(c["train_seconds"] for c in costs.values()), 2),
            "total_epochs": sum(c["epochs_run"] for c in costs.values()),
            "peak_vram_allocated_mib_max": max(c["peak_vram_allocated_mib"] for c in costs.values()),
            "peak_vram_reserved_mib_max": max(c["peak_vram_reserved_mib"] for c in costs.values()),
            "peak_rss_mib_max": max(c["peak_rss_mib"] for c in costs.values()),
            "parameters": main["cost"]["parameters"],
            "latency_single_review": latency,
        },
        "machine_load": {**{f"seed_{seed}": runs[seed]["machine_load"] for seed in SEEDS}, "latency": machine_load},
        "environment": main["environment"],
        "summary_sd": SD_DEFINITION,
        "summary_over_seeds": summarize(ordered),
        "results": main["results"],
    }


# --- Comparison tables (TF-IDF, BiGRU, Transformer) --------------------------------------------------

def _f(value) -> str:
    return "n/a" if value is None else f"{value:.3f}"


def _readings(name: str) -> list[str]:
    primary = "threshold_0.5" if name == "tfidf" else PRIMARY_READING[name]
    return [primary, OTHER_READING[primary]]


def _label(name: str, reading: str) -> str:
    role = "primary" if reading == _readings(name)[0] else "secondary"
    return f"{READING_TITLES[reading]} ({role})"


def _cell(result: dict, name: str, reading: str, set_name: str, group: str, metric: str, emotion: str | None = None) -> str:
    one = result["results"][reading][set_name][group]
    if emotion:
        value = one["per_label"][emotion]["f1"]
    else:
        value = SUMMARY_METRICS[metric](one)
    if name == "tfidf":
        return _f(value)
    summary = result["summary_over_seeds"][reading][set_name][group]
    stats = summary["per_label_f1"][emotion] if emotion else summary[metric]
    if stats["mean"] is None:
        return f"{_f(value)} (n/a)"
    return f"{_f(value)} ({stats['mean']:.3f} ± {stats['sd']:.3f})"


MACRO_COLUMNS = [
    ("validation", "all", "Validation, all"),
    ("validation", "goemotions", "Validation, GoEmotions"),
    ("validation", "semeval-ar", "Validation, SemEval ar"),
    ("validation", "semeval-en", "Validation, SemEval en"),
    ("semeval_test", "all", "SemEval test, both"),
    ("semeval_test", "ar", "SemEval test, ar"),
    ("semeval_test", "en", "SemEval test, en"),
]
SUPPORT_COLUMNS = [
    ("micro_f1", "Micro-F1"), ("subset_accuracy", "Subset acc."), ("hamming_loss", "Hamming loss"),
    ("neutral_accuracy", "Neutral acc."), ("neutral_precision", "Neutral precision"), ("brier", "Brier"), ("ece", "ECE"),
]


def comparison_tables(tfidf: dict | None, bigru: dict | None, transformer: dict | None) -> str:
    """Markdown for docs/academic/review-emotion/from-scratch-models.md, from the committed results files.

    TF-IDF cells are its single deterministic run. BiGRU and Transformer cells are the seed-134
    checkpoint followed by mean ± sd over seeds 134, 135 and 136.
    """
    models = [(name, result) for name, result in (("tfidf", tfidf), ("bigru", bigru), ("transformer", transformer)) if result]
    rows = [(name, result, reading) for name, result in models for reading in _readings(name)]
    out = [
        "#### Macro-F1, Validation and SemEval-2018 test", "",
        "| Model | Reading | " + " | ".join(title for _, _, title in MACRO_COLUMNS) + " |",
        "| --- | --- |" + " ---: |" * len(MACRO_COLUMNS),
    ]
    for name, result, reading in rows:
        cells = [_cell(result, name, reading, s, g, "macro_f1") for s, g, _ in MACRO_COLUMNS]
        out.append(f"| {TITLES[name]} | {_label(name, reading)} | " + " | ".join(cells) + " |")
    out.append("")
    for set_name, group, title in (("semeval_test", "all", "SemEval-2018 test, both languages"), ("validation", "all", "Validation, all")):
        out += [f"#### F1 per emotion, {title}", "",
                "| Emotion | Support | " + " | ".join(f"{TITLES[n]}, {_label(n, r)}" for n, _, r in rows) + " |",
                "| --- | ---: |" + " ---: |" * len(rows)]
        support_source = models[0][1]["results"]["threshold_0.5"][set_name][group]["per_label"]
        for emotion in EMOTIONS:
            cells = [_cell(result, name, reading, set_name, group, "macro_f1", emotion) for name, result, reading in rows]
            out.append(f"| {emotion} | {support_source[emotion]['support']} | " + " | ".join(cells) + " |")
        out.append("")
    out += ["#### Supporting metrics, SemEval-2018 test, both languages", "",
            "| Model | Reading | " + " | ".join(title for _, title in SUPPORT_COLUMNS) + " |",
            "| --- | --- |" + " ---: |" * len(SUPPORT_COLUMNS)]
    for name, result, reading in rows:
        cells = [_cell(result, name, reading, "semeval_test", "all", metric) for metric, _ in SUPPORT_COLUMNS]
        out.append(f"| {TITLES[name]} | {_label(name, reading)} | " + " | ".join(cells) + " |")
    out += ["", "#### Thresholds tuned on Validation (TF-IDF; seed 134 for the neural models)", "",
            "| Model | " + " | ".join(EMOTIONS) + " |", "| --- |" + " ---: |" * len(EMOTIONS)]
    for name, result in models:
        out.append(f"| {TITLES[name]} | " + " | ".join(f"{result['thresholds_tuned'][e]:.2f}" for e in EMOTIONS) + " |")
    out += ["", *_cost_table(models)]
    return "\n".join(out) + "\n"


def _cost_table(models: list[tuple[str, dict]]) -> list[str]:
    out = ["#### Cost on this laptop", "",
           "| Model | Parameters | Epochs run (best), seeds 134 / 135 / 136 | Training time per seed (s) | "
           "Total training (s) | Peak VRAM allocated / reserved (MiB) | Peak RSS (MiB) | "
           "Latency GPU p50 / p95 (ms) | Latency CPU p50 / p95 (ms) |",
           "| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |"]
    for name, result in models:
        cost = result["cost"]
        if name == "tfidf":
            out.append(f"| TF-IDF | {cost['features']} features | n/a | {cost['fit_seconds']} (fit, CPU) | "
                       f"{cost['fit_seconds']} | no GPU | {cost['peak_rss_mib']} | n/a | n/a |")
            continue
        per_seed = [cost["per_seed"][str(seed)] for seed in SEEDS]
        latency = cost["latency_single_review"]
        out.append(
            f"| {TITLES[name]} | {cost['parameters']:,} | "
            + " / ".join(f"{c['epochs_run']} ({c['best_epoch']})" for c in per_seed) + " | "
            + " / ".join(f"{c['train_seconds']:.0f}" for c in per_seed) + f" | {cost['total_training_seconds']:.0f} | "
            + " / ".join(f"{c['peak_vram_allocated_mib']:.0f}" for c in per_seed)
            + f" ({cost['peak_vram_reserved_mib_max']:.0f} reserved, max) | {cost['peak_rss_mib_max']:.0f} | "
            f"{latency['gpu']['p50_ms']:.2f} / {latency['gpu']['p95_ms']:.2f} | "
            f"{latency['cpu']['p50_ms']:.2f} / {latency['cpu']['p95_ms']:.2f} |"
        )
    loads = [(name, result) for name, result in models if name != "tfidf"]
    if loads:
        out += ["", "#### Machine load when each run started and ended", "",
                "| Model | Run | Load average (1 min), start → end | Other GPU processes, start → end (MiB) |",
                "| --- | --- | ---: | ---: |"]
        for name, result in loads:
            for run, snapshot in result["machine_load"].items():
                out.append(f"| {TITLES[name]} | {run.replace('_', ' ')} | "
                           f"{_load(snapshot['start'])} → {_load(snapshot['end'])} | "
                           f"{_others(snapshot['start'])} → {_others(snapshot['end'])} |")
    return out


def _load(snapshot: dict) -> str:
    return f"{snapshot['load_average'][0]:.2f}" if snapshot.get("load_average") else "n/a"


def _others(snapshot: dict) -> str:
    processes = snapshot.get("gpu_processes")
    if processes is None:
        return "n/a"
    others = [p for p in processes if not p["this_run"]]
    return f"{len(others)} ({sum(p['used_mib'] or 0 for p in others):.0f})"


# --- Commands ----------------------------------------------------------------------------------------

LATENCY_SAMPLE = 500  # Validation texts, drawn once with seed 134; each is read alone
LATENCY_WARMUP = 20


def _gold(rows: list[dict]):
    import numpy as np

    return np.array([[row["ekman"][e] for e in EMOTIONS] for row in rows], dtype=int)


def _count(rows: list[dict], field: str) -> dict[str, int]:
    return {name: sum(1 for row in rows if row[field] == name) for name in sorted({row[field] for row in rows})}


def _data():
    """Pooled Train and Validation, and the SemEval-2018 test, all hash-checked by `splits`."""
    semeval, goemotions_train, rule = splits.load_corpora()
    manifest = splits.load_manifest()
    pool = splits.pool_rows(manifest, semeval, goemotions_train, rule)
    return manifest, pool["train"], pool["validation"], splits.semeval_test(semeval)


def _scored(gold, probs, groups, thresholds) -> dict:
    from review_emotion.metrics import evaluate, evaluate_groups

    return {"all": evaluate(gold, probs, EMOTIONS, thresholds), **evaluate_groups(gold, probs, EMOTIONS, groups, thresholds)}


def _environment() -> dict:
    import sentencepiece
    import torch

    from review_emotion.baseline import _environment as base_environment

    gpu = None
    if torch.cuda.is_available():
        gpu = {"name": torch.cuda.get_device_name(0), "capability": list(torch.cuda.get_device_capability(0)),
               "memory_total_mib": round(torch.cuda.get_device_properties(0).total_memory / 2**20)}
        smi = shutil.which("nvidia-smi")
        if smi:
            rows = _nvidia_smi(smi, "gpu=driver_version")
            gpu["driver"] = rows[0][0] if rows else None
    return {
        **base_environment(),
        "torch": torch.__version__,
        "cuda_runtime": torch.version.cuda,
        "cudnn": torch.backends.cudnn.version(),
        "sentencepiece": sentencepiece.__version__,
        "gpu": gpu,
        "torch_cpu_threads": torch.get_num_threads(),
        "determinism": {
            "use_deterministic_algorithms": torch.are_deterministic_algorithms_enabled(),
            "cudnn_deterministic": torch.backends.cudnn.deterministic,
            "cudnn_benchmark": torch.backends.cudnn.benchmark,
            "CUBLAS_WORKSPACE_CONFIG": os.environ.get("CUBLAS_WORKSPACE_CONFIG"),
        },
    }


def tokenizer_command() -> str:
    from review_emotion.tokenizer import Tokenizer, train_tokenizer

    _, train_rows, _, _ = _data()
    path = tokenizer_file()
    train_tokenizer([row["text"] for row in train_rows], path)
    tokenizer = Tokenizer.load(path)
    return f"wrote {path.name} and {path.with_suffix('.vocab').name} under <data>/models: {tokenizer.vocab_size} pieces, sha256 {tokenizer.sha256}"


def _gpu_device(command: str) -> str:
    import torch

    if not torch.cuda.is_available():
        raise ScratchError(f"{command}: no CUDA GPU; the reported runs require the laptop's GPU")
    return "cuda"


def train_command(model: str, seed: int, replace: bool = False) -> str:
    # cuBLAS reads this when CUDA starts; deterministic mode raises without it.
    os.environ.setdefault("CUBLAS_WORKSPACE_CONFIG", ":4096:8")
    import time

    import torch

    from review_emotion.baseline import _peak_rss_mib
    from review_emotion.neural import FIXED_CHOICES, predict_proba, save_checkpoint, train
    from review_emotion.tokenizer import Tokenizer

    target = run_file(model, seed)
    if target.exists() and not replace:
        raise ScratchError(f"train: {model} seed {seed} already has a run; pass --replace to train it again")
    device = _gpu_device("train")
    if not tokenizer_file().is_file():
        raise ScratchError("train: no tokenizer; run `python -m review_emotion.scratch tokenizer` first")
    tokenizer = Tokenizer.load(tokenizer_file())
    manifest, train_rows, validation, test = _data()
    texts = lambda rows: [row["text"] for row in rows]

    start = machine_load()
    torch.cuda.reset_peak_memory_stats()
    started = time.perf_counter()
    trained = train(model, texts(train_rows), _gold(train_rows), texts(validation), _gold(validation), tokenizer, seed, device)
    train_seconds = time.perf_counter() - started
    peak_allocated, peak_reserved = torch.cuda.max_memory_allocated(), torch.cuda.max_memory_reserved()
    validation_probs = predict_proba(trained, texts(validation), device)
    test_probs = predict_proba(trained, texts(test), device)
    results = {
        reading: {
            "validation": _scored(_gold(validation), validation_probs, [r["corpus"] for r in validation], thresholds),
            "semeval_test": _scored(_gold(test), test_probs, [r["language"] for r in test], thresholds),
        }
        for reading, thresholds in (("threshold_0.5", 0.5), ("tuned_on_validation", trained.thresholds_tuned))
    }
    record = {
        "model": model,
        "seed": seed,
        "architecture": FIXED_CHOICES[model],
        "hyperparameters": trained.hyperparameters,
        "tokenizer_sha256": tokenizer.sha256,
        "split_seed": manifest["seed"],
        "sources": manifest["sources"],
        "train_rows": _count(train_rows, "corpus"),
        "validation_rows": _count(validation, "corpus"),
        "test_rows": _count(test, "language"),
        "results": results,
        "thresholds_tuned": trained.thresholds_tuned,
        "cost": {
            "device": device,
            "train_seconds": round(train_seconds, 2),
            "epochs_run": len(trained.history),
            "best_epoch": trained.best_epoch,
            "history": trained.history,
            "peak_vram_allocated_mib": round(peak_allocated / 2**20, 1),
            "peak_vram_reserved_mib": round(peak_reserved / 2**20, 1),
            "peak_rss_mib": round(_peak_rss_mib(), 1),
            "peak_rss_scope": "whole process: corpus loading, training and scoring of this seed",
            "parameters": trained.parameters,
        },
        "machine_load": {"start": start, "end": machine_load()},
        "environment": _environment(),
    }
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(json.dumps(record, indent=1) + "\n", encoding="utf-8")
    if seed == CHECKPOINT_SEED:
        save_checkpoint(trained, checkpoint_file(model))
        write_thresholds(model, trained.thresholds_tuned)
    test_macro = results[PRIMARY_READING[model]]["semeval_test"]["all"]["macro_f1"]
    return (f"{model} seed {seed}: {len(trained.history)} epochs (best {trained.best_epoch}), {train_seconds:.0f} s, "
            f"peak VRAM {peak_allocated / 2**20:.0f} MiB; SemEval test Macro-F1 at the primary reading {test_macro:.3f}")


def _piece_lengths(tokenizer, rows: list[dict], field: str, max_len: int) -> dict:
    import numpy as np

    groups = {"all": rows, **{name: [r for r in rows if r[field] == name] for name in sorted({r[field] for r in rows})}}
    out = {}
    for name, members in groups.items():
        lengths = np.array([len(ids) for ids in tokenizer.encode([r["text"] for r in members], max_len=10**9)])
        out[name] = {"n": len(members), "mean": round(float(lengths.mean()), 1), "p95": float(np.percentile(lengths, 95)),
                     "max": int(lengths.max()), f"over_{max_len}": int((lengths > max_len).sum())}
    return out


def report_command(model: str) -> str:
    import random

    from review_emotion.neural import latency, load_checkpoint, predict_proba
    from review_emotion.tokenizer import MODEL_FILE, TRAINER_OPTIONS

    runs = {seed: json.loads(run_file(model, seed).read_text(encoding="utf-8")) for seed in SEEDS if run_file(model, seed).is_file()}
    if not checkpoint_file(model).is_file():
        raise ScratchError(f"report: no seed-{CHECKPOINT_SEED} checkpoint for {model}; train that seed first")
    _validate_runs(model, runs)
    trained = load_checkpoint(checkpoint_file(model))
    if trained.tokenizer.sha256 != runs[CHECKPOINT_SEED]["tokenizer_sha256"]:
        raise ScratchError("report: the checkpoint's tokenizer differs from the seed-134 run's")
    device = _gpu_device("report")
    _, train_rows, validation, test = _data()
    max_len = trained.hyperparameters["shared"]["max_len"]
    sample = [row["text"] for row in random.Random(CHECKPOINT_SEED).sample(validation, LATENCY_SAMPLE)]
    start = machine_load()
    measured = {"gpu": latency(trained, sample, device, LATENCY_WARMUP), "cpu": latency(trained, sample, "cpu", LATENCY_WARMUP)}
    end = machine_load()
    gap = abs(predict_proba(trained, sample, device) - predict_proba(trained, sample, "cpu")).max()
    measured["gpu_cpu_max_abs_probability_difference"] = float(gap)
    measured["what"] = ("wall time per single review, end to end: preprocessing, tokenisation, forward pass in float32, "
                        f"sigmoid; {LATENCY_SAMPLE} Validation texts drawn with seed {CHECKPOINT_SEED}, each read alone, "
                        f"after {LATENCY_WARMUP} warm-up reads; seed-{CHECKPOINT_SEED} checkpoint")
    tokenizer = {
        "file": f"<data>/{MODEL_FILE}",
        "sha256": trained.tokenizer.sha256,
        "vocab_size": trained.tokenizer.vocab_size,
        "trainer_options": TRAINER_OPTIONS,
        "trained_on": "Train split only, after the shared preprocessing",
        "max_len": max_len,
        "pieces_per_text": {
            "train": _piece_lengths(trained.tokenizer, train_rows, "corpus", max_len),
            "validation": _piece_lengths(trained.tokenizer, validation, "corpus", max_len),
            "semeval_test": _piece_lengths(trained.tokenizer, test, "language", max_len),
        },
    }
    output = assemble(model, runs, latency=measured, tokenizer=tokenizer, machine_load={"start": start, "end": end})
    RESULTS_DIR.mkdir(exist_ok=True)
    path = RESULTS_DIR / f"{model}-ekman6.json"
    path.write_text(json.dumps(output, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    return f"wrote {path}"


def tables_command() -> str:
    loaded = {}
    for name in ("tfidf", *MODELS):
        path = RESULTS_DIR / f"{name}-ekman6.json"
        loaded[name] = json.loads(path.read_text(encoding="utf-8")) if path.exists() else None
    return comparison_tables(loaded["tfidf"], loaded["bigru"], loaded["transformer"])


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="python -m review_emotion.scratch")
    commands = parser.add_subparsers(dest="command", required=True)
    commands.add_parser("tokenizer", help="train the SentencePiece BPE tokenizer on Train")
    training = commands.add_parser("train", help="train one model with one seed on the GPU")
    training.add_argument("model", choices=MODELS)
    training.add_argument("--seed", type=int, required=True, choices=SEEDS)
    training.add_argument("--replace", action="store_true", help="train a seed that already has a run again")
    commands.add_parser("report", help="combine the three seeds, measure latency, write results/<model>-ekman6.json").add_argument(
        "model", choices=MODELS
    )
    commands.add_parser("tables", help="print the Markdown comparison of TF-IDF, BiGRU and Transformer")
    args = parser.parse_args(argv)
    try:
        if args.command == "tokenizer":
            print(tokenizer_command())
        elif args.command == "train":
            print(train_command(args.model, args.seed, args.replace))
        elif args.command == "report":
            print(report_command(args.model))
        else:
            print(tables_command(), end="")
    except (ScratchError, CorpusError, splits.SplitError) as error:
        print(f"refused: {error}", file=sys.stderr)
        return 2
    return 0


if __name__ == "__main__":
    sys.exit(main())

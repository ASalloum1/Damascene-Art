"""The two models trained from scratch in #134 (decision #94 §4), both with fully random weights.

- Experiment 1, `bigru`: BiGRU + mean and max pooling, `BCEWithLogitsLoss` without class weights;
  primary reading at threshold 0.5.
- Experiment 2, `transformer`: compact Transformer encoder (4 layers, d_model 256, 4 heads), FP16
  mixed precision in training, `pos_weight` from Train; primary reading at per-emotion thresholds
  tuned on Validation.

Every hyperparameter is fixed in `HYPERPARAMETERS` before the reported runs and is the same for
every seed. Validation drives early stopping on Macro-F1 at the model's primary reading; the
weights of the best epoch are restored, and the saved thresholds are tuned on that restored epoch.
Inference always runs in float32, so GPU and CPU predictions agree and tuned thresholds stay valid.
"""

import copy
import math
import random
import time
from collections.abc import Sequence
from dataclasses import dataclass
from pathlib import Path

import numpy as np
import torch
from torch import nn
from torch.nn.utils.rnn import pack_padded_sequence, pad_packed_sequence

from review_emotion import EMOTIONS
from review_emotion.metrics import evaluate, tune_thresholds
from review_emotion.scratch import MODELS, PRIMARY_READING
from review_emotion.tokenizer import PAD_ID, Tokenizer

HYPERPARAMETERS = {
    "shared": {
        "max_len": 128,
        "batch_size": 32,
        "max_epochs": 40,
        "patience": 5,
        "eval_batch_size": 256,
        "grad_clip_norm": 1.0,
    },
    "bigru": {
        "embedding_dim": 256,
        "hidden_size": 256,
        "num_layers": 1,
        "dropout": 0.3,
        "learning_rate": 1e-3,
        "weight_decay": 0.0,
        "warmup_epochs": 0,
        "fp16": False,
    },
    "transformer": {
        "d_model": 256,
        "num_layers": 4,
        "num_heads": 4,
        "ff_dim": 1024,
        "dropout": 0.1,
        "learning_rate": 3e-4,
        "weight_decay": 0.01,
        "warmup_epochs": 1,
        "fp16": True,
    },
}
FIXED_CHOICES = {
    "bigru": "embedding -> dropout -> 1-layer BiGRU (packed) -> [masked mean; masked max] -> dropout -> linear; "
    "Adam; BCEWithLogitsLoss without class weights",
    "transformer": "token + learned position embeddings -> dropout -> pre-LN encoder (GELU) -> final LayerNorm -> "
    "masked mean -> dropout -> linear; AdamW with linear warm-up then constant; BCEWithLogitsLoss with pos_weight "
    "from Train; FP16 autocast + GradScaler in training (GPU)",
}


def merged(overrides: dict | None = None) -> dict:
    """`HYPERPARAMETERS` with each section updated from `overrides` (tests only use overrides)."""
    out = copy.deepcopy(HYPERPARAMETERS)
    for section, values in (overrides or {}).items():
        out[section].update(values)
    return out


def pos_weight(labels) -> np.ndarray:
    """Per label: negatives / positives in the training labels (a label with no positives counts one)."""
    y = np.asarray(labels, dtype=float)
    positives = y.sum(axis=0)
    return (len(y) - positives) / np.maximum(positives, 1)


class BiGRUClassifier(nn.Module):
    def __init__(self, vocab_size: int, hp: dict, num_labels: int):
        super().__init__()
        self.embedding = nn.Embedding(vocab_size, hp["embedding_dim"], padding_idx=PAD_ID)
        self.gru = nn.GRU(
            hp["embedding_dim"], hp["hidden_size"], num_layers=hp["num_layers"], batch_first=True, bidirectional=True
        )
        self.dropout = nn.Dropout(hp["dropout"])
        self.head = nn.Linear(4 * hp["hidden_size"], num_labels)

    def forward(self, ids: torch.Tensor, lengths: torch.Tensor) -> torch.Tensor:
        x = self.dropout(self.embedding(ids))
        packed = pack_padded_sequence(x, lengths.cpu(), batch_first=True, enforce_sorted=False)
        out, _ = self.gru(packed)
        out, _ = pad_packed_sequence(out, batch_first=True, total_length=ids.size(1))
        mask = _mask(ids, lengths).unsqueeze(-1)
        mean = (out * mask).sum(dim=1) / lengths.unsqueeze(-1).to(out.dtype)
        peak = out.masked_fill(~mask, float("-inf")).max(dim=1).values
        return self.head(self.dropout(torch.cat([mean, peak], dim=-1)))


class TransformerClassifier(nn.Module):
    def __init__(self, vocab_size: int, hp: dict, num_labels: int, max_len: int):
        super().__init__()
        self.embedding = nn.Embedding(vocab_size, hp["d_model"], padding_idx=PAD_ID)
        self.position = nn.Embedding(max_len, hp["d_model"])
        layer = nn.TransformerEncoderLayer(
            hp["d_model"], hp["num_heads"], hp["ff_dim"], hp["dropout"],
            activation="gelu", batch_first=True, norm_first=True,
        )
        self.encoder = nn.TransformerEncoder(
            layer, hp["num_layers"], norm=nn.LayerNorm(hp["d_model"]), enable_nested_tensor=False
        )
        self.dropout = nn.Dropout(hp["dropout"])
        self.head = nn.Linear(hp["d_model"], num_labels)

    def forward(self, ids: torch.Tensor, lengths: torch.Tensor) -> torch.Tensor:
        positions = torch.arange(ids.size(1), device=ids.device)
        x = self.dropout(self.embedding(ids) + self.position(positions).unsqueeze(0))
        mask = _mask(ids, lengths)
        h = self.encoder(x, src_key_padding_mask=~mask)
        h = h.masked_fill(~mask.unsqueeze(-1), 0.0)
        mean = h.sum(dim=1) / lengths.unsqueeze(-1).to(h.dtype)
        return self.head(self.dropout(mean))


def _mask(ids: torch.Tensor, lengths: torch.Tensor) -> torch.Tensor:
    return torch.arange(ids.size(1), device=ids.device).unsqueeze(0) < lengths.unsqueeze(-1)


def build_model(name: str, vocab_size: int, hp: dict, num_labels: int = len(EMOTIONS)) -> nn.Module:
    if name == "bigru":
        return BiGRUClassifier(vocab_size, hp["bigru"], num_labels)
    if name == "transformer":
        return TransformerClassifier(vocab_size, hp["transformer"], num_labels, hp["shared"]["max_len"])
    raise ValueError(f"build_model: unknown model {name!r}; choose one of {MODELS}")


@dataclass
class Trained:
    """A trained model with everything needed to predict and to report how it was trained."""

    name: str
    model: nn.Module
    tokenizer: Tokenizer
    hyperparameters: dict
    seed: int
    thresholds_tuned: dict[str, float]
    history: list[dict]
    best_epoch: int

    @property
    def primary_thresholds(self) -> dict[str, float]:
        if PRIMARY_READING[self.name] == "threshold_0.5":
            return dict.fromkeys(EMOTIONS, 0.5)
        return dict(self.thresholds_tuned)

    @property
    def parameters(self) -> int:
        return sum(p.numel() for p in self.model.parameters())


def seed_everything(seed: int) -> None:
    """Fix every random source and ask torch for deterministic kernels (it raises where none exists)."""
    random.seed(seed)
    np.random.seed(seed)
    torch.manual_seed(seed)
    torch.use_deterministic_algorithms(True)
    torch.backends.cudnn.deterministic = True
    torch.backends.cudnn.benchmark = False


def _batch(rows: Sequence[Sequence[int]], device: torch.device) -> tuple[torch.Tensor, torch.Tensor]:
    lengths = torch.tensor([len(row) for row in rows], dtype=torch.long)
    ids = torch.full((len(rows), int(lengths.max())), PAD_ID, dtype=torch.long)
    for i, row in enumerate(rows):
        ids[i, : len(row)] = torch.tensor(row, dtype=torch.long)
    return ids.to(device), lengths.to(device)


def _predict_ids(model: nn.Module, rows: list[list[int]], device: torch.device, batch_size: int) -> np.ndarray:
    model.eval()
    out = []
    with torch.inference_mode():
        for start in range(0, len(rows), batch_size):
            ids, lengths = _batch(rows[start : start + batch_size], device)
            out.append(torch.sigmoid(model(ids, lengths).float()).cpu().numpy())
    return np.concatenate(out).astype(float) if out else np.zeros((0, len(EMOTIONS)))


def predict_proba(trained: Trained, texts: Sequence[str], device: str | torch.device = "cpu") -> np.ndarray:
    """P(emotion = 1) for every text and emotion, shape (items, 6), computed in float32."""
    device = torch.device(device)
    trained.model.to(device)
    rows = trained.tokenizer.encode(list(texts), trained.hyperparameters["shared"]["max_len"])
    return _predict_ids(trained.model, rows, device, trained.hyperparameters["shared"]["eval_batch_size"])


def _validation_score(name: str, gold: np.ndarray, probs: np.ndarray) -> float:
    thresholds = tune_thresholds(gold, probs, EMOTIONS) if PRIMARY_READING[name] == "tuned_on_validation" else 0.5
    return evaluate(gold, probs, EMOTIONS, thresholds)["macro_f1"] or 0.0


def train(
    name: str,
    train_texts: Sequence[str],
    train_labels,
    validation_texts: Sequence[str],
    validation_labels,
    tokenizer: Tokenizer,
    seed: int,
    device: str | torch.device = "cuda",
    hyperparameters: dict | None = None,
) -> Trained:
    """Train one model from random weights; Validation Macro-F1 at the primary reading drives early stopping."""
    hp = merged(hyperparameters)
    shared, own = hp["shared"], hp[name]
    device = torch.device(device)
    seed_everything(seed)
    model = build_model(name, tokenizer.vocab_size, hp).to(device)

    train_rows = tokenizer.encode(list(train_texts), shared["max_len"])
    validation_rows = tokenizer.encode(list(validation_texts), shared["max_len"])
    targets = torch.tensor(np.asarray(train_labels), dtype=torch.float32)
    validation_gold = np.asarray(validation_labels, dtype=int)

    weights = torch.tensor(pos_weight(train_labels), dtype=torch.float32, device=device) if name == "transformer" else None
    criterion = nn.BCEWithLogitsLoss(pos_weight=weights)
    optimizer_class = torch.optim.AdamW if name == "transformer" else torch.optim.Adam
    optimizer = optimizer_class(model.parameters(), lr=own["learning_rate"], weight_decay=own["weight_decay"])
    steps_per_epoch = math.ceil(len(train_rows) / shared["batch_size"])
    warmup_steps = own["warmup_epochs"] * steps_per_epoch
    scheduler = torch.optim.lr_scheduler.LambdaLR(
        optimizer, lambda step: min(1.0, (step + 1) / warmup_steps) if warmup_steps else 1.0
    )
    use_fp16 = bool(own["fp16"]) and device.type == "cuda"
    scaler = torch.amp.GradScaler(device.type, enabled=use_fp16)
    order_generator = torch.Generator().manual_seed(seed)

    history, best_score, best_state, best_epoch, stale = [], -1.0, None, 0, 0
    for epoch in range(1, shared["max_epochs"] + 1):
        started = time.perf_counter()
        model.train()
        total_loss = 0.0
        order = torch.randperm(len(train_rows), generator=order_generator).tolist()
        for start in range(0, len(order), shared["batch_size"]):
            index = order[start : start + shared["batch_size"]]
            ids, lengths = _batch([train_rows[i] for i in index], device)
            optimizer.zero_grad(set_to_none=True)
            with torch.autocast(device_type=device.type, dtype=torch.float16, enabled=use_fp16):
                logits = model(ids, lengths)
            loss = criterion(logits.float(), targets[index].to(device))
            scaler.scale(loss).backward()
            scaler.unscale_(optimizer)
            nn.utils.clip_grad_norm_(model.parameters(), shared["grad_clip_norm"])
            scaler.step(optimizer)
            scaler.update()
            scheduler.step()
            total_loss += loss.item() * len(index)
        probs = _predict_ids(model, validation_rows, device, shared["eval_batch_size"])
        score = _validation_score(name, validation_gold, probs)
        history.append({
            "epoch": epoch,
            "train_loss": round(total_loss / len(train_rows), 6),
            "validation_macro_f1": round(score, 6),
            "seconds": round(time.perf_counter() - started, 3),
        })
        if score > best_score:
            best_score, best_epoch, stale = score, epoch, 0
            best_state = {key: value.detach().cpu().clone() for key, value in model.state_dict().items()}
        else:
            stale += 1
            if stale >= shared["patience"]:
                break

    model.load_state_dict(best_state)
    probs = _predict_ids(model, validation_rows, device, shared["eval_batch_size"])
    thresholds = tune_thresholds(validation_gold, probs, EMOTIONS)
    return Trained(name, model, tokenizer, hp, seed, thresholds, history, best_epoch)


def save_checkpoint(trained: Trained, path: Path) -> None:
    """Weights, settings, tuned thresholds and the tokenizer model in one file (under <data>/models/)."""
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    torch.save({
        "format": 1,
        "name": trained.name,
        "labels": list(EMOTIONS),
        "state_dict": {key: value.detach().cpu() for key, value in trained.model.state_dict().items()},
        "hyperparameters": trained.hyperparameters,
        "seed": trained.seed,
        "thresholds_tuned": trained.thresholds_tuned,
        "primary_reading": PRIMARY_READING[trained.name],
        "history": trained.history,
        "best_epoch": trained.best_epoch,
        "tokenizer_model": trained.tokenizer.model_bytes,
        "tokenizer_sha256": trained.tokenizer.sha256,
    }, path)


def load_checkpoint(path: Path) -> Trained:
    saved = torch.load(Path(path), map_location="cpu", weights_only=True)
    tokenizer = Tokenizer(saved["tokenizer_model"])
    model = build_model(saved["name"], tokenizer.vocab_size, saved["hyperparameters"])
    model.load_state_dict(saved["state_dict"])
    model.eval()
    return Trained(
        saved["name"], model, tokenizer, saved["hyperparameters"], saved["seed"],
        saved["thresholds_tuned"], saved["history"], saved["best_epoch"],
    )


def latency(trained: Trained, texts: Sequence[str], device: str | torch.device, warmup: int = 20) -> dict:
    """Wall time to read one review end to end (preprocess, tokenize, forward, sigmoid), one text per call."""
    device = torch.device(device)
    for text in list(texts)[:warmup]:
        predict_proba(trained, [text], device)
    times = []
    for text in texts:
        started = time.perf_counter()
        predict_proba(trained, [text], device)
        if device.type == "cuda":
            torch.cuda.synchronize(device)
        times.append((time.perf_counter() - started) * 1000)
    return {
        "device": device.type,
        "n": len(times),
        "warmup": min(warmup, len(texts)),
        "p50_ms": round(float(np.percentile(times, 50)), 3),
        "p95_ms": round(float(np.percentile(times, 95)), 3),
        "mean_ms": round(float(np.mean(times)), 3),
        "cpu_threads": torch.get_num_threads(),
    }

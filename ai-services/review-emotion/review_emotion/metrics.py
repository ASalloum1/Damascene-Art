"""Multi-label emotion metrics shared by every model in #134 (TF-IDF, #121's models, Jev).

Inputs are a gold 0/1 matrix and a probability matrix of shape (items, labels) plus the label names;
any number of labels works (6 for Ekman, 11 for the SemEval-2018 reading). Definitions, also in
docs/academic/review-emotion/baseline-tfidf.md:

- A label is predicted when its probability is >= its threshold (default 0.5). An item with no
  predicted label is predicted neutral.
- Per label: precision TP/(TP+FP), recall TP/(TP+FN), F1 2TP/(2TP+FP+FN). A ratio with a zero
  denominator is undefined (None). F1 is undefined only when the label has no gold and no
  predicted positives; macro-F1 averages the labels whose F1 is defined and lists them.
- Micro-F1 pools TP, FP and FN over labels. Subset accuracy: share of items whose whole label set
  is right. Hamming loss: share of wrong (item, label) cells.
- Neutral accuracy: share of gold-neutral items predicted neutral. Neutral precision: share of
  items predicted neutral that are gold-neutral.
- Brier score and ECE treat each label as a binary event with probability P(label = 1), compute
  the score per label, then average over labels. ECE uses 10 equal-width bins on [0, 1] (the last
  bin includes 1.0): sum over non-empty bins of (bin size / n) × |mean probability − positive rate|.
"""

from collections.abc import Iterable, Mapping, Sequence

import numpy as np

ECE_BINS = 10
THRESHOLD_GRID = tuple(float(t) for t in np.round(np.arange(0.05, 0.951, 0.05), 2))


def _ratio(numerator: float, denominator: float) -> float | None:
    return float(numerator / denominator) if denominator else None


def _thresholds(thresholds, labels: Sequence[str]) -> dict[str, float]:
    if isinstance(thresholds, Mapping):
        return {label: float(thresholds[label]) for label in labels}
    if np.isscalar(thresholds):
        return dict.fromkeys(labels, float(thresholds))
    return {label: float(t) for label, t in zip(labels, thresholds, strict=True)}


def _arrays(gold, probs, labels: Sequence[str]) -> tuple[np.ndarray, np.ndarray]:
    y = np.asarray(gold, dtype=int).reshape(-1, len(labels))
    p = np.asarray(probs, dtype=float).reshape(-1, len(labels))
    if y.shape != p.shape:
        raise ValueError(f"_arrays: gold {y.shape} and probabilities {p.shape} differ")
    if ((y != 0) & (y != 1)).any() or (p < 0).any() or (p > 1).any():
        raise ValueError("_arrays: gold must be 0/1 and probabilities in [0, 1]")
    return y, p


def _ece(y: np.ndarray, p: np.ndarray, bins: int) -> float:
    index = np.minimum((p * bins).astype(int), bins - 1)
    total = 0.0
    for b in range(bins):
        mask = index == b
        if mask.any():
            total += mask.sum() / len(p) * abs(p[mask].mean() - y[mask].mean())
    return float(total)


def evaluate(gold, probs, labels: Sequence[str], thresholds=0.5, bins: int = ECE_BINS) -> dict:
    """Every #134 metric for one set of items (see the module docstring for definitions)."""
    labels = list(labels)
    y, p = _arrays(gold, probs, labels)
    cut = _thresholds(thresholds, labels)
    pred = (p >= np.array([cut[label] for label in labels])).astype(int)

    tp = (pred & y).sum(axis=0)
    fp = (pred & (1 - y)).sum(axis=0)
    fn = ((1 - pred) & y).sum(axis=0)
    per_label = {}
    for j, label in enumerate(labels):
        per_label[label] = {
            "precision": _ratio(tp[j], tp[j] + fp[j]),
            "recall": _ratio(tp[j], tp[j] + fn[j]),
            "f1": _ratio(2 * tp[j], 2 * tp[j] + fp[j] + fn[j]),
            "support": int(y[:, j].sum()),
            "predicted": int(pred[:, j].sum()),
        }
    defined = [label for label in labels if per_label[label]["f1"] is not None]

    gold_neutral = y.sum(axis=1) == 0
    pred_neutral = pred.sum(axis=1) == 0
    n = len(y)
    brier = {label: float(((p[:, j] - y[:, j]) ** 2).mean()) if n else None for j, label in enumerate(labels)}
    ece = {label: _ece(y[:, j], p[:, j], bins) if n else None for j, label in enumerate(labels)}
    return {
        "n": n,
        "labels": labels,
        "thresholds": cut,
        "macro_f1": float(np.mean([per_label[label]["f1"] for label in defined])) if defined else None,
        "macro_f1_over": defined,
        "micro_f1": _ratio(2 * tp.sum(), 2 * tp.sum() + fp.sum() + fn.sum()),
        "subset_accuracy": _ratio((pred == y).all(axis=1).sum(), n),
        "hamming_loss": _ratio((pred != y).sum(), y.size),
        "per_label": per_label,
        "neutral": {
            "gold": int(gold_neutral.sum()),
            "predicted": int(pred_neutral.sum()),
            "accuracy_on_gold_neutral": _ratio((gold_neutral & pred_neutral).sum(), gold_neutral.sum()),
            "precision": _ratio((gold_neutral & pred_neutral).sum(), pred_neutral.sum()),
        },
        "brier": {"per_label": brier, "mean": float(np.mean(list(brier.values()))) if n else None},
        "ece": {"per_label": ece, "mean": float(np.mean(list(ece.values()))) if n else None, "bins": bins},
    }


def evaluate_groups(gold, probs, labels: Sequence[str], groups: Sequence, thresholds=0.5) -> dict[str, dict]:
    """`evaluate` per group. `groups[i]` is item i's group name, or an iterable of names (possibly empty)."""
    y, p = _arrays(gold, probs, labels)
    members: dict[str, list[int]] = {}
    for i, group in enumerate(groups):
        names: Iterable[str] = [group] if isinstance(group, str) else group
        for name in names:
            members.setdefault(name, []).append(i)
    return {name: evaluate(y[idx], p[idx], labels, thresholds) for name, idx in sorted(members.items())}


def tune_thresholds(gold, probs, labels: Sequence[str], grid: Sequence[float] = THRESHOLD_GRID) -> dict[str, float]:
    """Per-label threshold from `grid` that maximises that label's F1; ties go to the one nearest 0.5, then lower."""
    labels = list(labels)
    y, p = _arrays(gold, probs, labels)
    best = {}
    for j, label in enumerate(labels):
        def score(t: float) -> float:
            pred = p[:, j] >= t
            tp = (pred & (y[:, j] == 1)).sum()
            return 2 * tp / ((2 * tp + (pred & (y[:, j] == 0)).sum() + (~pred & (y[:, j] == 1)).sum()) or 1)

        best[label] = max(grid, key=lambda t: (score(t), -abs(t - 0.5), -t))
    return best

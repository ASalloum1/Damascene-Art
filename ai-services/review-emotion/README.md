# Review emotion analysis experiment (#134)

The experiment behind spec #134. It compares models that read which of Ekman's six emotions a review expresses: a TF-IDF baseline, two models trained from scratch and TypeSafe's Jev. The approved plan is decision #94. The academic write-up lives in `docs/academic/review-emotion/`.

Corpora and benchmark items are stored outside the repository, in `REVIEW_EMOTION_DATA_DIR` (default `~/.local/share/damascene-art/review-emotion`). Never commit them.

## Setup

```sh
uv venv --python 3.12 .venv
uv pip install --python .venv/bin/python -r requirements.txt
.venv/bin/python -m pytest
```

`requirements.txt` is compiled from `requirements.in` (the command is at the top of the file). CI installs only `requirements-test.txt`, which leaves out torch.

## Public corpora and the TF-IDF baseline

Run these from this folder with the experiment venv, in order. Each step checks the corpus files' sha256 before it reads them.

```sh
.venv/bin/python -m review_emotion.corpora download   # SemEval-2018 E-c zip + GoEmotions files into <data>/corpora
.venv/bin/python -m review_emotion.splits make        # rewrites splits/manifest.json and splits/label-stats.json
.venv/bin/python -m review_emotion.baseline run ekman6
.venv/bin/python -m review_emotion.baseline run semeval11
.venv/bin/python -m review_emotion.baseline tables    # Markdown tables for docs/academic/review-emotion/baseline-tfidf.md
```

| Path | What it is |
| --- | --- |
| `review_emotion/corpora.py` | Pinned download URLs and sha256 values; loaders that keep the original labels |
| `review_emotion/ekman.py` | The one rule from the original labels to Ekman's six |
| `review_emotion/splits.py` | GoEmotions sample (at most 400 rows per stratum) and the pooled, stratified 85/15 split (seed 134) |
| `review_emotion/text.py` | Arabic normalisation applied before every model |
| `review_emotion/metrics.py` | Shared metrics: Macro-F1, micro-F1, subset accuracy, Hamming loss, per-emotion P/R/F1, neutral accuracy and precision, Brier, ECE; per group; threshold tuning |
| `review_emotion/baseline.py` | TF-IDF + One-vs-Rest Logistic Regression; `run` saves the model and tuned thresholds to `<data>/models/` |
| `review_emotion/scoring.py` | Scores benchmark predictions (see below) |
| `splits/manifest.json`, `splits/label-stats.json` | ID-only split manifest and aggregate label counts (committed) |
| `results/tfidf-*.json` | Baseline metrics, aggregates only (committed) |

**Scoring the benchmark.**

```sh
.venv/bin/python -m review_emotion.scoring score --split test --predictions preds.jsonl [--thresholds t.json] [--json report.json]
.venv/bin/python -m review_emotion.scoring tfidf --split test   # TF-IDF predictions for a split, then scored
```

- **Hash check.** `scoring` reads `<data>/benchmark/<split>/gold.jsonl` only when its sha256 equals `splits.<split>.gold_sha256` in `benchmark/manifest.json`, the record the freeze step writes (`REVIEW_EMOTION_MANIFEST` overrides the path).
- **Refusals.** It refuses missing, extra or duplicate prediction ids.
- **Output.** It prints aggregate metrics only: overall, per language, per source, per edge case, and per generator (descriptive). It never prints review text or ids.
- **TF-IDF predictions.** `tfidf` writes them to `<data>/predictions/`, never inside `<data>/benchmark/`.

The tests use synthetic fixtures in temporary folders and never touch `<data>`. The write-up is in `docs/academic/review-emotion/` ([data and splits](../../docs/academic/review-emotion/data-and-splits.md), [TF-IDF baseline](../../docs/academic/review-emotion/baseline-tfidf.md)).

## Evaluation benchmark and labelling protocol

(Filled by #120, part B.)

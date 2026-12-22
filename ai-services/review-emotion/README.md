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
| `review_emotion/text.py` | Arabic normalisation and the shared preprocessing (normalise, then lowercase) applied before every model |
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

## The from-scratch models (BiGRU and Transformer)

Decision #94's two local models, trained from random weights on the laptop's GPU (#121). Run these from this folder with the experiment venv, after the corpus and split steps above. Each `train` is one seed in its own process; a seed that runs out of GPU memory is rerun alone with the same settings.

```sh
.venv/bin/python -m review_emotion.scratch tokenizer       # SentencePiece BPE (8,000 pieces) on Train -> <data>/models/
for model in bigru transformer; do
  for seed in 134 135 136; do .venv/bin/python -m review_emotion.scratch train "$model" --seed "$seed"; done
  .venv/bin/python -m review_emotion.scratch report "$model"   # mean ± sd over the seeds, latency -> results/<model>-ekman6.json
done
.venv/bin/python -m review_emotion.scratch tables          # Markdown comparison with TF-IDF for the write-up
```

- **Where things go.** Per-seed runs go to `<data>/runs/<model>/seed-<seed>.json`. The seed-134 checkpoint (`<model>-ekman6.seed134.pt`, which carries its tokenizer) and its tuned thresholds go to `<data>/models/`. Only `results/*-ekman6.json`, with aggregate metrics, is committed.
- **Seed 134** is the pre-declared checkpoint for every benchmark score.
- **Refusals.** `train` refuses a seed that already has a run unless `--replace` is given, and `report` refuses runs whose settings or tokenizer differ.
- **Determinism.** `train` sets `CUBLAS_WORKSPACE_CONFIG=:4096:8` and torch's deterministic mode.

| Path | What it is |
| --- | --- |
| `review_emotion/tokenizer.py` | The bilingual SentencePiece BPE tokenizer; applies the shared preprocessing (`text.preprocess`) itself |
| `review_emotion/neural.py` | Both architectures, the fixed hyperparameters, training with early stopping, checkpoints, latency |
| `review_emotion/scratch.py` | The commands above: per-seed runs, the results files, machine load, the comparison tables |

**Scoring the benchmark** with the seed-134 checkpoint, after the gold set is frozen. Predictions go to `<data>/predictions/`, and both readings are printed, primary first:

```sh
.venv/bin/python -m review_emotion.scoring bigru --split test
.venv/bin/python -m review_emotion.scoring transformer --split test
```

- **Thresholds.** `<data>/models/<model>-ekman6.seed134.thresholds.json` holds the seed-134 thresholds tuned on Validation, in the shape `scoring score --thresholds` reads.
  - For the Transformer they are the primary (gate) reading.
  - For the BiGRU they are the secondary reading; its gate reading is threshold 0.5, which is `score` without `--thresholds`.
  - To get a JSON report of a reading, run `score --predictions <data>/predictions/<model>-ekman6.<split>.jsonl [--thresholds ...] --json ...` on the predictions the command above wrote.

The write-up is [`from-scratch-models.md`](../../docs/academic/review-emotion/from-scratch-models.md).

## Part B: Jev

These are paid TypeSafe calls. After the dev freeze, supply `TYPESAFE_API_KEY` through the process environment and run the commands below in order. Keep the same external `REVIEW_EMOTION_DATA_DIR` across all runs. The public SemEval ZIP must already be in the corpus folder.

| Step | Command from this folder |
| --- | --- |
| Tune on verified dev gold and repeat confirmed edge cases | `.venv/bin/python -m review_emotion.jev dev` |
| Score the public SemEval-2018 Arabic and English test with those thresholds | `.venv/bin/python -m review_emotion.jev semeval` |
| Score the frozen benchmark test with those thresholds | `.venv/bin/python -m review_emotion.jev test` |
| Compare all models on the frozen test (local, no calls) | `.venv/bin/python -m review_emotion.compare` |

The Jev commands accept `--ceiling USD` to lower the cumulative $5 limit. Keep `<data>/jev/ledger.sqlite3` intact. It tracks all attempts and caches each successful answer by request hash, with a separate slot for the repeat. A refusal exits with status 2. Rerunning resumes from the cache. Only `jev test` opens the benchmark test split, after its freeze, and it never tunes a threshold.

`compare` needs every model's test predictions first. It scores the declared readings with paired bootstrap 95% intervals, evaluates each condition of #94's adoption rule, and saves `<data>/reports/compare.test.json`.

Each Jev command prints an aggregate JSON report and saves it to `<data>/jev/<command>.json`. Scorer-compatible files live in `<data>/predictions/jev-ekman6.<command>.jsonl` and `<data>/models/jev-ekman6.thresholds.json`. See [Part B](../../docs/academic/review-emotion/from-scratch-models.md#part-b-jev) for measurement definitions and limits.

## Evaluation benchmark and labelling protocol

The 300-review test set and the 48-review dev set (299 and 47 at the freeze: the owner dropped one item from each) are drafted by two language models, edited and labelled by people, then frozen. The order of operations, the isolation rules and the quotas are in [`labelling-protocol.md`](../../docs/academic/review-emotion/labelling-protocol.md); the labelling rules are in [`annotation-guideline.md`](../../docs/academic/review-emotion/annotation-guideline.md).

Committed here: the six questions ([`benchmark/questions.json`](benchmark/questions.json)), the drafting prompt and the generator brief ([`benchmark/prompts/`](benchmark/prompts/)), the guideline change log and [`benchmark/manifest.json`](benchmark/manifest.json), which records each frozen split's hashes. Drafts, items, labels and gold (except ten dev reviews quoted as error examples in the write-up) stay in `$REVIEW_EMOTION_DATA_DIR/benchmark/<split>/`. Every command prints counts and hashes, never review text, and every test-split command refuses to run before the dev freeze.

| Step | Command (`.venv/bin/python -m review_emotion.benchmark.<module>`) |
| --- | --- |
| Quota sheet | `quota --split pilot\|dev\|test [--syrian-generator MODEL] [--dry-run] [--replace]` |
| Generation prompt and run record | `prompt build --split SPLIT`, `prompt record --split SPLIT --generator MODEL ...` |
| Draft checks and merge | `drafts validate --split SPLIT --generator MODEL`, `drafts merge --split SPLIT` |
| Blind pilot | `pilot blind`, `pilot reveal [--record --syrian-writer both\|MODEL]` |
| Second labeller and agreement | `agreement sample`, `agreement report`, `agreement adjudication`, then the owner decides in `labeling/adjudicate.html` |
| Owner's edge-case check (after A's labels on dev, after the adjudication on test) | `edgecheck build --split dev\|test [--replace]`, then `labeling/edge-check.html` |
| Gold freeze | `freeze --split dev\|test` |
| Labelling page's copy of the questions | `questions --write-js` |

Editing, labelling and pilot rating happen in [`labeling/index.html`](labeling/index.html), a page opened straight from disk with no server. It loads an items file through a file picker, shows one review text at a time, and refuses any file that carries hidden fields such as stars, intended emotions, edge cases or the generator.

The owner's edge-case check happens in a separate page, [`labeling/edge-check.html`](labeling/edge-check.html), also opened from disk. It loads `edge-check.sheet.jsonl`, shows each item's edited text with its intended edge cases (and the stars only for a star/text conflict), and exports `edge-check.jsonl`, each line carrying the sheet line's `item_hash`. `freeze` keeps in gold only the edge cases checked as present, and refuses a line whose `item_hash` is missing or belongs to an older text. The page refuses any file that carries intended emotions, the generator or labels.

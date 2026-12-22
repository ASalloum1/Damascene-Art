# TF-IDF baseline

The classical reference model in decision #94 §4: "TF-IDF (char + word n-grams) + One-vs-Rest Logistic Regression". This file records its setup, the metric definitions every #134 model shares, the results on the SemEval-2018 test, and the cost on the development laptop. It covers part of items 2–5 of the report list in #94 §7. The benchmark reading, beside the other models, is in [from-scratch-models.md](from-scratch-models.md#benchmark-test-results-2026-12-22).

Code: `ai-services/review-emotion/review_emotion/baseline.py`, metrics in `metrics.py`. Results: `ai-services/review-emotion/results/tfidf-ekman6.json` and `tfidf-semeval11.json`, with aggregate metrics only. The tables below are printed by `python -m review_emotion.baseline tables` from those files.

## Model

| Part | Setting |
| --- | --- |
| Preprocessing | Arabic normalisation (`text.normalize`, see [data-and-splits.md](data-and-splits.md#text-preprocessing)), then lowercase |
| Word features | TF-IDF, word 1–2-grams, `min_df=2`, sublinear TF, scikit-learn's default token pattern |
| Character features | TF-IDF, `char_wb` 2–5-grams, `min_df=2`, sublinear TF |
| Classifier | One-vs-Rest Logistic Regression, one binary model per emotion, `C=1.0`, `liblinear`, `max_iter=1000`, `random_state=134` |
| Library | scikit-learn 1.9.1, NumPy 2.5.5, SciPy 1.18.1, Python 3.12.13 |

The hyperparameters were fixed before any run and not tuned. Only the decision thresholds of the secondary reading are fitted, on Validation. The fitted vocabulary has 137,487 features (word and character together).

## Readings

1. **Main: Ekman 6, threshold 0.5.**
   - Trained on the 11,302 Train rows of the pooled split ([data-and-splits.md](data-and-splits.md)).
   - Scored on the SemEval-2018 test after the same Ekman collapse: 4,742 tweets, 1,504 Arabic and 3,238 English.
   - "Both" pools the tweets of the two languages; it is not the mean of the two scores.
2. **Secondary: Ekman 6, per-emotion thresholds tuned on Validation.**
   - Same model. For each emotion, the threshold on the grid 0.05, 0.10, …, 0.95 that gives the highest F1 on the 1,992 Validation rows is chosen.
   - Ties go to the threshold nearest 0.5, then to the lower one.
   - The test set plays no part in the choice.
3. **Supplementary: the 11 SemEval-2018 labels.**
   - One bilingual model is trained on all SemEval-2018 train and dev tweets (10,587, original labels, no collapse and no removal) and scored at threshold 0.5 on the full test (4,777 tweets).
   - It needs no Validation set, so it uses the official train + dev data.

## Metric definitions

These definitions are shared by every model in #134 (`review_emotion.metrics`):

- **Prediction rule.** A label is predicted when its probability is ≥ its threshold. An item with no predicted label is predicted neutral.
- **Per emotion.**
  - Precision = TP/(TP+FP), recall = TP/(TP+FN), F1 = 2TP/(2TP+FP+FN).
  - A ratio whose denominator is zero is undefined, reported "n/a". F1 is undefined only when an emotion has neither gold nor predicted positives in a group.
- **Macro-F1, the main metric.** The mean F1 over the six emotions; over any emotion whose F1 is undefined, the mean is taken over the rest, and the JSON lists which emotions it covers.
- **Micro-F1.** F1 over TP, FP and FN pooled across emotions.
- **Subset accuracy.** The share of items whose whole label set is exactly right.
- **Hamming loss.** The share of wrong (item, emotion) decisions.
- **Neutral.**
  - *Neutral accuracy* is the share of gold-neutral items predicted neutral.
  - *Neutral precision* is the share of items predicted neutral that are gold-neutral.
- **Brier score.** For each emotion, the mean of (p − y)² over items, with p = P(emotion present) and y ∈ {0, 1}; then averaged over emotions.
- **ECE.** For each emotion, the probabilities p are put into 10 equal-width bins on [0, 1] (the last bin includes 1.0). ECE is Σ over non-empty bins of (bin size / n) · |mean p − share of positives in the bin|; empty bins are skipped. The per-emotion values are then averaged.
  - This measures the calibration of each emotion's probability, not of the top-label confidence.
  - Brier and ECE do not depend on thresholds, so they are the same in both Ekman readings.
- **Groups.** Every metric is also computed per group: language, corpus or, on the benchmark, source, edge case and generator. An item with several edge cases counts in each.

## Results on the SemEval-2018 test

The SemEval-2018 test is human-labelled tweets, a different domain from product and store reviews. It is the domain-shift reading of #94 §5; the benchmark reading of reviews is in [from-scratch-models.md](from-scratch-models.md#benchmark-test-results-2026-12-22).

#### Ekman 6, SemEval-2018 test, threshold 0.5 (main reading)

| Test set | n | Macro-F1 | Micro-F1 | Subset acc. | Hamming loss | Neutral acc. (gold n) | Neutral precision | Brier | ECE |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| all | 4742 | 0.493 | 0.618 | 0.391 | 0.174 | 0.506 (83) | 0.042 | 0.122 | 0.058 |
| ar | 1504 | 0.413 | 0.603 | 0.346 | 0.182 | 0.250 (8) | 0.008 | 0.126 | 0.060 |
| en | 3238 | 0.504 | 0.625 | 0.412 | 0.170 | 0.533 (75) | 0.053 | 0.120 | 0.059 |

#### Ekman 6, SemEval-2018 test, per-emotion thresholds tuned on Validation

| Test set | n | Macro-F1 | Micro-F1 | Subset acc. | Hamming loss | Neutral acc. (gold n) | Neutral precision | Brier | ECE |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| all | 4742 | 0.622 | 0.700 | 0.353 | 0.186 | 0.048 (83) | 0.075 | 0.122 | 0.058 |
| ar | 1504 | 0.565 | 0.691 | 0.305 | 0.194 | 0.000 (8) | 0.000 | 0.126 | 0.060 |
| en | 3238 | 0.628 | 0.704 | 0.375 | 0.183 | 0.053 (75) | 0.078 | 0.120 | 0.059 |

#### Ekman 6, per emotion, SemEval-2018 test (Arabic + English), precision / recall / F1

| Emotion | Support | Threshold 0.5 | Tuned threshold |
| --- | ---: | ---: | ---: |
| joy | 2220 | 0.888 / 0.678 / 0.769 | 0.812 / 0.786 / 0.799 |
| sadness | 1764 | 0.743 / 0.477 / 0.581 | 0.583 / 0.804 / 0.676 |
| anger | 1710 | 0.813 / 0.568 / 0.669 | 0.668 / 0.795 / 0.726 |
| fear | 780 | 0.906 / 0.296 / 0.446 | 0.751 / 0.653 / 0.698 |
| disgust | 1415 | 0.778 / 0.322 / 0.455 | 0.529 / 0.782 / 0.631 |
| surprise | 208 | 0.800 / 0.019 / 0.038 | 0.219 / 0.188 / 0.202 |

Tuned thresholds: joy 0.40, sadness 0.30, anger 0.35, fear 0.25, disgust 0.25, surprise 0.15.

Validation Macro-F1 for reference. The tuned column is optimistic, because the thresholds were chosen on these same rows:

| Corpus | n | Threshold 0.5 | Tuned threshold |
| --- | ---: | ---: | ---: |
| all | 1992 | 0.520 | 0.653 |
| goemotions | 419 | 0.431 | 0.552 |
| semeval-ar | 426 | 0.411 | 0.573 |
| semeval-en | 1147 | 0.552 | 0.663 |

Observations from these measurements:

- **Tuning raises Macro-F1 on the test from 0.493 to 0.622 overall, and from 0.413 to 0.565 on Arabic.**
  - At 0.5 the model is conservative. Precision is 0.74–0.91 for every emotion, but recall is low for fear (0.296), disgust (0.322) and surprise (0.019).
  - The tuned thresholds (0.15–0.40) trade precision for recall.
- **Neutral accuracy falls when thresholds are lowered:** 0.506 at 0.5, 0.048 when tuned, because almost every tweet then gets some emotion.
  - The SemEval-2018 test is only 1.8% neutral (83 of 4,742; 8 of the 1,504 Arabic tweets), so these neutral figures rest on few items.
  - The neutral reading that matters is the benchmark's, which targets 15–20% neutral.
- **Surprise is the weakest emotion in both readings** (F1 0.038 and 0.202). It is the rarest emotion in Train: 780 positives, 51 of them Arabic.
- **Arabic trails English in Macro-F1** in both readings (0.413 against 0.504 at 0.5, and 0.565 against 0.628 tuned), while its micro-F1 is close to English.

#### Supplementary: 11 SemEval-2018 labels, SemEval-2018 test, threshold 0.5

| Test set | n | Macro-F1 | Micro-F1 | Subset acc. | Hamming loss | Neutral acc. (gold n) | Neutral precision | Brier | ECE |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| all | 4777 | 0.385 | 0.554 | 0.199 | 0.147 | 0.518 (83) | 0.038 | 0.109 | 0.046 |
| ar | 1518 | 0.339 | 0.509 | 0.178 | 0.152 | 0.375 (8) | 0.007 | 0.111 | 0.055 |
| en | 3259 | 0.388 | 0.573 | 0.208 | 0.145 | 0.533 (75) | 0.056 | 0.108 | 0.046 |

| Label | Support | Precision / recall / F1 |
| --- | ---: | ---: |
| anger | 1710 | 0.792 / 0.620 / 0.696 |
| anticipation | 583 | 0.222 / 0.003 / 0.007 |
| disgust | 1415 | 0.728 / 0.434 / 0.544 |
| fear | 780 | 0.913 / 0.295 / 0.446 |
| joy | 1835 | 0.895 / 0.656 / 0.757 |
| love | 883 | 0.843 / 0.353 / 0.498 |
| optimism | 1487 | 0.787 / 0.451 / 0.573 |
| pessimism | 752 | 0.717 / 0.057 / 0.106 |
| sadness | 1539 | 0.813 / 0.424 / 0.557 |
| surprise | 208 | 1.000 / 0.024 / 0.047 |
| trust | 230 | 0.000 / 0.000 / 0.000 |

**Sanity check against the task's own baseline.** The SemEval-2018 task paper (Mohammad et al., 2018, Table 11) reports an SVM on word unigrams for E-c:

| System | English micro-F1 | English macro-F1 | Arabic micro-F1 | Arabic macro-F1 |
| --- | ---: | ---: | ---: | ---: |
| SVM-Unigrams, task paper | 0.570 | 0.443 | 0.516 | 0.384 |
| This TF-IDF, 11 labels, threshold 0.5 | 0.573 | 0.388 | 0.509 | 0.339 |

- **Micro-F1 matches the published baseline closely.** Macro-F1 is about 0.05 lower.
- **The gap comes from the rare labels.** Recall at 0.5 is near zero for anticipation (0.003), trust (0.000), surprise (0.024) and pessimism (0.057), and each of these counts fully in the macro mean.
- **The setups differ.** The paper describes its baseline only as "a baseline SVM system using just word unigrams as features" and reports it per language. Here one model covers both languages with word and character n-grams, and its hyperparameters were not tuned. The comparison is a sanity check, not a replication.

The task's official E-c metric, multi-label (Jaccard) accuracy, is not computed here.

## Cost on this laptop

| Reading | Train rows | Features | Fit (s) | Predict test (s) | Peak RSS (MiB) |
| --- | ---: | ---: | ---: | ---: | ---: |
| ekman6 | 11302 | 137487 | 11.03 | 0.69 | 446.1 |
| semeval11 | 10587 | 148560 | 11.93 | 0.76 | 383.1 |

- **Hardware.** 11th Gen Intel Core i7-11800H (16 logical CPUs) with 30 GiB RAM. No GPU is used.
- **Fit.** The time to fit the TF-IDF vectorisers and the six (or 11) logistic regressions.
- **Predict.** Scoring the 4,742 (or 4,777) test tweets.
- **Peak RSS.** The maximum resident memory of the whole process for that reading: corpus loading, training and scoring. Each reading runs in its own process.
- **Threads.** BLAS and OpenMP thread pools were left at their defaults (16 threads); the JSON records them.
- **Determinism.** Three runs of the Ekman reading gave identical metrics and thresholds. The fit time varied from 7.7 s to 11.0 s between them; the table shows the committed run.

## Benchmark reading

Scored on 2026-12-22 on the frozen 299-review test ([labelling-protocol.md](labelling-protocol.md)). The comparison with the other models, with intervals, is in [from-scratch-models.md](from-scratch-models.md#benchmark-test-results-2026-12-22).

| Reading | Macro-F1 | English | MSA | Syrian | Micro-F1 | Neutral acc. (gold 47) | Brier | ECE |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| threshold 0.5 (primary) | 0.307 | 0.453 | 0.195 | 0.203 | 0.374 | 0.447 | 0.166 | 0.135 |
| tuned on Validation (secondary) | 0.484 | 0.589 | 0.424 | 0.414 | 0.479 | 0.085 | 0.166 | 0.135 |

At 0.5 the baseline leaves many reviews without any emotion: it finds 1 of 69 surprise items and 6 of 51 fear items. The tuned thresholds raise Macro-F1 above both from-scratch models, but it then finds only 4 of the 47 neutral reviews.

One command predicts the split and prints both readings, as aggregates only. It refuses a gold file whose sha256 differs from `ai-services/review-emotion/benchmark/manifest.json`:

```sh
.venv/bin/python -m review_emotion.baseline run ekman6        # saves the model and tuned thresholds under <data>/models/
.venv/bin/python -m review_emotion.scoring tfidf --split test
```

## Reproduce

From `ai-services/review-emotion/`, after the corpus download and split in [data-and-splits.md](data-and-splits.md#reproduce):

```sh
.venv/bin/python -m review_emotion.baseline run ekman6
.venv/bin/python -m review_emotion.baseline run semeval11
.venv/bin/python -m review_emotion.baseline tables
```

## References

- Mohammad, S., Bravo-Marquez, F., Salameh, M., & Kiritchenko, S. (2018). SemEval-2018 Task 1: Affect in Tweets. *Proceedings of SemEval-2018*, Table 11. https://aclanthology.org/S18-1001/
- Pedregosa, F., et al. (2011). Scikit-learn: Machine Learning in Python. *JMLR* 12, 2825–2830.

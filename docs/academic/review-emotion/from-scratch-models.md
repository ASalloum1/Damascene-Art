# From-scratch models: BiGRU and compact Transformer

The two local models of decision #94 §4, both trained from fully random weights on the laptop's GPU:

- **Experiment 1:** a BiGRU with pooling.
- **Experiment 2:** a compact Transformer encoder.

This file records their tokenizer, architectures, hyperparameters and seeds, the hardware, training time, memory and latency, and their results next to the [TF-IDF baseline](baseline-tfidf.md). It covers the local-model part of items 2–5 and 7 of the report list in #94 §7. Part B adds Jev, the benchmark test of all four models and the adoption decision.

Code: `ai-services/review-emotion/review_emotion/tokenizer.py`, `neural.py` (models and training) and `scratch.py` (the runs, the results files and the tables). Results: `ai-services/review-emotion/results/bigru-ekman6.json` and `transformer-ekman6.json`, with aggregate metrics only. The tables below are printed by `python -m review_emotion.scratch tables` from those files and `tfidf-ekman6.json`. The metric definitions are the shared ones in [baseline-tfidf.md](baseline-tfidf.md#metric-definitions).

## Pre-declared protocol

These rules were fixed and committed before the reported runs (seeds 134, 135 and 136) started:

- **Data.** Train on the 11,302 pooled Train rows and select on the 1,992 Validation rows ([data-and-splits.md](data-and-splits.md)). The SemEval-2018 test (4,742 tweets after the Ekman collapse) plays no part in training, early stopping or threshold tuning.
- **Seeds.** Each model is trained with seeds 134, 135 and 136 under identical settings. Every table gives the seed-134 value and the mean ± sd over the three seeds. The sd is the sample standard deviation (n − 1).
- **The checkpoint.** Seed 134 is the checkpoint used for every later benchmark score. It was named before training; it is not the best of the three seeds.
- **Readings.** Each model is scored at threshold 0.5 and at per-emotion thresholds tuned on Validation, like TF-IDF. #94 names each model's primary reading:
  - BiGRU: threshold 0.5 (`BCEWithLogitsLoss` without class weights and threshold 0.5).
  - Transformer: thresholds tuned on Validation (with `pos_weight`).
  
  The other reading of each model is reported too, labelled secondary.
- **Gate reading.** The reading of each model that enters #94's adoption gate is the **seed-134 checkpoint at its primary reading**: BiGRU at threshold 0.5, Transformer at the thresholds tuned on Validation.
- **No dev-set calibration.** The local models never see the benchmark's dev set; #94 gives it to Jev only.
- **Early stopping.** After every epoch, Validation Macro-F1 is computed at the model's primary reading (for the Transformer, with thresholds re-tuned on Validation at that epoch).
  - Training stops after 5 epochs without a strictly higher score, or after 40 epochs. A reported seed that reaches epoch 40 stands as it is; the cap is not extended.
  - The weights of the best epoch are restored, and the saved thresholds are tuned on Validation with those restored weights.
- **Out of memory.** A seed that runs out of GPU memory is rerun later with the same settings; no setting changes for one seed.
- **Pilot.** Before the reported runs, both models were trained with seed 1, which is not reported, to check that training converges, fits in memory and repeats exactly. The pilot looked at Validation only; it never scored the SemEval-2018 test. See [Pilot](#pilot).

## Preprocessing and tokenizer

All four models in #134 share one preprocessing step, `text.preprocess`: the Arabic normalisation of [data-and-splits.md](data-and-splits.md#text-preprocessing), then lowercasing. TF-IDF applies it as its scikit-learn preprocessor; the tokenizer applies it inside both training and encoding, so no caller can skip it.

The tokenizer is a bilingual **SentencePiece BPE** model trained from scratch on the Train split only (#94 §4), with SentencePiece 0.2.3:

| Setting | Value | Why |
| --- | --- | --- |
| Training text | The 11,302 Train texts after the shared preprocessing, whitespace runs collapsed to one space | Validation and the test play no part |
| `model_type` | `bpe` | #94 §4 |
| `vocab_size` | 8,000 | See below |
| `character_coverage` | 1.0 | SentencePiece's guidance: 1.0 for small alphabets such as English; Arabic's is small too. Every character seen in Train, emoji included, gets its own piece |
| `byte_fallback` | true | A character never seen in Train becomes UTF-8 byte pieces instead of `<unk>`; 256 of the 8,000 ids are byte pieces |
| `normalization_rule_name` | `identity` | SentencePiece's default (`nmt_nfkc`) would apply NFKC on top of the shared preprocessing; `identity` adds nothing, so all four models see the same text |
| Special ids | `<pad>` 0, `<unk>` 1, no BOS/EOS | Classification needs no sentence markers |
| `input_sentence_size`, `num_threads` | 0 (all texts), 1 | No sampling; training repeats byte for byte |
| Maximum length | 128 pieces | The first 128 pieces are kept |
| Empty text | One `<unk>` piece | A text with no pieces still gets a prediction |

**Vocabulary size.** 8,000 pieces was chosen before training any model, from the corpus size rather than from model scores:

- Train is small: 11,302 short texts, of which 2,424 are Arabic tweets.
- A larger vocabulary would leave many pieces with few training occurrences, and every piece needs a randomly initialised embedding learned from these texts alone.
- 8,000 keeps the embedding table at 2.05 million parameters (8,000 × 256): 72% of the BiGRU's parameters and 39% of the Transformer's.
- No other size was tried.

**Pieces per text**, measured with the trained tokenizer (from the results files):

| Set | Texts | Mean | 95th percentile | Longest | Over 128 |
| --- | ---: | ---: | ---: | ---: | ---: |
| Train, SemEval Arabic | 2,424 | 32.9 | 55 | 70 | 0 |
| Train, SemEval English | 6,497 | 27.9 | 45 | 68 | 0 |
| Train, GoEmotions | 2,381 | 19.1 | 36 | 56 | 0 |
| Validation, all | 1,992 | 27.8 | 50 | 74 | 0 |
| SemEval-2018 test, Arabic | 1,504 | 34.2 | 57 | 149 | 1 |
| SemEval-2018 test, English | 3,238 | 28.8 | 47 | 80 | 0 |

The 128-piece limit cut one test tweet and no training text. Arabic tweets take more pieces than English ones.

The tokenizer file (`<data>/models/spm-bpe8000-ekman6.model` and `.vocab`) is not committed: it is built from SemEval-2018 text, which may not be redistributed. Its sha256 is recorded in each results file.

## Architectures

Both models output six logits, one per emotion; a sigmoid gives P(emotion present). An item with no emotion at or above its threshold is predicted neutral. All weights start random (PyTorch's default initialisation under the run's seed); nothing is pretrained.

**Experiment 1: BiGRU + pooling** (2,843,654 parameters).

1. Embedding (8,000 × 256, the `<pad>` row fixed at zero), then dropout 0.3.
2. One bidirectional GRU layer, 256 units per direction, over the packed sequence, so padding never enters the recurrence.
3. Pooling: masked mean and masked max over time of the 512-dimensional outputs, concatenated (1,024 values).
4. Dropout 0.3, then a linear layer to six logits.

Loss: `BCEWithLogitsLoss` with no class weighting (#94 §4).

**Experiment 2: compact Transformer encoder** (5,241,862 parameters).

1. Token embedding (8,000 × 256) plus a learned position embedding (128 × 256), then dropout 0.1.
2. Four encoder layers, `d_model` 256, 4 attention heads, feed-forward width 1,024, GELU, pre-layer normalisation (`norm_first`), dropout 0.1. Padding is masked out of attention.
3. A final layer norm, then the masked mean over the non-padding positions.
4. Dropout 0.1, then a linear layer to six logits.

Loss: `BCEWithLogitsLoss` with `pos_weight` = negatives / positives per emotion in Train (#94 §4):

| | joy | sadness | anger | fear | disgust | surprise |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Train positives (of 11,302) | 4,400 | 3,657 | 3,852 | 1,906 | 3,286 | 780 |
| `pos_weight` | 1.569 | 2.091 | 1.934 | 4.930 | 2.439 | 13.490 |

Training uses mixed precision FP16: `torch.autocast` with float16 and a `GradScaler`. Inference, including every score in this file and the latency figures, runs in float32 without autocast, so the tuned thresholds apply to predictions made the same way. The GPU and the CPU still differ slightly; see [Determinism](#determinism).

## Hyperparameters

Fixed before the reported runs; identical for the three seeds. None was tuned on Validation or the test.

| Setting | BiGRU | Transformer |
| --- | --- | --- |
| Maximum length | 128 pieces | 128 pieces |
| Batch size (training) | 32 | 32 |
| Batch size (inference) | 256 | 256 |
| Optimiser | Adam, learning rate 1e-3, no weight decay | AdamW, learning rate 3e-4, weight decay 0.01 |
| Learning-rate schedule | constant | linear warm-up over the first epoch (354 steps), then constant |
| Gradient clipping | global norm 1.0 | global norm 1.0 |
| Dropout | 0.3 | 0.1 |
| Precision (training) | float32 | FP16 autocast + GradScaler |
| Maximum epochs | 40 | 40 |
| Early-stopping patience | 5 epochs | 5 epochs |
| Early-stopping score | Validation Macro-F1 at 0.5 | Validation Macro-F1 at thresholds tuned that epoch |
| Seeds | 134, 135, 136 | 134, 135, 136 |

The batch size of 32 was fixed to fit 6 GB with a wide margin; the measured peaks are in [Cost](#cost-on-this-laptop). Each epoch shuffles Train with a generator seeded by the run's seed, and pads each batch to its longest text.

## Pilot

Both models were trained once with seed 1, which is not reported, before the settings were frozen. The pilot computed Validation scores only.

| Model | Epochs run (best) | Validation Macro-F1, primary reading | Training time (s) | Peak VRAM allocated / reserved (MiB) |
| --- | ---: | ---: | ---: | ---: |
| BiGRU | 17 (12) | 0.596 (threshold 0.5) | 65 | 198 / 250 |
| Transformer | 40 (35) | 0.588 (tuned thresholds) | 224 | 269 / 446 |

- **Memory.** Both models fit with a wide margin: under 0.5 GB of the 6 GB card.
- **The Transformer reached the 40-epoch cap.**
  - Its Validation score stayed between 0.566 and 0.577 from epoch 9 to epoch 29, while its training loss kept falling (from 1.01 at epoch 1 to 0.15 at epoch 22).
  - The later best scores (0.580 to 0.588) are gains of about 0.01 on a score that is already the maximum over thresholds re-tuned each epoch.
  - The cap was left at 40, because raising it after seeing Validation scores would have turned the pilot into tuning.
- **No setting changed after the pilot.**
- **Determinism.** Training seed 1 twice in the same process gave bitwise-identical Validation probabilities for both models, with torch's deterministic mode on and no operation falling back to a warning. A later rerun in a fresh process is described under [Determinism](#determinism).

## Results

The SemEval-2018 test is human-labelled tweets, a different domain from product and store reviews: it is the domain-shift reading of #94 §5. The benchmark reading of reviews is in [Part B](#benchmark-test-results-2026-12-22). In every table:

- **TF-IDF** cells are its single, deterministic run ([baseline-tfidf.md](baseline-tfidf.md)).
- **BiGRU and Transformer** cells give the seed-134 checkpoint first, then the mean ± sd over seeds 134, 135 and 136 in brackets.
- **"Both"** pools the tweets of the two languages; it is not the mean of the two scores.
- **Validation** columns at the tuned reading are optimistic, because the thresholds were chosen on those same rows. For the neural models, the epoch was chosen on Validation too.

#### Macro-F1, Validation and SemEval-2018 test

| Model | Reading | Validation, all | Validation, GoEmotions | Validation, SemEval ar | Validation, SemEval en | SemEval test, both | SemEval test, ar | SemEval test, en |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| TF-IDF | threshold 0.5 (primary) | 0.520 | 0.431 | 0.411 | 0.552 | 0.493 | 0.413 | 0.504 |
| TF-IDF | tuned on Validation (secondary) | 0.653 | 0.552 | 0.573 | 0.663 | 0.622 | 0.565 | 0.628 |
| BiGRU | threshold 0.5 (primary) | 0.600 (0.598 ± 0.002) | 0.541 (0.524 ± 0.015) | 0.524 (0.505 ± 0.019) | 0.602 (0.606 ± 0.005) | 0.563 (0.563 ± 0.001) | 0.502 (0.502 ± 0.008) | 0.577 (0.576 ± 0.002) |
| BiGRU | tuned on Validation (secondary) | 0.611 (0.610 ± 0.000) | 0.527 (0.528 ± 0.007) | 0.535 (0.525 ± 0.013) | 0.620 (0.620 ± 0.001) | 0.578 (0.573 ± 0.005) | 0.518 (0.516 ± 0.007) | 0.593 (0.587 ± 0.008) |
| Transformer | tuned on Validation (primary) | 0.577 (0.578 ± 0.001) | 0.492 (0.481 ± 0.011) | 0.505 (0.503 ± 0.006) | 0.599 (0.600 ± 0.002) | 0.536 (0.527 ± 0.008) | 0.491 (0.473 ± 0.017) | 0.546 (0.540 ± 0.005) |
| Transformer | threshold 0.5 (secondary) | 0.564 (0.557 ± 0.010) | 0.487 (0.480 ± 0.014) | 0.490 (0.467 ± 0.021) | 0.583 (0.577 ± 0.007) | 0.532 (0.516 ± 0.019) | 0.488 (0.463 ± 0.033) | 0.540 (0.528 ± 0.015) |

**The gate readings**, the seed-134 checkpoint at each model's primary reading, give these SemEval-2018 test Macro-F1 values:

| Model | Gate reading | Both | Arabic | English |
| --- | --- | ---: | ---: | ---: |
| BiGRU | threshold 0.5 | 0.563 | 0.502 | 0.577 |
| Transformer | thresholds tuned on Validation | 0.536 | 0.491 | 0.546 |

Observations from these measurements:

- **At threshold 0.5 the BiGRU is ahead of TF-IDF:** 0.563 against 0.493 on the test, and 0.502 against 0.413 on Arabic.
- **TF-IDF with tuned thresholds is ahead of every neural reading.** It scores 0.622 on the test against 0.578 for the best neural cell, the BiGRU's secondary reading. On Arabic it scores 0.565 against 0.518.
- **Tuning thresholds helps TF-IDF far more than the neural models.**
  - TF-IDF gains 0.129 on the test.
  - The BiGRU gains 0.015 (seed 134).
  - The Transformer's tuned reading is 0.004 above its threshold-0.5 reading.
- **The Transformer is below the BiGRU in every Macro-F1 column** when the two are compared at the same reading, for seed 134 and for the mean.
- **Arabic trails English for every model and reading.** For the BiGRU at 0.5 the scores are 0.502 against 0.577; for the Transformer, tuned, 0.491 against 0.546.
- **Seeds move the scores little on the pooled test.**
  - The sd is 0.001 for the BiGRU at 0.5 and 0.008 for the Transformer, tuned.
  - Arabic varies more: sd 0.008 and 0.017.

#### F1 per emotion, SemEval-2018 test, both languages

| Emotion | Support | TF-IDF, threshold 0.5 (primary) | TF-IDF, tuned on Validation (secondary) | BiGRU, threshold 0.5 (primary) | BiGRU, tuned on Validation (secondary) | Transformer, tuned on Validation (primary) | Transformer, threshold 0.5 (secondary) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| joy | 2220 | 0.769 | 0.799 | 0.782 (0.773 ± 0.010) | 0.779 (0.774 ± 0.007) | 0.724 (0.717 ± 0.007) | 0.722 (0.720 ± 0.004) |
| sadness | 1764 | 0.581 | 0.676 | 0.600 (0.611 ± 0.025) | 0.635 (0.638 ± 0.003) | 0.595 (0.603 ± 0.007) | 0.589 (0.591 ± 0.008) |
| anger | 1710 | 0.669 | 0.726 | 0.676 (0.678 ± 0.009) | 0.696 (0.693 ± 0.003) | 0.646 (0.640 ± 0.006) | 0.635 (0.623 ± 0.019) |
| fear | 780 | 0.446 | 0.698 | 0.589 (0.580 ± 0.014) | 0.589 (0.578 ± 0.012) | 0.533 (0.513 ± 0.018) | 0.537 (0.520 ± 0.015) |
| disgust | 1415 | 0.455 | 0.631 | 0.558 (0.577 ± 0.017) | 0.596 (0.599 ± 0.009) | 0.576 (0.557 ± 0.018) | 0.567 (0.512 ± 0.069) |
| surprise | 208 | 0.038 | 0.202 | 0.176 (0.156 ± 0.022) | 0.176 (0.157 ± 0.021) | 0.143 (0.133 ± 0.011) | 0.142 (0.130 ± 0.011) |

- **Surprise is the weakest emotion for every model.** It has 780 positives in Train, 51 of them Arabic. Its test F1 is 0.176 for the BiGRU and 0.143 for the Transformer, against 0.038 (0.5) and 0.202 (tuned) for TF-IDF.
- **At 0.5, the BiGRU's largest gains over TF-IDF are on fear, surprise and disgust.** It scores 0.589 against 0.446 on fear, 0.176 against 0.038 on surprise, and 0.558 against 0.455 on disgust. TF-IDF's tuned reading is ahead on all three: 0.698, 0.202 and 0.631.

#### F1 per emotion, Validation, all

| Emotion | Support | TF-IDF, threshold 0.5 (primary) | TF-IDF, tuned on Validation (secondary) | BiGRU, threshold 0.5 (primary) | BiGRU, tuned on Validation (secondary) | Transformer, tuned on Validation (primary) | Transformer, threshold 0.5 (secondary) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| joy | 772 | 0.758 | 0.781 | 0.748 (0.749 ± 0.006) | 0.749 (0.754 ± 0.006) | 0.699 (0.701 ± 0.002) | 0.693 (0.696 ± 0.003) |
| sadness | 637 | 0.558 | 0.629 | 0.563 (0.567 ± 0.015) | 0.592 (0.592 ± 0.005) | 0.566 (0.567 ± 0.007) | 0.557 (0.546 ± 0.012) |
| anger | 671 | 0.632 | 0.723 | 0.662 (0.658 ± 0.006) | 0.674 (0.670 ± 0.007) | 0.630 (0.632 ± 0.005) | 0.618 (0.611 ± 0.014) |
| fear | 342 | 0.586 | 0.702 | 0.679 (0.664 ± 0.012) | 0.679 (0.667 ± 0.010) | 0.633 (0.630 ± 0.003) | 0.593 (0.606 ± 0.011) |
| disgust | 581 | 0.501 | 0.659 | 0.607 (0.610 ± 0.011) | 0.631 (0.632 ± 0.003) | 0.592 (0.591 ± 0.006) | 0.588 (0.555 ± 0.040) |
| surprise | 137 | 0.083 | 0.421 | 0.339 (0.339 ± 0.014) | 0.339 (0.346 ± 0.007) | 0.343 (0.348 ± 0.014) | 0.335 (0.327 ± 0.011) |

#### Supporting metrics, SemEval-2018 test, both languages

| Model | Reading | Micro-F1 | Subset acc. | Hamming loss | Neutral acc. | Neutral precision | Brier | ECE |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| TF-IDF | threshold 0.5 (primary) | 0.618 | 0.391 | 0.174 | 0.506 | 0.042 | 0.122 | 0.058 |
| TF-IDF | tuned on Validation (secondary) | 0.700 | 0.353 | 0.186 | 0.048 | 0.075 | 0.122 | 0.058 |
| BiGRU | threshold 0.5 (primary) | 0.647 (0.649 ± 0.003) | 0.369 (0.373 ± 0.008) | 0.194 (0.196 ± 0.003) | 0.108 (0.116 ± 0.014) | 0.049 (0.066 ± 0.015) | 0.154 (0.150 ± 0.003) | 0.125 (0.112 ± 0.012) |
| BiGRU | tuned on Validation (secondary) | 0.662 (0.660 ± 0.003) | 0.347 (0.347 ± 0.002) | 0.204 (0.207 ± 0.003) | 0.036 (0.036 ± 0.000) | 0.044 (0.070 ± 0.025) | 0.154 (0.150 ± 0.003) | 0.125 (0.112 ± 0.012) |
| Transformer | tuned on Validation (primary) | 0.623 (0.615 ± 0.007) | 0.299 (0.273 ± 0.025) | 0.233 (0.245 ± 0.010) | 0.036 (0.020 ± 0.018) | 0.097 (0.052 ± 0.049) | 0.188 (0.184 ± 0.007) | 0.164 (0.153 ± 0.013) |
| Transformer | threshold 0.5 (secondary) | 0.614 (0.604 ± 0.011) | 0.306 (0.304 ± 0.011) | 0.232 (0.233 ± 0.005) | 0.048 (0.040 ± 0.007) | 0.070 (0.059 ± 0.011) | 0.188 (0.184 ± 0.007) | 0.164 (0.153 ± 0.013) |

- **The neural models' probabilities are less well calibrated than TF-IDF's.**
  - Brier score: 0.154 for the BiGRU and 0.188 for the Transformer, against 0.122.
  - ECE: 0.125 and 0.164, against 0.058.
  
  Brier and ECE do not depend on thresholds, so both readings of a model share them.
- **Few neutral tweets are predicted neutral.** At the gate readings the share is 0.108 (BiGRU) and 0.036 (Transformer), against 0.506 for TF-IDF at 0.5. The SemEval-2018 test holds only 83 neutral tweets of 4,742; the neutral reading that matters is the benchmark's.

#### Thresholds tuned on Validation (TF-IDF; seed 134 for the neural models)

| Model | joy | sadness | anger | fear | disgust | surprise |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| TF-IDF | 0.40 | 0.30 | 0.35 | 0.25 | 0.25 | 0.15 |
| BiGRU | 0.55 | 0.20 | 0.20 | 0.50 | 0.20 | 0.50 |
| Transformer | 0.30 | 0.40 | 0.30 | 0.95 | 0.35 | 0.75 |

The Transformer's tuned thresholds are above 0.5 for fear (0.95, the top of the grid) and surprise (0.75), the two emotions with the largest `pos_weight` (4.93 and 13.49).

## Cost on this laptop

#### Cost on this laptop

| Model | Parameters | Epochs run (best), seeds 134 / 135 / 136 | Training time per seed (s) | Total training (s) | Peak VRAM allocated / reserved (MiB) | Peak RSS (MiB) | Latency GPU p50 / p95 (ms) | Latency CPU p50 / p95 (ms) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| TF-IDF | 137487 features | n/a | 11.03 (fit, CPU) | 11.03 | no GPU | 446.1 | n/a | n/a |
| BiGRU | 2,843,654 | 15 (10) / 12 (7) / 12 (7) | 59 / 47 / 49 | 155 | 198 / 198 / 198 (238 reserved, max) | 1870 | 1.48 / 1.97 | 2.34 / 4.05 |
| Transformer | 5,241,862 | 22 (17) / 21 (16) / 18 (13) | 107 / 105 / 95 | 307 | 248 / 248 / 248 (560 reserved, max) | 2046 | 1.86 / 2.81 | 2.84 / 3.96 |

- **Hardware.**
  - GPU: NVIDIA GeForce RTX 3060 Laptop GPU, compute capability 8.6, 6,144 MiB per `nvidia-smi` (PyTorch reports 5,806 MiB), driver 595.112.07.
  - CPU and memory: 11th Gen Intel Core i7-11800H (16 logical CPUs), 30 GiB RAM.
- **Software.** Python 3.12.13, PyTorch 2.15.0+cu132 (CUDA runtime 13.2, cuDNN 9.26), SentencePiece 0.2.3, NumPy 2.5.5. The results files record every version.
- **Parameters.** All of them are trainable.
- **Training time.** Wall time of the training loop, including the Validation pass after every epoch; corpus loading and test scoring are left out. An epoch took 3.8–4.0 s on average for the BiGRU and 4.8–5.2 s for the Transformer (per-seed means; single epochs varied more: 3.3–5.1 s for the BiGRU and 4.7–7.5 s for the Transformer in the pilot). The six reported trainings took 7.7 minutes together.
- **Epochs.** Every reported run stopped early; none reached the 40-epoch cap. The best epochs were 7–10 for the BiGRU and 13–17 for the Transformer.
- **Peak VRAM.**
  - *Allocated* is `torch.cuda.max_memory_allocated`, the peak memory occupied by tensors. *Reserved* is `torch.cuda.max_memory_reserved`, the peak held by PyTorch's caching allocator.
  - Both counters are reset at the start of each seed and cover the whole training.
  - Neither includes the CUDA context.
- **Peak RSS.** The maximum resident memory of the whole process for one seed: corpus loading, PyTorch's CUDA libraries, training and scoring.
- **Latency.** Wall time to read one review end to end: preprocessing, tokenisation, the forward pass in float32 and the sigmoid. Each of 500 Validation texts (drawn with seed 134) is read alone, after 20 warm-up reads, with the seed-134 checkpoint.
  - The GPU figures include the transfer of the input and output.
  - The CPU figures use PyTorch's default 8 threads.
  - These are local figures, to set beside Jev's API latency in [Part B](#benchmark-test-results-2026-12-22).

#### Machine load when each run started and ended

| Model | Run | Load average (1 min), start → end | Other GPU processes, start → end (MiB) |
| --- | --- | ---: | ---: |
| BiGRU | seed 134 | 5.76 → 4.30 | 0 (0) → 0 (0) |
| BiGRU | seed 135 | 4.11 → 3.86 | 0 (0) → 0 (0) |
| BiGRU | seed 136 | 4.35 → 4.45 | 0 (0) → 0 (0) |
| BiGRU | latency | 4.45 → 6.02 | 0 (0) → 0 (0) |
| Transformer | seed 134 | 6.02 → 4.39 | 0 (0) → 0 (0) |
| Transformer | seed 135 | 4.39 → 4.20 | 0 (0) → 0 (0) |
| Transformer | seed 136 | 4.20 → 4.79 | 0 (0) → 0 (0) |
| Transformer | latency | 4.79 → 5.21 | 0 (0) → 0 (0) |

- **Snapshot contents.** Each snapshot records the load average and every GPU process with its memory, when a run started and when it ended. The latency rows cover the `report` step.
- **The CPU was busy; the GPU was not, at the snapshots.**
  - The 1-minute load average was 3.86–6.02 on 16 logical CPUs, because other sessions shared the laptop.
  - No other GPU process was running at any snapshot.
  - Snapshots are taken at the ends of a run, not throughout it, so load in between is not recorded.
  - The CPU-side timings (the CPU latency, and the data handling inside each epoch) were measured on a busy machine and may be slower than on an idle one.

## Determinism

- **Settings.**
  - Python, NumPy and PyTorch are seeded with the run's seed, and Train is shuffled by a generator seeded with it.
  - `torch.use_deterministic_algorithms(True)` is on, `cudnn.deterministic` is true and `cudnn.benchmark` is false. The mode makes each operation that has one use a deterministic algorithm, and makes any operation without one raise an error. None raised.
  - `CUBLAS_WORKSPACE_CONFIG=:4096:8` is set before CUDA starts. On CUDA 10.2 or later the deterministic mode raises on cuBLAS calls without this variable, and `:4096:8` is the value PyTorch's own test helper sets (`torch/testing/_internal/common_utils.py`).
  - The tokenizer trains on one thread from every Train text. Two trainings gave the same file byte for byte.
- **Evidence.** Seed 1 trained twice in one process gave bitwise-identical Validation probabilities for both models, FP16 training included. Each reported seed runs in its own process, so seed 1 was also trained in a fresh process. It matched the first run at every epoch, on training loss and Validation Macro-F1 to six decimals, and on its final Validation scores. Its probabilities were not compared bit by bit.
- **What is not reproduced exactly.**
  - *Wall times.* Two identical pilot runs of the BiGRU took 65 s and 75 s.
  - *GPU against CPU.* For the same checkpoint and texts, the probabilities differ by up to 0.0007 (BiGRU) and 0.0017 (Transformer) on the 500 latency texts. The cause was not investigated.
    - Every score in this file and the tuned thresholds come from the GPU.
    - The benchmark command predicts on the GPU when one is present.
  - *Other hardware or software.* The results hold for this GPU, driver, CUDA, cuDNN and PyTorch; other combinations were not tried.

## What 6 GB of VRAM did and did not limit

- **It did not constrain these settings.**
  - The peak tensor memory was 198 MiB for the BiGRU and 248 MiB for the Transformer, about 3–4% of the card.
  - The largest reserved peak was 560 MiB.
  - No seed ran out of memory, and none was rerun.
- **The batch size, model sizes and sequence length were fixed before any run,** and never adjusted to fit the card.
- **What the measurements do not show.** They do not show whether larger models, batches or sequence lengths would have scored better, although 6 GB would have held them. No such variant was trained, because the settings were fixed in advance.
- **Observed and measured, but not explained.** The Transformer's training loss kept falling while its Validation score stalled (see [Pilot](#pilot)). The measurements do not say how much of the gap to TF-IDF comes from the 11,302 Train rows, the architecture or the settings.

## Benchmark reading

Scored on 2026-12-22 on the frozen 299-review test ([labelling-protocol.md](labelling-protocol.md)) with the seed-134 checkpoints. The gate reading in #94's adoption rule is the primary one, as declared above. The comparison with Jev, with intervals, is in [Part B](#benchmark-test-results-2026-12-22).

| Model | Reading | Macro-F1 | English | MSA | Syrian | Micro-F1 | Neutral acc. (gold 47) | Brier | ECE |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| BiGRU | threshold 0.5 (primary) | 0.413 | 0.555 | 0.291 | 0.359 | 0.434 | 0.085 | 0.241 | 0.228 |
| BiGRU | tuned on Validation (secondary) | 0.418 | 0.545 | 0.297 | 0.382 | 0.440 | 0.064 | 0.241 | 0.228 |
| Transformer | tuned on Validation (primary) | 0.378 | 0.444 | 0.289 | 0.372 | 0.397 | 0.085 | 0.254 | 0.237 |
| Transformer | threshold 0.5 (secondary) | 0.360 | 0.440 | 0.292 | 0.329 | 0.380 | 0.106 | 0.254 | 0.237 |

- **Both models drop from the SemEval-2018 test,** most of all on Arabic. The BiGRU leads the Transformer overall; on Syrian the Transformer is slightly ahead (0.372 against 0.359).
- **Neither recognises neutral reviews:** each finds 4 of the 47 at its primary reading.
- **Length:** 10 of the 299 texts were longer than 128 pieces and were cut.

One command per model predicts the split and prints both readings, as aggregates only. It refuses a gold file whose sha256 differs from `ai-services/review-emotion/benchmark/manifest.json`:

```sh
.venv/bin/python -m review_emotion.scoring bigru --split test
.venv/bin/python -m review_emotion.scoring transformer --split test
```

Predictions go to `<data>/predictions/<model>-ekman6.<split>.jsonl`, never inside `<data>/benchmark/`.

## Reproduce

From `ai-services/review-emotion/`, after the corpus download and split in [data-and-splits.md](data-and-splits.md#reproduce):

```sh
.venv/bin/python -m review_emotion.scratch tokenizer
for model in bigru transformer; do
  for seed in 134 135 136; do .venv/bin/python -m review_emotion.scratch train "$model" --seed "$seed"; done
  .venv/bin/python -m review_emotion.scratch report "$model"
done
.venv/bin/python -m review_emotion.scratch tables
```

Run on this laptop with the same software, the metrics, epochs and thresholds should repeat exactly. The times, memory peaks and latencies will differ.

## Part B: Jev

After the [dev freeze](labelling-protocol.md#2-isolation-rules), run [the Jev commands](../../../ai-services/review-emotion/README.md#part-b-jev) in order. Each request sends the preprocessed text alone in `state.review` and the six frozen English questions with their true and false criteria to `jev-1.14.0`. Each Noul gives one probability. The HTTP response holds them under `answers` (the SDK calls the same mapping `nouls`), as the first live call showed.

The dev command tunes each threshold with the shared F1 grid search. Its dev scores describe calibration on those same items. The SemEval command uses those saved thresholds unchanged on the same Ekman test rows as the local models. The test command does the same on the frozen benchmark test and never tunes a threshold.

For self-consistency, the dev command asks twice about up to 30 confirmed edge reviews in ascending ID order. It reports the fraction of reviews with any decision change and the fraction of label decisions that change at the fitted thresholds. The frozen dev set has 10 edge reviews, so the check ran on those 10, a partial check against the 30-review target.

Latency p50 and p95 use the successful HTTP round trip for each first answer, excluding backoff and failed attempts. Cache hits reuse the original measurements. Cost per 1,000 reviews scales mean first-answer `usage.input_tokens` at $0.042 per million input tokens, with free output. The cumulative ledger includes repeats and retries. Each attempt reserves 65,536 tokens before sending. When usage is unknown the full reservation stays against the ceiling, separately from measured spend.

### Part B results (2026-12-15)

`jev-1.14.0`, dev frozen at gold sha256 `fae2f765…495e` with questions v1 (`69da0888…9f52`). Thresholds were tuned on dev: joy 0.20, sadness 0.15, anger 0.75, fear 0.50, disgust 0.15, surprise 0.75. Dev scores are therefore in-sample. SemEval uses the same thresholds unchanged.

| Set | n | Macro-F1 | Arabic | English | Micro-F1 | Brier | ECE |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Dev (in-sample) | 47 | 0.839 | 0.867 (MSA), 0.862 (Syrian) | 0.793 | 0.857 | 0.113 | 0.135 |
| SemEval-2018 test | 4,742 | 0.627 | 0.633 | 0.616 | 0.709 | 0.120 | 0.079 |

| F1 per emotion | joy | sadness | anger | fear | disgust | surprise |
| --- | --- | --- | --- | --- | --- | --- |
| SemEval-2018 test | 0.833 | 0.721 | 0.679 | 0.544 | 0.658 | 0.325 |

On the same SemEval test rows, the local models scored 0.622 (TF-IDF, tuned), 0.563 (BiGRU) and 0.536 (Transformer).

- **Self-consistency:** across the 10 dev edge reviews asked twice, no decision changed.
- **Latency** from this laptop: p50 486 ms and p95 1,492 ms on dev; p50 507 ms and p95 2,012 ms on SemEval. That p95 is above the plan's 1.5 s gate; the owner accepted it on 2026-12-15 as an unnoticeable half second, since the analysis runs on the queue.
- **Cost:** about 1,260 input tokens per review, or $0.053–0.056 per 1,000 reviews. The ledger for both runs holds $0.254 measured, plus $0.025 reserved for 9 attempts whose transport failed before usage was known. One further diagnostic call, made outside the ledger, used about 1,300 tokens.

### Benchmark test results (2026-12-22)

The test split was frozen at gold sha256 `7996fa89…2a6d` before any model read it, and the scoring code was committed before any model was scored on it. It holds 299 reviews: 100 English, 99 MSA and 100 Syrian. One MSA item was dropped before the freeze because its draft had been flagged but never edited.

Each model is scored once, at its declared reading: TF-IDF and the BiGRU at threshold 0.5, the Transformer at its Validation thresholds, Jev at its dev thresholds. No threshold changed after the freeze. The aggregate results are in `ai-services/review-emotion/results/benchmark-test.json` and `jev-test.json`; Jev's dev and SemEval readings are in `jev-dev.json` and `jev-semeval.json`. Intervals are 95% percentile bootstrap intervals from 1,000 resamples of the items with seed 134, with the same resamples for every model. The edge-case groups are small, so those rows are indications only.

| | TF-IDF | BiGRU | Transformer | Jev |
| --- | --- | --- | --- | --- |
| Macro-F1, all 299 | 0.307 [0.26, 0.35] | 0.413 [0.37, 0.46] | 0.378 [0.33, 0.42] | 0.795 [0.77, 0.82] |
| English (n=100) | 0.453 [0.35, 0.53] | 0.555 [0.48, 0.62] | 0.444 [0.35, 0.52] | 0.815 [0.77, 0.85] |
| MSA (n=99) | 0.195 [0.14, 0.24] | 0.291 [0.23, 0.36] | 0.289 [0.23, 0.34] | 0.806 [0.76, 0.84] |
| Syrian (n=100) | 0.203 [0.14, 0.26] | 0.359 [0.28, 0.44] | 0.372 [0.31, 0.43] | 0.768 [0.73, 0.81] |
| Code-mixing (n=24) | 0.260 [0.12, 0.39] | 0.317 [0.18, 0.43] | 0.395 [0.25, 0.49] | 0.742 [0.63, 0.81] |
| Sarcasm (n=23) | 0.183 [0.08, 0.25] | 0.353 [0.21, 0.44] | 0.344 [0.22, 0.45] | 0.662 [0.58, 0.82] |
| Star/text conflict (n=22) | 0.302 [0.18, 0.41] | 0.577 [0.37, 0.74] | 0.430 [0.24, 0.57] | 0.829 [0.74, 0.89] |
| Syrian negation (n=11) | 0.144 [0.05, 0.31] | 0.292 [0.10, 0.54] | 0.394 [0.15, 0.65] | 0.707 [0.47, 0.79] |

| F1 | TF-IDF | BiGRU | Transformer | Jev |
| --- | --- | --- | --- | --- |
| joy (gold 63) | 0.382 [0.25, 0.49] | 0.394 [0.29, 0.49] | 0.372 [0.28, 0.46] | 0.834 [0.77, 0.89] |
| sadness (gold 69) | 0.457 [0.36, 0.54] | 0.402 [0.31, 0.50] | 0.392 [0.31, 0.47] | 0.515 [0.44, 0.59] |
| anger (gold 90) | 0.515 [0.42, 0.60] | 0.521 [0.44, 0.59] | 0.496 [0.41, 0.57] | 0.935 [0.89, 0.97] |
| fear (gold 51) | 0.211 [0.07, 0.35] | 0.521 [0.39, 0.63] | 0.484 [0.35, 0.60] | 0.990 [0.97, 1.00] |
| disgust (gold 64) | 0.250 [0.12, 0.37] | 0.444 [0.35, 0.54] | 0.361 [0.25, 0.47] | 0.598 [0.52, 0.67] |
| surprise (gold 69) | 0.029 [0.00, 0.09] | 0.198 [0.09, 0.30] | 0.165 [0.06, 0.28] | 0.899 [0.84, 0.95] |

| Precision / recall | TF-IDF | BiGRU | Transformer | Jev |
| --- | --- | --- | --- | --- |
| joy | 0.654 / 0.270 | 0.377 / 0.413 | 0.283 / 0.540 | 0.716 / 1.000 |
| sadness | 0.365 / 0.609 | 0.327 / 0.522 | 0.273 / 0.696 | 0.347 / 1.000 |
| anger | 0.481 / 0.556 | 0.398 / 0.756 | 0.412 / 0.622 | 0.906 / 0.967 |
| fear | 1.000 / 0.118 | 0.556 / 0.490 | 0.550 / 0.431 | 0.981 / 1.000 |
| disgust | 0.625 / 0.156 | 0.367 / 0.562 | 0.379 / 0.344 | 0.427 / 1.000 |
| surprise | 1.000 / 0.014 | 0.409 / 0.130 | 0.438 / 0.101 | 0.899 / 0.899 |

| | TF-IDF | BiGRU | Transformer | Jev |
| --- | --- | --- | --- | --- |
| Micro-F1 | 0.374 | 0.434 | 0.397 | 0.747 |
| Subset accuracy | 0.184 | 0.147 | 0.094 | 0.368 |
| Hamming loss | 0.235 | 0.290 | 0.320 | 0.149 |
| Neutral accuracy (gold 47) | 0.447 | 0.085 | 0.085 | 0.681 |
| Neutral precision | 0.200 | 0.235 | 0.400 | 1.000 |
| Brier | 0.166 | 0.241 | 0.254 | 0.072 |
| ECE | 0.135 | 0.228 | 0.237 | 0.133 |

| Macro-F1 by drafting model (descriptive only) | TF-IDF | BiGRU | Transformer | Jev |
| --- | --- | --- | --- | --- |
| Claude Opus 5.5 (n=149) | 0.293 | 0.440 | 0.383 | 0.792 |
| Gemini 4 Neon (n=150) | 0.319 | 0.379 | 0.371 | 0.797 |

- **Secondary readings:** TF-IDF at its tuned thresholds scores 0.484 Macro-F1, above both from-scratch models. The BiGRU at tuned thresholds scores 0.418 and the Transformer at 0.5 scores 0.360.
- **Domain shift:** from the SemEval-2018 test to this one, Jev goes from 0.627 to 0.795, the BiGRU from 0.563 to 0.413 and the Transformer from 0.536 to 0.378.
- **Latency per review:** Jev p50 979 ms and p95 1,786 ms, over the network. The local models take under 5 ms at p95 ([Cost](#cost-on-this-laptop)).
- **Cost:** 391,204 input tokens, $0.016, or $0.055 per 1,000 reviews. All Jev runs in the ledger come to $0.271 measured plus $0.025 reserved, of a $5 ceiling.

### Adoption decision

The adoption rule was fixed in #94 before the experiment. The best from-scratch model on the test is the BiGRU, so both leads are measured against it. On Syrian alone the Transformer is slightly ahead of the BiGRU (0.372 against 0.359); Jev leads it there by 0.396, so the condition holds either way.

| Condition for adopting Jev | Measured | Met |
| --- | --- | --- |
| Leads the best from-scratch model by at least 0.10 overall | +0.382 [0.34, 0.43] | Yes |
| Leads it by at least 0.10 on Syrian | +0.408 [0.33, 0.49] | Yes |
| Macro-F1 of at least 0.70 | 0.795 | Yes |
| p95 latency of at most 1.5 s | 1.79 s | **No** |

**Jev is adopted, with the latency limit missed.** Read literally, the rule falls back to the local model when latency is not acceptable. The owner accepted a p95 of 2.01 s on 2026-12-15, before the test was scored, because the analysis runs on the queue and nobody waits for it. On 2026-12-22 the owner confirmed that this covers the 1.79 s measured here.

The local models are fast, cheap and private, and they fit easily in 6 GB of VRAM. Their weak benchmark scores are measured; the cause is not. They were trained on 11,302 tweets and comments, not on reviews, and no larger or pretrained local model was tried. Jev is a cloud API, so the analysis stops when the service or the network does.

### Limitation: the test labels for sadness and disgust are probably incomplete

Jev finds every gold sadness and disgust item, but its precision is only 0.347 and 0.427. Part of that may be missing labels rather than wrong answers. This check was made **after** the results were seen, and it changed no label, threshold or score.

| Share of reviews | Dev, intended | Dev, gold | Dev, Jev | Test, intended | Test, gold | Test, Jev |
| --- | --- | --- | --- | --- | --- | --- |
| sadness | 19% | 57% | 72% | 21% | 23% | 67% |
| disgust | 17% | 38% | 47% | 16% | 21% | 50% |

- The two sets were drafted from nearly the same quotas and labelled under the same guideline by the same annotator, yet the gold rate fell sharply on test while Jev's barely moved. Dev is small (47 items), and Jev's thresholds were tuned on it.
- On the 60 test items that two people labelled and the owner adjudicated, Jev's precision is 0.59 for sadness and 0.91 for disgust. On the 239 items labelled by annotator A alone it is 0.28 and 0.30. The 60 were chosen to hold more positives, which raises precision by itself, so the gap cannot be read as label error alone.
- If labels are missing, every model's scores on these two emotions are affected, not only Jev's.
- Whatever the cause, Jev marks sadness on two of every three reviews at the frozen thresholds, so that badge will appear often in the dashboards.

### Error examples

These ten reviews come from the **dev** set, which was used to tune Jev's thresholds, so they show kinds of error and are not test evidence. The texts are language-model drafts edited by a person, kept as written except for spacing. No test item is quoted anywhere. The explanations are readings of the text, not measured causes.

**1. English, store rating**

> My seasonal gift basket arrived on Tuesday afternoon in a regular brown cardboard box. Can I request a gift receipt at checkout next time?

| Gold | TF-IDF | BiGRU | Transformer | Jev |
| --- | --- | --- | --- | --- |
| neutral | neutral | surprise | joy | sadness |

The text only states facts and asks a question. Jev gives sadness a probability of 0.37, under one half but over its low cut of 0.15; the BiGRU and the Transformer each add an emotion with no words to support it.

**2. English, product review**

> I was really caught off guard by how heavy the glass holders in the Ramadan candle set were. From the photos I thought they'd be little votives, not full-sized jars. Even the spiced amber scent was nothing like I'd imagined.

| Gold | TF-IDF | BiGRU | Transformer | Jev |
| --- | --- | --- | --- | --- |
| joy, surprise | neutral | joy | joy, anger, disgust | sadness, surprise |

The writer is surprised by the size. Annotator A also read mild satisfaction; Jev read a letdown instead ("nothing like I'd imagined"). The text supports either reading.

**3. English, product review**

> I couldn't believe what I was looking at when I opened the box. Half the candles had melted into each other, the gold patterns smeared into one waxy lump. I'd ordered the set for our first iftar with the whole family and was really looking forward to lighting them on the table. Now they're just sitting in a drawer. Such a shame, it was meant to be the centrepiece.

| Gold | TF-IDF | BiGRU | Transformer | Jev |
| --- | --- | --- | --- | --- |
| sadness, anger, disgust, surprise | sadness, anger | sadness, anger, disgust | neutral | sadness, disgust, surprise |

Jev finds the shame and the shock but not the anger, which the writer implies and never names. Jev's anger cut is high (0.75). The Transformer finds nothing.

**4. MSA, store rating, star/text conflict**

<blockquote dir="rtl">وصل طلب التعليقة الجدارية دون فاتورة ورقية أو رسالة تأكيد إلكترونية توثق عملية التسليم. أخشى ألا يقبل طلب الاستبدال أو استرداد المبلغ إن احتجت إليه لاحقاً بسبب غياب التوثيق. بصراحة أشعر بالقلق من تكرار هذا الأمر في أي طلب قادم من المتجر.</blockquote>

| Gold | TF-IDF | BiGRU | Transformer | Jev |
| --- | --- | --- | --- | --- |
| fear | anger | anger, disgust | anger | sadness, fear |

The writer names worry twice («أخشى»، «أشعر بالقلق»), and only Jev reads it. All three local models answer anger, and Jev adds sadness.

**5. MSA, product review, sarcasm**

<blockquote dir="rtl">ما شاء الله على الإتقان! آثار الغراء ظاهرة حول الصدف من كل جهة، ورائحة الدهان تفوح من الخشب. تحفة فنية فعلاً، لا تصلح إلا لرف المخزن.</blockquote>

| Gold | TF-IDF | BiGRU | Transformer | Jev |
| --- | --- | --- | --- | --- |
| sadness, anger, disgust, surprise | sadness, anger | sadness, anger | joy | sadness, anger, disgust |

Sarcastic praise. The Transformer takes «ما شاء الله على الإتقان» literally and answers joy. Jev reads the complaint and misses only surprise.

**6. MSA, store rating**

<blockquote dir="rtl">تجربة ممتازة من البداية إلى النهاية. تواصل معي المتجر لتأكيد الطلب خلال دقائق، ووصل الصندوق الخشبي مغلفاً بعناية. أعجبتني اللمسة التي قمتم باضافتها بطاقة الشكر المكتوبة بخط اليد. بعض التفاصيل كهذه تبدو صغيرة ولكنها تترك اثرا كبيرا جدا شكراً على اهتمامكم، سأطلب منكم مرة أخرى بالتأكيد.</blockquote>

| Gold | TF-IDF | BiGRU | Transformer | Jev |
| --- | --- | --- | --- | --- |
| joy, surprise | neutral | anger, disgust | sadness, anger | joy |

Plain praise with thanks. The BiGRU and the Transformer answer only negative emotions, and TF-IDF answers none. Jev finds the joy and misses the surprise.

**7. Syrian, store rating, Syrian negation**

<blockquote dir="rtl">والله ما توقعت يطلع تغليف طقم شموع رمضان بهالمنظر! عنجد انصدمت بس فتحت الكيس. الكرتونة مو نضيفة أبداً، مجعلكة جعلكة وعليها بقع وسخ، واللف كلو بلا ذوق. شي بقرف، حسيت حالي مستلمة شي من الشارع مو من محل. لهلق مو مصدقة كيف بعتولي طرد بهالمنظر.</blockquote>

| Gold | TF-IDF | BiGRU | Transformer | Jev |
| --- | --- | --- | --- | --- |
| sadness, anger, disgust | sadness, anger | sadness, anger, disgust | sadness, anger | sadness, anger, disgust, surprise |

Jev adds surprise, which gold lacks although the writer says «ما توقعت» and «انصدمت». This looks like a gap in the label rather than a model error.

**8. Syrian, product review**

<blockquote dir="rtl">سلة الهدايا عالطبيعة شكلها بشع ورخيص بطريقة بتقرف. الشبر لونو باهت ومبهدل والقش طالع منو خيوط، وريحة الرطوبة بتسد النفس. حتى القطع اللي جوا شكلها تقليد والدهان عليها سيئ وبيلزق بالإيد. عنجد السلة بتلعي النفس، مستحيل حطها قدام ضيوفي.</blockquote>

| Gold | TF-IDF | BiGRU | Transformer | Jev |
| --- | --- | --- | --- | --- |
| sadness, anger, disgust | anger | anger, fear | sadness, anger, fear | sadness, disgust |

Strong disgust in dialect. The BiGRU and the Transformer add fear and miss the disgust, and TF-IDF finds only anger. Jev finds disgust and sadness and misses the implied anger.

**9. Syrian, product review**

<blockquote dir="rtl">عنجد تفاجأت قديش التعليقة الجدارية طالعة كبيرة وتقيلة عالطبيعة!</blockquote>

| Gold | TF-IDF | BiGRU | Transformer | Jev |
| --- | --- | --- | --- | --- |
| joy, surprise | neutral | joy | joy, anger, disgust | joy, sadness, disgust, surprise |

One short exclamation. Jev finds joy and surprise, then adds sadness and disgust with no words to support them. Sadness (0.44) passes only because its cut is 0.15; disgust (0.66) would pass a cut of 0.5 too.

**10. Syrian, product review**

<blockquote dir="rtl">خايفة يطلع الدهان مع أول غسلة، حدا جرّبها بالمي؟</blockquote>

| Gold | TF-IDF | BiGRU | Transformer | Jev |
| --- | --- | --- | --- | --- |
| fear | neutral | fear | sadness | sadness, fear |

The first word, «خايفة», names the fear. Jev and the BiGRU read it, the Transformer answers sadness and TF-IDF finds nothing. Jev adds sadness.

## References

- Cho, K., et al. (2014). Learning Phrase Representations using RNN Encoder–Decoder for Statistical Machine Translation. *Proceedings of EMNLP 2014*.
- Kudo, T., & Richardson, J. (2018). SentencePiece: A simple and language independent subword tokenizer and detokenizer for Neural Text Processing. *Proceedings of EMNLP 2018: System Demonstrations*.
- Sennrich, R., Haddow, B., & Birch, A. (2016). Neural Machine Translation of Rare Words with Subword Units. *Proceedings of ACL 2016*.
- Vaswani, A., et al. (2017). Attention Is All You Need. *Advances in Neural Information Processing Systems 30*.
- Xiong, R., et al. (2020). On Layer Normalization in the Transformer Architecture. *Proceedings of ICML 2020*.
- Paszke, A., et al. (2019). PyTorch: An Imperative Style, High-Performance Deep Learning Library. *Advances in Neural Information Processing Systems 32*.

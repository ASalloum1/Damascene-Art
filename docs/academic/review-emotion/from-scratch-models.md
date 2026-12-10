# From-scratch models: BiGRU and compact Transformer

The two local models of decision #94 §4, both trained from fully random weights on the laptop's GPU:

- **Experiment 1:** a BiGRU with pooling.
- **Experiment 2:** a compact Transformer encoder.

This file records their tokenizer, architectures, hyperparameters and seeds, the hardware, training time, memory and latency, and their results next to the [TF-IDF baseline](baseline-tfidf.md). It covers the local-model part of items 2–5 and 7 of the report list in #94 §7. The benchmark reading is added after the gold set is frozen (see the last section).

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

Training uses mixed precision FP16: `torch.autocast` with float16 and a `GradScaler`. Inference, including every score in this file and the latency figures, runs in float32. That way the GPU and the CPU give the same probabilities, and thresholds tuned on GPU predictions stay valid for any later prediction.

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
- **Determinism.** Training seed 1 twice in the same process gave bitwise-identical Validation probabilities for both models, with torch's deterministic mode on and no operation falling back to a warning.

## Results

Pending: the reported runs (seeds 134, 135 and 136) follow the commit that fixed the settings above.

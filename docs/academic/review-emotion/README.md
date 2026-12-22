# Review emotion analysis: research documentation (#134)

This folder holds the English research write-up of spec #134, which compares models that read which of Ekman's six emotions a product review or store rating expresses. It is written to be lifted into the AIU graduation report (chapters 2, 3, 5, 6 and 7). Decision #94 is the approved plan, and its §7 lists the eight report items. The experiment code is in `ai-services/review-emotion/`.

| File | Contents | #94 §7 items |
| --- | --- | --- |
| [data-and-splits.md](data-and-splits.md) | Public training corpora, the label mapping to Ekman's six, the GoEmotions sample, the Train/Validation split, preprocessing, limitations | 1 |
| [baseline-tfidf.md](baseline-tfidf.md) | The TF-IDF baseline: setup, the shared metric definitions, results on the SemEval-2018 test, cost | 2–5 (baseline part) |
| [annotation-guideline.md](annotation-guideline.md) | How each emotion is labelled in the benchmark; also the source of Jev's six questions | 1 |
| [labelling-protocol.md](labelling-protocol.md) | The benchmark (299 test and 47 dev reviews): drafting, editing, blind labelling, freeze order, agreement (Cohen's κ) | 1 |
| [from-scratch-models.md](from-scratch-models.md) | The BiGRU and compact Transformer trained from random weights: tokenizer, architectures, hyperparameters and seeds, the pre-declared gate reading, results next to TF-IDF, training time, VRAM, RAM and latency. Part B: Jev, the four-model benchmark test, the adoption decision, the label limitation and the error examples | 2–7 |
| [integration.md](integration.md) | How the adopted model runs inside the application: storage, data flow, outages and the review screens | 8 |

Rules that hold throughout:

- **Almost no text in the repository.** Corpus and benchmark text stays outside it, in `REVIEW_EMOTION_DATA_DIR`. The one exception, by the owner's decision of 2026-12-22, is the ten dev reviews quoted as error examples; no test item and no corpus text is quoted. The repository holds code, sha256 values, ID-only manifests and aggregate results.
- **Quoted text is kept as written.** Arabic and Syrian examples quoted in the report stay untranslated (#94 §7).

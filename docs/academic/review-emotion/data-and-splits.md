# Training data and splits

This section covers the public corpora the local models learn from, how their labels map to Ekman's six emotions, the GoEmotions sample and the Train/Validation split. It is item 1 of the eight report items in decision #94 §7. The evaluation benchmark (299 frozen test reviews from 300 slots) is described in [labelling-protocol.md](labelling-protocol.md).

Code: `ai-services/review-emotion/review_emotion/` (`corpora.py`, `ekman.py`, `splits.py`, `text.py`). Committed artifacts: `ai-services/review-emotion/splits/manifest.json` (IDs only) and `splits/label-stats.json` (aggregate counts).

## Sources

No corpus text is in the repository. The SemEval-2018 terms say "Do not redistribute the data.", so the repository holds the download code, the pinned sha256 values, the ID-only split manifest and aggregate counts. GoEmotions is handled the same way. Every read checks the file's sha256 against the pinned value and refuses a file that differs.

| Corpus | Source pinned | sha256 | Rows used |
| --- | --- | --- | --- |
| SemEval-2018 Task 1, subtask E-c (Mohammad et al., 2018), Arabic and English | Official zip `SemEval2018-Task1-all-data.zip` from saifmohammad.com | `8979a6ca…640eb` | Arabic train 2,278, dev 585, test 1,518; English train 6,838, dev 886, test 3,259 |
| GoEmotions (Demszky et al., 2020), "simplified" release | `goemotions/data/{train,dev,test}.tsv`, `emotions.txt`, `ekman_mapping.json` at google-research commit `2adf640a` (2020-05-01) | one per file, in `corpora.py` | train 43,410 (the only split sampled) |

SemEval-2018 E-c labels each tweet with any of 11 emotions; a tweet with none is "neutral or no emotion". The Arabic tweets carry no dialect tag, and the task paper's list of Arabic annotator countries does not include Syria.

GoEmotions labels Reddit comments with 27 emotions plus `neutral`. The TSVs and the official Ekman mapping were added in the same commit, and no later commit changed them. Their row counts (43,410 / 5,426 / 5,427) match the "simplified" configuration on Hugging Face; the contents were not compared row by row. Plain TSV files can be parsed and checked without extra libraries.

**BRIGHTER (SemEval-2025 Task 11) was considered and not used.** Its Arabic part covers only Algerian and Moroccan Arabic: no Syrian or Levantine dialect and no Modern Standard Arabic. Its task rules also restrict the data to research purposes.

## From the original labels to Ekman's six

The stored corpora keep every original label: 11 for SemEval-2018 E-c, 27 plus neutral for GoEmotions. Mapping them to Ekman's six is a code step, `review_emotion.ekman.collapse`. The same function serves the SemEval-2018 train, dev and test files and GoEmotions.

SemEval-2018 E-c rule (owner decision, 2026-12-10):

| E-c label | Ekman emotion |
| --- | --- |
| anger, disgust, fear, joy, sadness, surprise | the same emotion |
| love, optimism | joy |
| pessimism | sadness |
| trust, anticipation | dropped |

- A row that had labels and lost all of them to the rule (only `trust` and/or `anticipation`) is removed, since annotators did see an emotion in it.
- A row with no label in the original data stays as a neutral example.
- The rule follows GoEmotions' published mapping, which also puts `love` and `optimism` under `joy`. The E-c annotation paper reports that love–joy, love–optimism, optimism–joy and pessimism–sadness co-occur in more than half of the cases (Mohammad & Kiritchenko, 2018, §4). No published work was found that collapses E-c to Ekman's six.

| Split | Rows | Removed (newly empty) | Kept | Neutral kept |
| --- | ---: | ---: | ---: | ---: |
| Arabic train | 2,278 | 10 | 2,268 | 15 |
| Arabic dev | 585 | 3 | 582 | 2 |
| Arabic test | 1,518 | 14 | 1,504 | 8 |
| English train | 6,838 | 74 | 6,764 | 204 |
| English dev | 886 | 6 | 880 | 14 |
| English test | 3,259 | 21 | 3,238 | 75 |

The removed IDs are listed in the manifest under `removed_newly_empty`. The test rows go through the same rule for the domain-shift reading, so the six-emotion SemEval-2018 test has 4,742 rows. The supplementary 11-label reading uses all 4,777.

GoEmotions uses its official `ekman_mapping.json`, which maps all 27 emotions to one of the six. A row labelled only `neutral` becomes all zeros. A row labelled both `neutral` and an emotion, meaning at least two raters chose each, contradicts the rule that neutral means no emotion. These 1,396 rows are left out; 42,014 rows remain.

## GoEmotions sample

Decision #94 §4 adds a balanced English sample from GoEmotions, so that English does not swamp Arabic. The protocol also makes it the main source of neutral examples.

**Stratum:** each row goes to the rarest Ekman emotion it carries, or to `neutral`. Rarity is measured on the 42,014 rows, from fear (699) and disgust (764) up to joy (16,803). A multi-emotion row (2,459 rows) therefore counts toward its scarcest emotion.

**Cap: at most 400 rows per stratum**, drawn at random within the stratum with seed 134.

| Stratum | Rows available | Sampled |
| --- | ---: | ---: |
| joy | 15,216 | 400 |
| neutral | 12,823 | 400 |
| surprise | 4,833 | 400 |
| anger | 4,645 | 400 |
| sadness | 3,046 | 400 |
| disgust | 752 | 400 |
| fear | 699 | 400 |

Why 400:

- **It fills every stratum equally.** 400 is below the smallest stratum (fear, 699 rows), so all seven strata are the same size.
- **It holds the GoEmotions sample to the size of the Arabic data.** The sample has 2,800 rows, against 2,850 Arabic SemEval rows after the collapse. SemEval English alone is already 2.7 times Arabic (7,644 against 2,850), so a larger sample would widen the gap further.
- **The result is still English-heavy.** The pooled data is 10,444 English rows to 2,850 Arabic rows, a ratio of 3.7.

## Train/Validation split

The pool has three parts. The SemEval-2018 test never enters it.

| Part | Rows |
| --- | ---: |
| SemEval-2018 E-c Arabic train + dev, after the collapse | 2,850 |
| SemEval-2018 E-c English train + dev, after the collapse | 7,644 |
| GoEmotions sample | 2,800 |

The split is stratified 85/15 with seed 134 (`splits.stratified_split`):

- **Stratum.** The stratum is the corpus together with the row's exact combination of emotions, for example `semeval-ar, joy+sadness`.
  - A combination with fewer than 20 rows in its corpus falls back to the corpus together with the row's rarest emotion, measured over the whole pool.
  - Neutral rows form their own stratum.
- **Assignment.** Within each stratum, IDs are sorted, shuffled with the seeded generator, and the first round(0.15 × n) go to Validation.
- **Reproducibility.** The result depends only on the corpora, the seed and the rule, not on file order.

| Corpus | Train | Validation | Validation share |
| --- | ---: | ---: | ---: |
| SemEval-2018 Arabic | 2,424 | 426 | 14.9% |
| SemEval-2018 English | 6,497 | 1,147 | 15.0% |
| GoEmotions sample | 2,381 | 419 | 15.0% |
| All | 11,302 | 1,992 | 15.0% |

Positive examples per emotion (from `splits/label-stats.json`):

| Group | n | joy | sadness | anger | fear | disgust | surprise | neutral | multi-label |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Train, Arabic | 2,424 | 949 | 1,103 | 947 | 413 | 458 | 51 | 14 | 1,129 |
| Train, English (SemEval) | 6,497 | 2,927 | 2,180 | 2,435 | 1,155 | 2,481 | 337 | 185 | 3,588 |
| Train, GoEmotions | 2,381 | 524 | 374 | 470 | 338 | 347 | 392 | 340 | 384 |
| Train, all | 11,302 | 4,400 | 3,657 | 3,852 | 1,906 | 3,286 | 780 | 539 | 5,101 |
| Validation, Arabic | 426 | 165 | 191 | 167 | 72 | 81 | 9 | 3 | 197 |
| Validation, English (SemEval) | 1,147 | 518 | 378 | 424 | 208 | 440 | 59 | 33 | 633 |
| Validation, GoEmotions | 419 | 89 | 68 | 80 | 62 | 60 | 69 | 60 | 67 |
| Validation, all | 1,992 | 772 | 637 | 671 | 342 | 581 | 137 | 96 | 897 |
| SemEval-2018 test, Arabic | 1,504 | 551 | 715 | 609 | 295 | 316 | 38 | 8 | 743 |
| SemEval-2018 test, English | 3,238 | 1,669 | 1,049 | 1,101 | 485 | 1,099 | 170 | 75 | 1,695 |
| SemEval-2018 test, all | 4,742 | 2,220 | 1,764 | 1,710 | 780 | 1,415 | 208 | 83 | 2,438 |

**Overlap check (2026-12-10).** Texts were compared after the normalisation below, lowercasing and collapsing whitespace:

- no Validation text also appears in Train;
- no SemEval-2018 test text appears in the pool;
- Train holds 4 repeated texts, left as they are.

## Text preprocessing

Every text passes through `review_emotion.text.normalize` before a model reads it (#94 §4):

- alef forms (أ إ آ ٱ) become ا;
- teh marbuta ة becomes ه;
- alef maqsura ى becomes ي;
- tatweel (ـ) is removed.

English text is left unchanged here. The TF-IDF baseline lowercases after this step.

## Limitations

- **Neutral examples are scarce, especially in Arabic.** Neutral is 4.8% of Train (539 rows); Arabic has 14 in Train and 3 in Validation. The benchmark targets 15–20% neutral, so a model trained on this pool has seen few neutral texts, and almost none in Arabic. No LLM-made training data is added to close the gap (owner decision).
- **Arabic surprise is rare:** 51 Train and 9 Validation positives.
- **No Syrian dialect.** The Arabic training data are tweets with no dialect tag, and the annotator pool did not include Syria.
- **The non-Ekman labels are noisy.** The labels merged into joy and sadness are among the least reliable in E-c. In the annotation paper's Table 10 (English), Fleiss' κ is 0.21 for love, 0.18 for optimism and 0.08 for pessimism.

## Reproduce

From `ai-services/review-emotion/` with the experiment venv:

```sh
.venv/bin/python -m review_emotion.corpora download   # into $REVIEW_EMOTION_DATA_DIR/corpora, sha256-checked
.venv/bin/python -m review_emotion.splits make        # rewrites splits/manifest.json and splits/label-stats.json
git diff --exit-code splits/                          # the committed split is reproduced exactly
```

## References

- Mohammad, S., Bravo-Marquez, F., Salameh, M., & Kiritchenko, S. (2018). SemEval-2018 Task 1: Affect in Tweets. *Proceedings of SemEval-2018*. https://aclanthology.org/S18-1001/
- Mohammad, S., & Kiritchenko, S. (2018). Understanding Emotions: A Dataset of Tweets to Study Interactions between Affect Categories. *LREC 2018*. https://aclanthology.org/L18-1030/
- Demszky, D., Movshovitz-Attias, D., Ko, J., Cowen, A., Nemade, G., & Ravi, S. (2020). GoEmotions: A Dataset of Fine-Grained Emotions. *ACL 2020*. https://aclanthology.org/2020.acl-main.372/
- Muhammad, S. H., et al. (2025). BRIGHTER: BRIdging the Gap in Human-Annotated Textual Emotion Recognition Datasets for 28 Languages. *ACL 2025*. https://aclanthology.org/2025.acl-long.436/

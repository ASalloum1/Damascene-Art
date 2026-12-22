# Labelling protocol for the review-emotion benchmark

This is the order of operations that builds the evaluation benchmark of spec #134 (plan #94 §5; owner decisions on #120): a pilot, a dev set of 48 slots and a test set of 300, each drafted by two language models, edited and labelled by people, then frozen. The frozen sets hold 47 dev and 299 test reviews: one item was dropped from each before its freeze. It also states the isolation rules, how the generators are chosen and recorded, and the quotas.

- **Guideline:** [annotation-guideline.md](annotation-guideline.md), with the six questions from [`questions.json`](../../../ai-services/review-emotion/benchmark/questions.json).
- **Tools:** the `review_emotion.benchmark` package, the offline labelling page [`labeling/index.html`](../../../ai-services/review-emotion/labeling/index.html) the owner's offline edge-case check page [`labeling/edge-check.html`](../../../ai-services/review-emotion/labeling/edge-check.html) and adjudication page [`labeling/adjudicate.html`](../../../ai-services/review-emotion/labeling/adjudicate.html), all in `ai-services/review-emotion/`.
- **Records:** [`manifest.json`](../../../ai-services/review-emotion/benchmark/manifest.json) and [`guideline-changelog.md`](../../../ai-services/review-emotion/benchmark/guideline-changelog.md), the only benchmark files that are committed.

The result is described in the report as a *Human-Verified Synthetic Domain Benchmark* (#94 §5): language-model drafts, edited and labelled by people.

## 1. Files

Benchmark files live outside the repository in `REVIEW_EMOTION_DATA_DIR` (default `~/.local/share/damascene-art/review-emotion`), under `benchmark/<split>/` for `pilot`, `dev` and `test`. Commands run from `ai-services/review-emotion` with the experiment venv (`.venv/bin/python -m ...`).

| File | Written by | Who may see it |
| --- | --- | --- |
| `slots.jsonl` | `quota` | Scripts. Holds stars, intended emotions, edge cases and the generator. |
| `slots.<generator>.jsonl` | `quota` | That generator's agent, and scripts. |
| `prompt.md` | `prompt build` | Both generator agents (identical for both). |
| `generators.json` | `prompt record` | Scripts; copied into the manifest at the freeze. |
| `drafts.<generator>.jsonl` | the generator agent | Scripts; the editor sees the text in the edit pass, without the generator's name. |
| `items.jsonl` | `drafts merge` | The edit and labelling page (it shows the text only). |
| `edited.jsonl` | the page, edit mode | The labelling page (text only). |
| `labels.A.jsonl`, `labels.B.jsonl` | the page, labelling mode | Scripts. Never the other annotator. |
| `sample.json`, `items.B.jsonl` | `agreement sample` | `items.B.jsonl` goes to annotator B; `sample.json` stays with scripts. |
| `agreement.json` | `agreement report` | Aggregates only; safe to share. |
| `adjudication.jsonl` | `agreement adjudication`, then the owner | The owner, after both label files are in. |
| `adjudication.sheet.jsonl` | `agreement adjudication` | The owner only, in the adjudication page. Never the editor or an annotator. |
| `edge-check.sheet.jsonl` | `edgecheck build` | The owner only, in the edge-check page, after A's labels (dev) or the adjudication (test). Never the editor or an annotator. |
| `edge-check.jsonl` | the edge-check page | Scripts; `freeze` reads it. |
| `gold.jsonl` | `freeze` | Scripts. Dev gold also goes to the #121 agents; test gold goes to the scoring script only. |
| `pilot/sheet.jsonl`, `pilot/.blind-key.json`, `pilot/ratings.jsonl` | `pilot blind`, the page's pilot mode | The owner sees the sheet only; the key stays hidden until `pilot reveal`. |
| `prompts/syrian-fewshot.md`, `prompts/syrian-fewshot.source.json` | a separate agent (owner decision 12) | The prompt builder. Never committed, never placed in dev or test. |

Schemas follow the #120 protocol note: a **slot** has `id, split, language, source, stars, intended, edge_cases, generator, product_context`; an **item** has `id, split, language, source, text`; **labels** have `id, annotator, labels, unclear, note, labelled_at`; **gold** has `id, split, language, source, stars, text, labels, edge_cases, generator`, where `edge_cases` keeps only the intended cases the owner saw come through (section 7). This protocol adds:

- **edited item:** an item plus `flags` (`not_realistic`, `edge_case_missing`) and `note`;
- **pilot sheet line:** `id` (P01 to P20), `language`, `text`; **rating:** `id`, `rating` (`usable`, `usable_after_edits`, `unusable`), `note`;
- **sample:** `{"seed", "per_language", "selected_from": "intended labels", "ids"}`;
- **adjudication line:** `id`, `disagree` (the emotions A and B answered differently), `A`, `B`, `final` (six 0/1, prefilled with A), `decided`, `adjudicator`, `note`;
- **edge-check sheet line:** `id`, `text` (the edited text), `edge_cases` (the slot's intended cases), `stars` only when `star_text_conflict` is among them, and `item_hash` (sha256 of exactly those fields); one line per item with at least one intended case, nothing else;
- **edge-check line:** `id`, `item_hash` (copied unchanged from the sheet line), `checks` (each intended case: `true` when it came through in the text, `false` when it did not), `note`;
- **generator record:** `model_id, executed_model, route, route_version, thinking_level, date, prompt_file, prompt_sha256, composed_prompt_sha256, fewshot_sha256, fewshot_source`.

## 2. Isolation rules

1. **Generators write to files.** Each generator agent reads only the composed prompt and its own slots, writes its drafts straight to `drafts.<generator>.jsonl`, runs the validator and replies with counts and the sha256 only. It never prints or quotes a text ([generator brief](../../../ai-services/review-emotion/benchmark/prompts/generator-agent-brief.md)).
2. **No agent opens test items.** The orchestrator and every agent never open, read or print anything under `benchmark/test/` except a generator's own two input files. Every script prints counts, shares and hashes, never a review text and never an id next to a text.
3. **Labellers see the text only.** The page refuses any file that carries stars, intended emotions, edge cases, the generator, a product hint or labels, and keeps only the id, language and text of each item (plus split, source, flags and note in edit mode). It never shows the source, the language stratum or the generator. The intended edge cases reach only the owner, who is not an annotator, through the separate edge-check page, and only once labelling (dev) or adjudication (test) is done; that page refuses any field beyond the id, text, edge cases and stars.
4. **Independent annotators.** A and B never see each other's labels and do not discuss items until both files are submitted and their sha256 values are recorded (`sha256sum labels.A.jsonl labels.B.jsonl`). Annotator A labels the whole set; B labels the 60-item sample in a different order.
5. **Freeze before test.** The guideline and the questions are frozen with the dev set before anyone (the owner, the editor, either annotator or any agent) opens a test item. Every command that writes or reads the test split (`quota`, `prompt build`/`record`, `drafts validate`/`merge`, `agreement`, `edgecheck`, `freeze`) refuses to run until the dev freeze record is in the manifest. It also refuses after a change to either file that the change log does not list by its new sha256.
6. **#121 sees dev only.** Jev tuning and the #121 agents get the dev gold file only. Test results come from part A's scoring script, which checks the gold file's sha256 against the manifest and prints aggregate metrics.
7. **Few-shot sentences stay out.** The real Syrian sentences in the prompt come from a public corpus, live only in the data folder, and are never committed, quoted or placed in dev or test.

## 3. Quotas

`python -m review_emotion.benchmark.quota --split <split> --dry-run` prints these tables without writing anything. The sheet is constructed, not sampled: fixed counts per language, with the seed (default 134) choosing only stars within the fitting range, product hints, which slots carry an edge case, and the order before ids are numbered, so an id reveals nothing about its slot.

| | Pilot | Dev | Test |
| --- | --- | --- | --- |
| Slots | 20 (Syrian only) | 48 (16 per language) | 300 (100 per language) |
| Per language and source | 10 + 10 | 8 + 8 | 50 + 50 |
| Per generator | the same 10 slots each | half of every language and source cell (4) | half of every language and source cell (25) |
| Neutral | 4 (20%) | 9 (19%) | 51 (17%) |
| Multi-label | 6 (30%) | 12 (25%) | 81 (27%) |
| Positives per emotion | 2 to 6 | 8 to 10 | 49 to 62 (at least 16 per language) |
| Sarcasm | 2 | 3 | 24 |
| Syrian negation (Syrian only) | 4 | 2 | 12 |
| Code-mixing | 2 | 3 | 24 |
| Star/text conflict | 2 | 3 | 24 |

Design rules the tests check:

- each emotion has at least 45 positive test slots in total and at least 12 per language;
- neutral is 15–20% and multi-label 25–30%, overall and per language;
- `syrian_negation` appears in Syrian slots only;
- sarcasm and star/text conflict slots always carry at least one emotion;
- stars fit the intended emotions (joy alone or with surprise: 4–5; negative emotions: 1–2; fear alone: 2–3; surprise alone or neutral: 3–4; mixed joy and negative: 2–4), except under `star_text_conflict`, where a joyful slot gets 1–2 stars and a negative one 4–5;
- product hints come from the real catalogue in `backend/database/seeders/CatalogSeeder.php`. A store rating's hint names what the rated order contained; its text is about the service.

`--syrian-generator <model>` gives the whole Syrian stratum to one generator when the pilot ends that way. The other strata keep the half-and-half split. `quota` refuses to overwrite a different sheet unless `--replace` is given, and refuses even then once drafts, items or edited files exist in that folder.

## 4. Order of operations

### 4.0 Before the pilot

1. Create the experiment venv as the README says.
2. Optional, owner decision 12: an agent places real Syrian-dialect sentences from a public Levantine corpus in `$REVIEW_EMOTION_DATA_DIR/prompts/syrian-fewshot.md`, with `syrian-fewshot.source.json` (`citation`, `terms`, `sha256` of the sentences file). Without that file the prompt is composed without examples, and the pilot decides whether that is good enough.

### 4.1 Pilot

1. `quota --split pilot` writes 10 Syrian slots per generator, the same 10 for each.
2. `prompt build --split pilot` composes `pilot/prompt.md` and prints its sha256.
3. The orchestrator sends the [generator brief](../../../ai-services/review-emotion/benchmark/prompts/generator-agent-brief.md) to each generator on its fixed route. Each replies with counts and a sha256.
4. `prompt record --split pilot --generator <model> --route ... --route-version ... --executed-model ... --thinking ...` for each generator. The thinking level, executed model and route version recorded here are the ones every later run must use; `prompt record` refuses different values.
5. `pilot blind` writes `pilot/sheet.jsonl` (20 drafts, shuffled, anonymous ids P01 to P20) and the hidden key.
6. The owner opens `labeling/index.html`, chooses **pilot rating**, loads `sheet.jsonl`, rates each draft usable, usable after edits or unusable with a note, and saves the export as `pilot/ratings.jsonl`.
7. `pilot reveal` prints the counts per generator once every draft is rated. **Decision rule (owner decision 6):** if the owner rates one model unusable, the other writes the whole Syrian stratum. `pilot reveal --record --syrian-writer both|<model>` stores the counts and the decision in the manifest.
8. If the Gemini route fails at the pilot, stop and tell the owner; never switch routes.

Pilot drafts are never part of dev or test.

### 4.2 Dev

1. `quota --split dev`, adding `--syrian-generator <model>` if the pilot chose one writer. If the dev sheet was written before that decision, add `--replace` as well: it rewrites the sheet only while no drafts, items or edited files depend on it.
2. `prompt build --split dev`, the generator agents, `drafts validate` (run by each agent), then `prompt record` for each generator.
3. `drafts merge --split dev` writes `items.jsonl`.
4. **Edit pass.** The editor, a person the owner chose, opens the page in **edit** mode, loads `items.jsonl`, corrects wording so each text reads like a real customer, and flags a draft that is not realistic or whose special case did not come through. A flagged draft must be rewritten in the same pass, or redrafted and merged again; the freeze refuses a flagged draft whose text did not change. Save the export as `dev/edited.jsonl`.
5. **Labelling.** Annotator A, a person the owner chose, opens the page in **labelling** mode, loads `edited.jsonl`, answers the six questions for every item, ticks unclear with a note where the guideline does not settle an item, and saves the export as `dev/labels.A.jsonl`. Autosave in the browser is a convenience; the export is the record, and the page can resume from it.
6. **Edge-case check.** `edgecheck build --split dev` refuses until A has labelled every item, then writes `dev/edge-check.sheet.jsonl` and prints the items per edge case. The owner opens `labeling/edge-check.html`, loads the sheet, and for each intended case on each item answers «ظهرت في النص» or «لم تظهر», with an optional note; the stars appear only for a star/text conflict. Save the export as `dev/edge-check.jsonl`.
7. **Guideline review.** The owner reviews the guideline and the questions, with annotator A's notes and unclear ticks, and revises them from what the dev set showed. Regenerate the page's copy with `python -m review_emotion.benchmark.questions --write-js`, and note each version in the change log.
8. `freeze --split dev` writes `dev/gold.jsonl` and the dev record: hashes of every input (the edge-check sheet and result included), the guideline and questions hashes, the generator records and the edge-check counts. **From here the guideline and the questions are frozen.** Commit `manifest.json` and the change log.
9. Hand `dev/gold.jsonl` to #121 for Jev tuning and threshold calibration.

### 4.3 Test

1. `quota --split test` (with the pilot's `--syrian-generator` if any), `prompt build --split test`, the generator agents, `prompt record`, `drafts merge --split test`.
2. The edit pass on the test items, by the dev annotator A, as on dev, saved as `test/edited.jsonl`.
3. Annotator A, the same person, labels all 300 test items, saved as `test/labels.A.jsonl`.
4. `agreement sample` picks 60 items, 20 per language, from the **generator's intended labels** (never A's), so every emotion has at least 4 positives and there are at least 3 neutral items in each language, with seed 134. It writes `items.B.jsonl` in a fresh order.
5. Annotator B labels `items.B.jsonl` with the page and the guideline, without contact with A, and returns `labels.B.jsonl`. Record both files' sha256 before any discussion.
6. `agreement report` prints and saves the agreement statistics (section 6) on the labels before adjudication.
7. `agreement adjudication` writes `adjudication.jsonl` (each disagreeing item, undecided) and `adjudication.sheet.jsonl` (the same items with their edited text and both label sets, never the intended labels). The owner loads the sheet in `labeling/adjudicate.html`, picks the final answer for each disputed emotion (agreed emotions keep the shared answer), and exports `adjudication.jsonl` with `final`, `decided: true` and `adjudicator`, which replaces the undecided file. Both raw label files are kept.
8. **Edge-case check.** Only after every adjudication line is decided, so knowing an item's intended case cannot sway the adjudication: `edgecheck build --split test` (it refuses before that), then the owner checks `test/edge-check.sheet.jsonl` in `labeling/edge-check.html` as on dev and saves `test/edge-check.jsonl`.
9. `freeze --split test` writes `test/gold.jsonl`: annotator A's labels, with the adjudicated labels on the disagreeing sample items, and the edge cases the owner confirmed. It records the sample, agreement, adjudication and edge-check hashes and counts. Commit `manifest.json`.

## 5. Generators: choice and records

- **Two writers (owner decision 6):** Claude Opus 5.5 (`claude-opus-5-5`) through a T3 `delegate_task` child on the `claudeAgent` provider, and Gemini 4 Neon (`gemini-4-neon`) through a T3 `delegate_task` child on the `antigravity` provider. Each writes half of every language and source cell of dev and test, from the same quota sheet and the same prompt ([`draft-v1.md`](../../../ai-services/review-emotion/benchmark/prompts/draft-v1.md)), unless the pilot hands the Syrian stratum to one of them.
- **Recorded per split and generator** (`prompt record`, copied into the manifest at the freeze): model id, the executed model T3 reports, route and route version, thinking level, date, the committed prompt's sha256, the composed prompt's sha256, and the few-shot file's sha256 and citation (never its sentences).
- **Recorded per item:** the generator, in the slot and in gold, hidden from both annotators.
- **Reported:** Macro-F1 per generator, as a descriptive breakdown only ([results](from-scratch-models.md#benchmark-test-results-2026-12-22)). The report names both generators and their routes.

## 6. Agreement

Reported on the 60-item sample, on labels before adjudication:

- Cohen's kappa for each emotion and for neutral (all six no), with raw agreement and the positives each annotator marked;
- the mean kappa over the emotions where it is defined, stating how many it covers; a label nobody marked is "undefined (no positives)";
- bootstrap 95% intervals: 1,000 resamples of items with seed 134, ignoring undefined resamples;
- Krippendorff's alpha with MASI distance over the whole label sets (two neutral answers count as agreement).

Per-emotion kappa on emotion data is usually 0.2–0.5 (SemEval-2018 E-c, GoEmotions); values below 0.67 are reported as they are.

**Result on test (2026-12-20):** mean kappa 0.72, 95% interval [0.66, 0.77], over all six emotions; Krippendorff's alpha with MASI 0.57. Per emotion: joy 1.00, sadness 0.42, anger 0.83, fear 1.00, disgust 0.47, surprise 0.58, neutral 0.93. The annotators disagreed on 34 of the 60 items, mostly because B marked sadness, disgust or surprise where A did not. The owner adjudicated all 34 and changed A's labels on 27.

## 7. What `unclear` and edit flags do

- **Unclear** never blocks a freeze. The annotator answers all six questions anyway; gold keeps those answers, and the manifest records how many items A marked unclear. On test, an unclear item in the sample goes through agreement and adjudication like any other.
- **Edit flags** record why the editor changed a draft. Their counts per generator go into the manifest as a descriptive measure of draft quality. A flag on a draft whose text is unchanged blocks the freeze until the item is edited or dropped.
- **Edge-case checks** decide gold's `edge_cases`: a case the owner marked «لم تظهر» is dropped from that item's edge cases; the item stays in gold with its labels unchanged. The manifest's split record gets `edge_check` (per case: `intended`, `came_through`, `not`) and the sha256 of the sheet and the result. When any item has an intended case, the freeze refuses a missing result, one that does not cover exactly those items and every intended case on each with true or false, a result line whose `item_hash` is missing or does not match the item's current text and cases, and a sheet whose text no longer matches `edited.jsonl`. After a text changes, rebuild the sheet with `edgecheck build --replace` and recheck only the changed items: the page keeps the saved answers whose `item_hash` still matches and starts the changed items afresh. `edgecheck build` refuses to overwrite an existing sheet or result without `--replace`, keeps the owner's result when it rewrites the sheet, and refuses once the split is frozen.

## 8. Changes after the dev freeze

A frozen split never changes: `freeze` refuses to run twice. A guideline or questions change after the dev freeze gets a change-log line with its date, reason and the new file's full sha256, is never used to re-tune Jev, and lets the test commands run again only once that line exists. The test freeze records the hashes in force at that time, so the report can show both.

## 9. Limitations to state in the report

- Two coders, not the three or more Krippendorff recommends. Both are people the owner chose; neither wrote the guideline or the questions. Annotator A also did the edit pass on dev and on test, so A had read and changed each text before labelling it.
- The test labels for sadness and disgust are probably incomplete on the 239 items that only annotator A labelled; the figures are in [from-scratch-models.md](from-scratch-models.md#limitation-the-test-labels-for-sadness-and-disgust-are-probably-incomplete).
- Edge cases in gold rest on one judge: the owner, who knew the intended case while checking. The check comes after labelling (dev) and after adjudication (test), so it cannot sway the labels, but there is no agreement measure for it. The owner also reviewed the guideline after the dev set, with annotator A's notes.
- The agreement sample is chosen by intended labels to cover every emotion, so it holds more multi-label and edge-case items than the full set.
- The items are language-model drafts edited by people: a human-verified synthetic benchmark, not organic reviews.
- Syrian few-shot sentences came from one public corpus, cited in the manifest, and shaped the drafts' register.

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

(Filled by #120, part A.)

## Evaluation benchmark and labelling protocol

The 300-review test set and the 48-review dev set are drafted by two language models, edited and labelled by people, then frozen. The order of operations, the isolation rules and the quotas are in [`labelling-protocol.md`](../../docs/academic/review-emotion/labelling-protocol.md); the labelling rules are in [`annotation-guideline.md`](../../docs/academic/review-emotion/annotation-guideline.md).

Committed here: the six questions ([`benchmark/questions.json`](benchmark/questions.json)), the drafting prompt and the generator brief ([`benchmark/prompts/`](benchmark/prompts/)), the guideline change log and [`benchmark/manifest.json`](benchmark/manifest.json), which records each frozen split's hashes. Drafts, items, labels and gold stay in `$REVIEW_EMOTION_DATA_DIR/benchmark/<split>/`. Every command prints counts and hashes, never review text, and every test-split command refuses to run before the dev freeze.

| Step | Command (`.venv/bin/python -m review_emotion.benchmark.<module>`) |
| --- | --- |
| Quota sheet | `quota --split pilot\|dev\|test [--syrian-generator MODEL] [--dry-run] [--replace]` |
| Generation prompt and run record | `prompt build --split SPLIT`, `prompt record --split SPLIT --generator MODEL ...` |
| Draft checks and merge | `drafts validate --split SPLIT --generator MODEL`, `drafts merge --split SPLIT` |
| Blind pilot | `pilot blind`, `pilot reveal [--record --syrian-writer both\|MODEL]` |
| Second labeller and agreement | `agreement sample`, `agreement report`, `agreement adjudication` |
| Gold freeze | `freeze --split dev\|test` |
| Labelling page's copy of the questions | `questions --write-js` |

Editing, labelling and pilot rating happen in [`labeling/index.html`](labeling/index.html), a page opened straight from disk with no server. It loads an items file through a file picker, shows one review text at a time, and refuses any file that carries hidden fields such as stars, intended emotions, edge cases or the generator.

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

(Filled by #120, part B.)

"""Bilingual SentencePiece BPE tokenizer, trained from scratch on the Train split only (#94 §4).

Both from-scratch models read text through it. Training and encoding apply the shared preprocessing
(`text.preprocess`) and then collapse whitespace runs to one space; SentencePiece's own normalisation
is switched off (`identity`), so the tokenizer adds no text change beyond the preprocessing every
#134 model shares. The model file lives under `<data>/models/`, never in the repository: it is built
from SemEval-2018 text, which may not be redistributed. Rationale for the settings is in
docs/academic/review-emotion/from-scratch-models.md.
"""

import hashlib
import io
from collections.abc import Iterable, Sequence
from pathlib import Path

import sentencepiece as spm

from review_emotion.text import preprocess

VOCAB_SIZE = 8000
PAD_ID, UNK_ID = 0, 1
MODEL_FILE = f"models/spm-bpe{VOCAB_SIZE}-ekman6.model"  # under <data>
TRAINER_OPTIONS = {
    "model_type": "bpe",
    "character_coverage": 1.0,  # Arabic and English both have small alphabets; keep every Train character
    "byte_fallback": True,  # a character never seen in Train becomes UTF-8 byte pieces, not <unk>
    "normalization_rule_name": "identity",  # no NFKC or other change beyond the shared preprocessing
    "pad_id": PAD_ID,
    "unk_id": UNK_ID,
    "bos_id": -1,
    "eos_id": -1,
    "input_sentence_size": 0,  # read every Train text, no sampling
    "num_threads": 1,
}


def prepare(text: str) -> str:
    """The shared preprocessing, then whitespace runs (newlines included) collapsed to one space."""
    return " ".join(preprocess(text).split())


def train_tokenizer(texts: Iterable[str], path: Path, vocab_size: int = VOCAB_SIZE) -> None:
    """Train on `texts` in memory and write `path` (the model) and the matching `.vocab` beside it."""
    model = io.BytesIO()
    spm.SentencePieceTrainer.train(
        sentence_iterator=(line for line in map(prepare, texts) if line),
        model_writer=model,
        vocab_size=vocab_size,
        minloglevel=2,
        **TRAINER_OPTIONS,
    )
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(model.getvalue())
    processor = spm.SentencePieceProcessor(model_proto=model.getvalue())
    path.with_suffix(".vocab").write_text(
        "".join(f"{processor.id_to_piece(i)}\t{processor.get_score(i)}\n" for i in range(processor.get_piece_size())),
        encoding="utf-8",
    )


class Tokenizer:
    """A trained tokenizer: `encode` gives piece ids, cut to `max_len`, never empty."""

    def __init__(self, model_bytes: bytes):
        self._processor = spm.SentencePieceProcessor(model_proto=model_bytes)
        self.model_bytes = model_bytes
        self.sha256 = hashlib.sha256(model_bytes).hexdigest()

    @classmethod
    def load(cls, path: Path) -> "Tokenizer":
        return cls(Path(path).read_bytes())

    @property
    def vocab_size(self) -> int:
        return self._processor.get_piece_size()

    @property
    def unk_id(self) -> int:
        return self._processor.unk_id()

    def encode(self, texts: Sequence[str], max_len: int) -> list[list[int]]:
        """Piece ids per text: the first `max_len` pieces; a text with no pieces becomes [unk]."""
        rows = self._processor.encode([prepare(text) for text in texts], out_type=int)
        return [row[:max_len] or [UNK_ID] for row in rows]

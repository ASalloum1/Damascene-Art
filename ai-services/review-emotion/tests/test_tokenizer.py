"""The bilingual SentencePiece BPE tokenizer trained from scratch on Train (#94 §4). Synthetic text only."""

import pytest

pytest.importorskip("sentencepiece")

from review_emotion.tokenizer import PAD_ID, Tokenizer, train_tokenizer  # noqa: E402

# Byte fallback alone takes 256 pieces; this is about the most the synthetic sentences support.
VOCAB = 340
SENTENCES = [
    f"{word} {tail} {i}"
    for i in range(40)
    for word, tail in (
        ("سعيدة جدا بالطلبية", "شكرا"),
        ("المنتج رائع والتغليف ممتاز", "على الوقت"),
        ("I am so happy with this order", "thanks"),
        ("the parcel arrived late and broken", "angry"),
        ("خايف ما يوصل الطلب", "بكرا"),
    )
]


@pytest.fixture(autouse=True)
def isolated(tmp_path, monkeypatch):
    monkeypatch.setenv("REVIEW_EMOTION_DATA_DIR", str(tmp_path / "data"))


@pytest.fixture(scope="module")
def tokenizer(tmp_path_factory):
    path = tmp_path_factory.mktemp("models") / "spm.model"
    train_tokenizer(SENTENCES, path, vocab_size=VOCAB)
    return Tokenizer.load(path)


def test_tokenizer_turns_each_text_into_piece_ids(tokenizer):
    ids = tokenizer.encode(["I am so happy", "سعيدة جدا"], max_len=64)

    assert len(ids) == 2
    assert all(len(row) > 0 and all(isinstance(i, int) and i != PAD_ID for i in row) for row in ids)


def test_tokenizer_applies_the_shared_preprocessing(tokenizer):
    plain, variants = tokenizer.encode(["سعيدة جدا", "سعيده جدا"], max_len=64), tokenizer.encode(
        ["سعـيـدة جدا", "SAD ParCel"], max_len=64
    )

    assert plain[0] == plain[1] == variants[0]
    assert variants[1] == tokenizer.encode(["sad parcel"], max_len=64)[0]


def test_tokenizer_cuts_long_texts_to_the_maximum_length(tokenizer):
    ids = tokenizer.encode(["happy " * 500], max_len=16)

    assert len(ids[0]) == 16


def test_tokenizer_never_returns_an_empty_sequence(tokenizer):
    ids = tokenizer.encode(["", "   \n\t "], max_len=8)

    assert all(len(row) == 1 for row in ids)


def test_tokenizer_spells_unseen_characters_out_in_bytes_instead_of_unknown(tokenizer):
    ids = tokenizer.encode(["😡 ✈"], max_len=64)[0]

    assert tokenizer.unk_id not in ids


def test_tokenizer_training_is_repeatable(tmp_path):
    first, second = tmp_path / "a.model", tmp_path / "b.model"

    train_tokenizer(SENTENCES, first, vocab_size=VOCAB)
    train_tokenizer(SENTENCES, second, vocab_size=VOCAB)

    assert first.read_bytes() == second.read_bytes()


def test_tokenizer_training_writes_only_the_requested_files(tmp_path, monkeypatch):
    monkeypatch.chdir(tmp_path)
    target = tmp_path / "models" / "spm.model"

    train_tokenizer(SENTENCES, target, vocab_size=VOCAB)

    assert sorted(p.name for p in tmp_path.rglob("*") if p.is_file()) == ["spm.model", "spm.vocab"]

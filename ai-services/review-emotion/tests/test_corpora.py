"""Corpus download and loading: pinned files, sha256 checks, original labels kept."""

import hashlib
import io
import zipfile

import pytest

from review_emotion import corpora

SEMEVAL_HEADER = (
    "ID\tTweet\tanger\tanticipation\tdisgust\tfear\tjoy\tlove\toptimism\tpessimism\tsadness\tsurprise\ttrust"
)


@pytest.fixture(autouse=True)
def isolated_data_dir(tmp_path, monkeypatch):
    monkeypatch.setenv("REVIEW_EMOTION_DATA_DIR", str(tmp_path / "data"))


def sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def semeval_zip(tmp_path, members: dict[str, str]) -> tuple:
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w") as archive:
        for name, text in members.items():
            archive.writestr(name, text.encode("utf-8"))
    path = tmp_path / "SemEval2018-Task1-all-data.zip"
    path.write_bytes(buffer.getvalue())
    return path, sha256(buffer.getvalue())


AR_TRAIN = "SemEval2018-Task1-all-data/Arabic/E-c/2018-E-c-Ar-train.txt"
EN_TEST = "SemEval2018-Task1-all-data/English/E-c/2018-E-c-En-test-gold.txt"


def test_data_dir_defaults_to_the_shared_folder(monkeypatch, tmp_path):
    monkeypatch.delenv("REVIEW_EMOTION_DATA_DIR")
    monkeypatch.setenv("HOME", str(tmp_path))
    assert corpora.data_dir() == tmp_path / ".local/share/damascene-art/review-emotion"


def test_data_dir_follows_the_environment(tmp_path):
    assert corpora.data_dir() == tmp_path / "data"


def test_semeval_rows_keep_all_eleven_original_labels(tmp_path):
    body = SEMEVAL_HEADER + "\r\n" + "2018-Ar-001\tنص\t0\t1\t0\t0\t0\t1\t0\t0\t0\t0\t1\r\n"
    path, digest = semeval_zip(tmp_path, {AR_TRAIN: body})

    rows = corpora.load_semeval(path, "ar", "train", sha256=digest)

    assert rows == [{
        "id": "2018-Ar-001",
        "text": "نص",
        "language": "ar",
        "labels": {
            "anger": 0, "anticipation": 1, "disgust": 0, "fear": 0, "joy": 0, "love": 1,
            "optimism": 0, "pessimism": 0, "sadness": 0, "surprise": 0, "trust": 1,
        },
    }]


def test_semeval_reads_the_test_gold_file_and_ignores_macos_resource_forks(tmp_path):
    real = SEMEVAL_HEADER + "\n" + "2018-En-1\tline still one tweet\t1\t0\t0\t0\t0\t0\t0\t0\t0\t0\t0\n"
    decoy = SEMEVAL_HEADER + "\n" + "decoy\tx\t0\t0\t0\t0\t0\t0\t0\t0\t0\t0\t0\n"
    path, digest = semeval_zip(tmp_path, {
        "__MACOSX/SemEval2018-Task1-all-data/English/E-c/._2018-E-c-En-test-gold.txt": decoy,
        EN_TEST: real,
    })

    rows = corpora.load_semeval(path, "en", "test", sha256=digest)

    assert [row["id"] for row in rows] == ["2018-En-1"]
    assert rows[0]["text"] == "line still one tweet"
    assert rows[0]["labels"]["anger"] == 1


def test_semeval_zip_with_a_different_hash_is_refused(tmp_path):
    path, _ = semeval_zip(tmp_path, {AR_TRAIN: SEMEVAL_HEADER + "\n"})
    with pytest.raises(corpora.CorpusError, match="sha256"):
        corpora.load_semeval(path, "ar", "train", sha256="0" * 64)


def test_semeval_file_with_an_unexpected_header_is_refused(tmp_path):
    path, digest = semeval_zip(tmp_path, {AR_TRAIN: "ID\tTweet\tanger\n"})
    with pytest.raises(corpora.CorpusError, match="header"):
        corpora.load_semeval(path, "ar", "train", sha256=digest)


def write_goemotions(folder, train_tsv: str):
    folder.mkdir(parents=True)
    files = {
        "emotions.txt": "admiration\namusement\nneutral\n",
        "train.tsv": train_tsv,
        "ekman_mapping.json": '{"joy": ["admiration", "amusement"]}',
    }
    hashes = {}
    for name, text in files.items():
        (folder / name).write_text(text, encoding="utf-8")
        hashes[name] = sha256(text.encode("utf-8"))
    return hashes


def test_goemotions_rows_keep_label_names_including_neutral(tmp_path):
    folder = tmp_path / "goemotions"
    hashes = write_goemotions(folder, 'He said "fine"\t0,1\tabc1\nok\t2\tabc2\n')

    rows = corpora.load_goemotions(folder, "train", hashes=hashes)

    assert rows == [
        {"id": "abc1", "text": 'He said "fine"', "language": "en", "labels": ["admiration", "amusement"]},
        {"id": "abc2", "text": "ok", "language": "en", "labels": ["neutral"]},
    ]
    assert corpora.load_goemotions_mapping(folder, hashes=hashes) == {"joy": ["admiration", "amusement"]}


def test_goemotions_file_with_a_different_hash_is_refused(tmp_path):
    folder = tmp_path / "goemotions"
    hashes = write_goemotions(folder, "x\t0\tid1\n")
    hashes["train.tsv"] = "0" * 64
    with pytest.raises(corpora.CorpusError, match="sha256"):
        corpora.load_goemotions(folder, "train", hashes=hashes)


def test_fetch_downloads_and_verifies(tmp_path):
    source = tmp_path / "remote.bin"
    source.write_bytes(b"payload")
    dest = tmp_path / "data" / "corpora" / "file.bin"

    corpora.fetch(source.as_uri(), dest, sha256(b"payload"))

    assert dest.read_bytes() == b"payload"


def test_fetch_keeps_nothing_when_the_download_has_the_wrong_hash(tmp_path):
    source = tmp_path / "remote.bin"
    source.write_bytes(b"tampered")
    dest = tmp_path / "data" / "corpora" / "file.bin"

    with pytest.raises(corpora.CorpusError, match="sha256"):
        corpora.fetch(source.as_uri(), dest, sha256(b"payload"))

    assert not dest.exists()
    assert list(dest.parent.iterdir()) == []


def test_fetch_skips_a_file_already_present_with_the_right_hash(tmp_path):
    dest = tmp_path / "file.bin"
    dest.write_bytes(b"payload")

    corpora.fetch((tmp_path / "missing").as_uri(), dest, sha256(b"payload"))

    assert dest.read_bytes() == b"payload"


def test_pinned_downloads_are_the_official_files():
    urls = {item.url for item in corpora.DOWNLOADS}
    assert "https://saifmohammad.com/WebDocs/AIT-2018/AIT2018-DATA/SemEval2018-Task1-all-data.zip" in urls
    pinned = "2adf640a14f11025ae5a9d0ec493b78530d276d3"
    goemotions = [item for item in corpora.DOWNLOADS if "goemotions" in item.url]
    assert {item.url.rsplit("/", 1)[1] for item in goemotions} == {
        "train.tsv", "dev.tsv", "test.tsv", "emotions.txt", "ekman_mapping.json",
    }
    assert all(pinned in item.url for item in goemotions)
    assert all(len(item.sha256) == 64 for item in corpora.DOWNLOADS)

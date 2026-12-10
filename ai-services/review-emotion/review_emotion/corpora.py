"""Download and load the public training corpora, keeping their original labels.

Files live under `<data>/corpora/` (see `data_dir`) and are checked against the sha256 pinned here
before every read. Corpus text never enters the repository: the SemEval-2018 terms say "Do not
redistribute the data."

    python -m review_emotion.corpora download
"""

import argparse
import hashlib
import json
import os
import sys
import urllib.request
import zipfile
from dataclasses import dataclass
from io import BytesIO
from pathlib import Path

SEMEVAL_LABELS: tuple[str, ...] = (
    "anger", "anticipation", "disgust", "fear", "joy", "love",
    "optimism", "pessimism", "sadness", "surprise", "trust",
)
SEMEVAL_URL = "https://saifmohammad.com/WebDocs/AIT-2018/AIT2018-DATA/SemEval2018-Task1-all-data.zip"
SEMEVAL_SHA256 = "8979a6ca0bd259ef375a44d812fd434efa799c66bc377e25cda599aa767640eb"
SEMEVAL_ZIP = "semeval2018/SemEval2018-Task1-all-data.zip"
_SEMEVAL_FILES = {"ar": ("Arabic", "Ar"), "en": ("English", "En")}
_SEMEVAL_SPLITS = {"train": "train", "dev": "dev", "test": "test-gold"}

# GoEmotions' official files at the single commit that added them and the Ekman mapping
# (google-research/google-research, 2020-05-01). The TSVs are the "simplified" release:
# 43,410 / 5,426 / 5,427 rows.
GOEMOTIONS_COMMIT = "2adf640a14f11025ae5a9d0ec493b78530d276d3"
GOEMOTIONS_BASE = (
    f"https://raw.githubusercontent.com/google-research/google-research/{GOEMOTIONS_COMMIT}/goemotions/data"
)
GOEMOTIONS_SHA256 = {
    "train.tsv": "1c254a142be5c00e80d819b9ae1bbd36d94b2eeb8f4b1271846508d57e57d9c5",
    "dev.tsv": "575489c079c9de1097062a01738f998590d6b7ead66dd1c9fd1d2ba01fd8bc62",
    "test.tsv": "0587b2dd8b27b97352adbfc3fb083d46005c8946657fdc2b1ca8b1cc7f1f8be4",
    "emotions.txt": "45c3ef86782d2a4d7fedcd6d8c111aa0d0e94720689bd164fac94fefb4495a89",
    "ekman_mapping.json": "d6b1fea382917c1685c42e1324a0344106be9390f52a3850ce032656d103a328",
}
GOEMOTIONS_DIR = "goemotions"


class CorpusError(RuntimeError):
    """A corpus file is missing, altered or not in the expected format."""


@dataclass(frozen=True)
class Download:
    url: str
    path: str  # relative to <data>/corpora
    sha256: str


DOWNLOADS: tuple[Download, ...] = (
    Download(SEMEVAL_URL, SEMEVAL_ZIP, SEMEVAL_SHA256),
    *(
        Download(f"{GOEMOTIONS_BASE}/{name}", f"{GOEMOTIONS_DIR}/{name}", digest)
        for name, digest in GOEMOTIONS_SHA256.items()
    ),
)


def data_dir() -> Path:
    """`REVIEW_EMOTION_DATA_DIR`, default `~/.local/share/damascene-art/review-emotion`."""
    configured = os.environ.get("REVIEW_EMOTION_DATA_DIR")
    if configured:
        return Path(configured).expanduser()
    return Path.home() / ".local/share/damascene-art/review-emotion"


def corpora_dir(root: Path | None = None) -> Path:
    return (root or data_dir()) / "corpora"


def _sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def _verified_bytes(path: Path, expected: str) -> bytes:
    if not path.is_file():
        raise CorpusError(f"_verified_bytes: {path} is missing; run `python -m review_emotion.corpora download`")
    data = path.read_bytes()
    if _sha256(data) != expected:
        raise CorpusError(f"_verified_bytes: sha256 of {path.name} does not match the pinned value")
    return data


def fetch(url: str, dest: Path, sha256: str) -> None:
    """Download `url` to `dest` unless a file with the pinned hash is already there."""
    if dest.is_file() and _sha256(dest.read_bytes()) == sha256:
        return
    dest.parent.mkdir(parents=True, exist_ok=True)
    partial = dest.with_name(dest.name + ".part")
    try:
        with urllib.request.urlopen(url, timeout=120) as response:  # noqa: S310 (pinned https URLs)
            partial.write_bytes(response.read())
        if _sha256(partial.read_bytes()) != sha256:
            raise CorpusError(f"fetch: sha256 of the download from {url} does not match the pinned value")
        partial.replace(dest)
    finally:
        partial.unlink(missing_ok=True)


def download_all(root: Path | None = None) -> None:
    target = corpora_dir(root)
    for item in DOWNLOADS:
        fetch(item.url, target / item.path, item.sha256)


def _lines(data: bytes) -> list[str]:
    # Split on "\n" only: str.splitlines would also break tweets at U+2028 and similar.
    return [line.rstrip("\r") for line in data.decode("utf-8").split("\n") if line.rstrip("\r")]


def load_semeval(zip_path: Path, language: str, split: str, sha256: str = SEMEVAL_SHA256) -> list[dict]:
    """Rows of SemEval-2018 E-c for `language` ("ar"/"en") and `split` ("train"/"dev"/"test").

    Each row: {"id", "text", "language", "labels": {the 11 original labels: 0/1}}.
    """
    folder, code = _SEMEVAL_FILES[language]
    member = f"SemEval2018-Task1-all-data/{folder}/E-c/2018-E-c-{code}-{_SEMEVAL_SPLITS[split]}.txt"
    with zipfile.ZipFile(BytesIO(_verified_bytes(Path(zip_path), sha256))) as archive:
        # Exact member lookup: macOS `__MACOSX/._*` resource forks are never read.
        data = archive.read(member)
    lines = _lines(data)
    if not lines or lines[0].split("\t") != ["ID", "Tweet", *SEMEVAL_LABELS]:
        raise CorpusError(f"load_semeval: unexpected header in {member}")
    rows = []
    for number, line in enumerate(lines[1:], start=2):
        fields = line.split("\t")
        if len(fields) != 2 + len(SEMEVAL_LABELS) or any(v not in ("0", "1") for v in fields[2:]):
            raise CorpusError(f"load_semeval: malformed line {number} in {member}")
        rows.append({
            "id": fields[0],
            "text": fields[1],
            "language": language,
            "labels": {name: int(value) for name, value in zip(SEMEVAL_LABELS, fields[2:])},
        })
    return rows


def load_goemotions(folder: Path, split: str, hashes: dict[str, str] = GOEMOTIONS_SHA256) -> list[dict]:
    """Rows of GoEmotions ("simplified") for `split` ("train"/"dev"/"test").

    Each row: {"id", "text", "language": "en", "labels": [original label names, "neutral" included]}.
    """
    folder = Path(folder)
    names = _lines(_verified_bytes(folder / "emotions.txt", hashes["emotions.txt"]))
    file_name = f"{split}.tsv"
    rows = []
    for number, line in enumerate(_lines(_verified_bytes(folder / file_name, hashes[file_name])), start=1):
        fields = line.split("\t")
        if len(fields) != 3:
            raise CorpusError(f"load_goemotions: malformed line {number} in {file_name}")
        text, ids, row_id = fields
        rows.append({
            "id": row_id,
            "text": text,
            "language": "en",
            "labels": [names[int(i)] for i in ids.split(",")],
        })
    return rows


def load_goemotions_mapping(folder: Path, hashes: dict[str, str] = GOEMOTIONS_SHA256) -> dict[str, list[str]]:
    """GoEmotions' official Ekman mapping (Ekman group -> GoEmotions labels)."""
    return json.loads(_verified_bytes(Path(folder) / "ekman_mapping.json", hashes["ekman_mapping.json"]))


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="python -m review_emotion.corpora")
    parser.add_argument("command", choices=["download"])
    parser.parse_args(argv)
    download_all()
    print(f"corpora verified in {corpora_dir()}")
    return 0


if __name__ == "__main__":
    sys.exit(main())

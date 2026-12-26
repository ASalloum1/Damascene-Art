"""The folder of stars for a lost middle: the worker gets it only when it can be used."""
import hashlib
import json
import logging

import pytest

from tests.conftest import picture


@pytest.fixture
def stars(tmp_path):
    folder = tmp_path / "stars"
    folder.mkdir()
    (folder / "star.png").write_bytes(picture())
    (folder / "wood.png").write_bytes(picture())
    unit = {"file": "star.png", "sha": hashlib.sha256(picture()).hexdigest(), "fold": 4, "points": 8,
            "outline": [[0, 32], [32, 0], [63, 32], [32, 63]]}
    (folder / "index.json").write_text(json.dumps([unit]))
    return folder


def without_its_outline(folder):
    units = json.loads((folder / "index.json").read_text())
    del units[0]["outline"]
    (folder / "index.json").write_text(json.dumps(units))


def given(start, caplog, **settings):
    """What the worker is told, and what the service says about the folder at its start."""
    with caplog.at_level(logging.WARNING), start(**settings) as service:
        assert service.finished(service.started())["code"] == "ready"
        folder = service.seen()["env"].get("MOSAIC_ORNAMENTS_DIR")
    return folder, [line for line in caplog.messages if "MOSAIC_ORNAMENTS_DIR" in line]


def test_the_worker_gets_the_folder(start, caplog, stars):
    assert given(start, caplog, MOSAIC_ORNAMENTS_DIR=stars) == (str(stars), [])


@pytest.mark.parametrize("folder", [None, "", "nowhere"])
def test_without_the_folder_the_service_works_and_says_so_once(start, caplog, tmp_path, folder):
    settings = {} if folder is None else {"MOSAIC_ORNAMENTS_DIR": folder and tmp_path / folder}
    told, lines = given(start, caplog, **settings)
    assert told is None
    assert len(lines) == 1


@pytest.mark.parametrize("spoil", [
    lambda folder: (folder / "star.png").write_bytes(b"another picture"),
    lambda folder: (folder / "star.png").unlink(),
    lambda folder: (folder / "index.json").write_text("not JSON"),
    lambda folder: (folder / "index.json").write_text("[]"),
    without_its_outline,
    lambda folder: (folder / "wood.png").unlink(),
])
def test_a_spoiled_folder_is_not_used(start, caplog, stars, spoil):
    spoil(stars)
    told, lines = given(start, caplog, MOSAIC_ORNAMENTS_DIR=stars)
    assert told is None
    assert len(lines) == 1


def test_a_folder_spoiled_later_is_not_used_either(start, caplog, stars):
    with start(MOSAIC_ORNAMENTS_DIR=stars) as service:
        (stars / "star.png").unlink()
        assert service.finished(service.started())["code"] == "ready"
        assert "MOSAIC_ORNAMENTS_DIR" not in service.seen()["env"]

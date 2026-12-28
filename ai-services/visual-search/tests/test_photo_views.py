"""What the model sees of a photo: the whole of it, then its parts when the whole is not sure (ADR 0069).

Every test uses fakes; no model weights or torch are needed.
"""
import json
from io import BytesIO

import numpy as np
import pytest
from PIL import Image

from app.core.image_loading import load_rgb_image
from app.core.photo_views import GROUND, SIDE, parts, square
from app.core.visual_search_service import VisualSearchService

VASE, TRAY = (200, 30, 30), (30, 30, 200)


class Hit(tuple):
    """Stands for the NamedTuple of faiss_index.py, which needs faiss."""

    item_id, score, rank = (property(lambda self, n=n: self[n]) for n in range(3))

    def _replace(self, rank):
        return Hit((self.item_id, self.score, rank))


class Index:
    embedding_dim = 3

    def __init__(self, items=None):
        self.items = items or {}

    size = property(lambda self: len(self.items))
    is_empty = property(lambda self: not self.items)

    def add(self, embeddings, ids):
        self.items.update({int(i): e.copy() for e, i in zip(embeddings, ids)})

    def remove(self, ids):
        return sum(self.items.pop(int(i), None) is not None for i in ids)

    def search(self, query, k=10):
        near = sorted(((float(v @ query), i) for i, v in self.items.items()), key=lambda pair: (-pair[0], pair[1]))
        return [Hit((i, s, n)) for n, (s, i) in enumerate(near[:k], 1)]

    def save(self, path):
        path.write_text(json.dumps({str(i): v.tolist() for i, v in self.items.items()}))

    @classmethod
    def load(cls, path, embedding_dim):
        return cls({int(i): np.array(v, dtype=np.float32) for i, v in json.loads(path.read_text()).items()})


class ColourEncoder:
    """Knows a picture by the share of the vase's and of the tray's colour in it."""

    embedding_dim = 3
    model_name = "colours"
    preparation = "colours 1"

    def __init__(self, device="cuda"):
        self.device = device
        self.sizes = []

    def encode(self, image):
        photo = load_rgb_image(image)
        self.sizes.append(photo.size)
        pixels = np.asarray(photo).reshape(-1, 3)
        found = [float((np.abs(pixels - colour) < 20).all(axis=1).mean()) for colour in (np.array(VASE), np.array(TRAY))]
        vector = np.array([*found, max(0.0, 1 - sum(found))], dtype=np.float32)
        return vector / np.linalg.norm(vector)


def photo_with(boxes, size=(1000, 800)):
    photo = Image.new("RGB", size, (240, 240, 240))
    for colour, box in boxes:
        photo.paste(colour, box)
    return photo


def as_bytes(photo, kind="PNG", **options):
    buffer = BytesIO()
    photo.save(buffer, format=kind, **options)
    return buffer.getvalue()


@pytest.fixture
def shop(tmp_path):
    def with_encoder(encoder):
        index = Index({1: np.array([1, 0, 0], dtype=np.float32), 2: np.array([0, 1, 0], dtype=np.float32)})
        service = VisualSearchService(encoder, index, tmp_path / "products.faiss")
        encoder.sizes.clear()
        return service

    return with_encoder


@pytest.mark.parametrize("size", [(1, 1), (2, 900), (900, 2)])
def test_every_part_of_the_smallest_photo_can_be_looked_at(size):
    assert [square(part).size for part in parts(Image.new("RGB", size))] == [(SIDE, SIDE)] * 13


def test_the_model_sees_the_whole_photo_on_a_square_and_nothing_is_cut_away():
    wide = photo_with([(VASE, (0, 0, 40, 200)), (TRAY, (960, 0, 1000, 200))], size=(1000, 200))

    seen = square(wide)

    assert seen.size == (SIDE, SIDE)
    # Both ends of the photo are there, and the ground above it has the model's mean colour.
    assert seen.getpixel((5, SIDE // 2)) == VASE
    assert seen.getpixel((SIDE - 6, SIDE // 2)) == TRAY
    assert seen.getpixel((SIDE // 2, 10)) == GROUND


def test_the_parts_cover_the_whole_photo_and_overlap():
    found = list(parts(photo_with([])))

    assert [part.size for part in found] == [(600, 480)] * 4 + [(400, 320)] * 9
    covered = np.zeros((800, 1000), dtype=int)
    numbered = Image.fromarray(np.arange(800 * 1000, dtype=np.int32).reshape(800, 1000), mode="I")
    for part in parts(numbered):
        first = int(part.getpixel((0, 0)))
        top, left = divmod(first, 1000)
        covered[top:top + part.height, left:left + part.width] += 1
    assert covered.min() >= 2


def test_a_photo_of_a_phone_is_made_smaller_while_it_is_read_and_a_small_one_stays():
    assert load_rgb_image(as_bytes(photo_with([], size=(4000, 3000)), "JPEG")).size == (1280, 960)
    assert load_rgb_image(as_bytes(photo_with([], size=(75, 125)))).size == (75, 125)


def test_a_piece_that_fills_the_photo_is_found_by_the_whole_photo_alone(shop):
    encoder = ColourEncoder()
    hits = shop(encoder).search(as_bytes(photo_with([(VASE, (50, 50, 950, 750))])), k=None, views="auto")

    assert (hits[0].item_id, hits[0].score > 0.65) == (1, True)
    assert len(encoder.sizes) == 1


def test_a_small_piece_is_found_in_a_part_of_the_photo_and_each_product_photo_counts_once(shop):
    encoder = ColourEncoder()
    service = shop(encoder)
    # A little tray in the corner, and a vase that is smaller still.
    photo = as_bytes(photo_with([(TRAY, (620, 500, 980, 780)), (VASE, (20, 20, 150, 120))]))

    whole = service.search(photo, k=None, views="whole")
    assert whole[0].score < 0.2
    assert len(encoder.sizes) == 1

    hits = service.search(photo, k=None, views="auto")
    assert [(hit.item_id, hit.rank) for hit in hits] == [(2, 1), (1, 2)]
    assert hits[0].score > 0.9
    # The whole photo, then its 13 parts, one after the other.
    assert len(encoder.sizes) == 1 + 1 + 13
    assert [hit.item_id for hit in service.search(photo, k=1, views="auto")] == [2]


def test_without_a_graphics_card_the_parts_are_left_out(shop):
    encoder = ColourEncoder(device="cpu")
    hits = shop(encoder).search(as_bytes(photo_with([(TRAY, (620, 500, 980, 780))])), k=None, views="auto")

    assert len(encoder.sizes) == 1
    assert hits[0].score < 0.2


def test_fingerprints_of_another_preparation_are_dropped_and_deletions_stay_known(tmp_path):
    path = tmp_path / "products.faiss"
    before = VisualSearchService(ColourEncoder(), Index(), path)
    before.add_image(as_bytes(photo_with([])), item_id=1, revision=5)
    before.add_image(as_bytes(photo_with([])), item_id=2, revision=5)
    before.remove_image(item_id=2, revision=6)
    assert json.loads((tmp_path / "current.json").read_text())["preparation"] == "colours 1"
    assert before.indexed_items() == [1]

    encoder = ColourEncoder()
    encoder.preparation = "colours 2"
    after = VisualSearchService(encoder, Index(), path)

    assert (after.indexed_items(), after.get_stats().total_vectors) == ([], 0)
    assert after.revision_is_current(2, 6, "delete")
    # The same number is a new change here, so the photo gets its new fingerprint.
    assert after.add_image(as_bytes(photo_with([])), item_id=1, revision=5)
    assert len(encoder.sizes) == 1
    assert VisualSearchService(encoder, Index(), path).indexed_items() == [1]


def test_an_index_from_before_the_preparations_had_names_starts_over(tmp_path):
    path = tmp_path / "products.faiss"
    VisualSearchService(ColourEncoder(), Index(), path).add_image(as_bytes(photo_with([])), item_id=1, revision=1)
    manifest = json.loads((tmp_path / "current.json").read_text())
    del manifest["preparation"]
    (tmp_path / "current.json").write_text(json.dumps(manifest))

    assert VisualSearchService(ColourEncoder(), Index(), path).indexed_items() == []

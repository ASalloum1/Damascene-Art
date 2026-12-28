"""HTTP contract of the visual-search service: internal auth, min_score, EXIF, limits.

Every test uses fakes; no model weights or torch are needed.
"""
import asyncio
import threading
from io import BytesIO

import httpx
import pytest
from fastapi.testclient import TestClient
from PIL import Image

from app.config import settings
from app.core.image_loading import load_rgb_image
from app.main import app

API_KEY = "test-internal-key"


class Hit:
    def __init__(self, item_id, score, rank):
        self.item_id = item_id
        self.score = score
        self.rank = rank


class FakeService:
    def __init__(self, hits=None):
        self.hits = hits or []
        self.added = []

    def search(self, image, k=10, views="whole"):
        self.views = views
        return list(self.hits)

    def indexed_items(self):
        return [hit.item_id for hit in self.hits]

    def add_image(self, image, item_id, revision=None):
        self.added.append((item_id, revision))
        return True

    def current_revision(self, item_id):
        return 1

    def remove_image(self, item_id, revision=None):
        return True

    def revision_is_current(self, item_id, revision, action):
        return True

    def get_stats(self):
        return type("Stats", (), {"total_vectors": len(self.hits), "embedding_dim": 2, "model_name": "fake", "preparation": "fake 1", "device": "cpu"})()


def png_bytes(size=(4, 2)):
    buffer = BytesIO()
    Image.new("RGB", size, (200, 160, 90)).save(buffer, format="PNG")
    return buffer.getvalue()


@pytest.fixture
def client(monkeypatch):
    monkeypatch.setattr(settings, "api_key", API_KEY)
    monkeypatch.setattr(settings, "min_score", 0.5)
    app.state.service = FakeService([Hit(11, 0.91, 1), Hit(12, 0.62, 2), Hit(13, 0.31, 3)])
    yield TestClient(app)
    del app.state.service


def search(client, headers=None, **form):
    return client.post(
        "/api/v1/search",
        files={"file": ("query.png", png_bytes(), "image/png")},
        data={"all_matches": "true", **form},
        headers={"X-API-Key": API_KEY} if headers is None else headers,
    )


@pytest.mark.parametrize("headers", [{}, {"X-API-Key": "wrong"}])
def test_every_index_and_search_route_requires_the_internal_key(client, headers):
    assert search(client, headers=headers).status_code == 401
    assert client.get("/api/v1/index/stats", headers=headers).status_code == 401
    assert client.get("/api/v1/index/items", headers=headers).status_code == 401
    assert client.delete("/api/v1/index/11", headers=headers).status_code == 401
    added = client.post(
        "/api/v1/index/add",
        files={"file": ("p.png", png_bytes(), "image/png")},
        data={"item_id": "11"},
        headers=headers,
    )
    assert added.status_code == 401
    assert app.state.service.added == []


def test_an_unconfigured_key_rejects_requests_instead_of_running_open(client, monkeypatch):
    monkeypatch.setattr(settings, "api_key", "")
    assert search(client, headers={"X-API-Key": ""}).status_code == 401


def test_health_stays_open_for_the_launcher(client):
    assert client.get("/health").status_code == 200


def test_hits_below_the_configured_min_score_are_dropped_and_scores_kept(client):
    response = search(client)

    assert response.status_code == 200
    body = response.json()
    assert [(hit["item_id"], hit["score"]) for hit in body["results"]] == [(11, 0.91), (12, 0.62)]
    assert body["results_count"] == 2
    assert body["min_score"] == 0.5


def test_an_unrelated_image_yields_an_empty_result_list(client):
    app.state.service = FakeService([Hit(21, 0.18, 1), Hit(22, 0.07, 2)])

    body = search(client).json()

    assert body["results"] == []
    assert body["results_count"] == 0


def test_an_authenticated_caller_can_override_min_score_to_read_raw_scores(client):
    body = search(client, min_score="-1").json()

    assert [hit["item_id"] for hit in body["results"]] == [11, 12, 13]
    assert body["min_score"] == -1


def test_min_score_override_is_bounded(client):
    assert search(client, min_score="2").status_code == 422


def test_a_search_looks_at_the_whole_photo_unless_the_caller_asks_for_its_parts_too(client):
    search(client)
    assert app.state.service.views == "whole"
    search(client, views="auto")
    assert app.state.service.views == "auto"
    assert search(client, views="parts").status_code == 422


def test_the_service_tells_which_photos_it_has_and_how_they_were_prepared(client):
    body = client.get("/api/v1/index/items", headers={"X-API-Key": API_KEY}).json()

    assert body == {"items": [11, 12, 13], "preparation": "fake 1"}


def test_the_service_answers_its_health_while_a_photo_is_searched(client):
    """The model works outside the event loop: a search takes about a second and nothing else may wait for it."""
    answered = threading.Event()
    waited = []

    def slow(image, k=10, views="whole"):
        waited.append(answered.wait(timeout=2))
        return []

    app.state.service.search = slow

    async def both():
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://service") as one_loop:
            result = asyncio.create_task(one_loop.post(
                "/api/v1/search", files={"file": ("query.png", png_bytes(), "image/png")}, headers={"X-API-Key": API_KEY},
            ))
            await asyncio.sleep(0.2)
            health = await one_loop.get("/health")
            answered.set()
            return health.status_code, (await result).status_code

    assert asyncio.run(both()) == (200, 200)
    assert waited == [True]


def test_unsupported_media_type_and_oversized_uploads_are_rejected(client):
    gif = client.post(
        "/api/v1/search",
        files={"file": ("q.gif", b"GIF89a", "image/gif")},
        headers={"X-API-Key": API_KEY},
    )
    assert gif.status_code == 415

    oversized = client.post(
        "/api/v1/search",
        files={"file": ("q.png", b"\0" * (10 * 1024 * 1024 + 1), "image/png")},
        headers={"X-API-Key": API_KEY},
    )
    assert oversized.status_code == 413


def jpeg_with_orientation(orientation):
    buffer = BytesIO()
    image = Image.new("RGB", (40, 20), (255, 0, 0))
    # Mark the left half so the transpose direction is observable.
    for x in range(20):
        for y in range(20):
            image.putpixel((x, y), (0, 0, 255))
    exif = Image.Exif()
    exif[0x0112] = orientation
    image.save(buffer, format="JPEG", exif=exif.tobytes(), quality=95)
    return buffer.getvalue()


def test_exif_orientation_is_applied_before_embedding():
    upright = load_rgb_image(jpeg_with_orientation(1))
    rotated = load_rgb_image(jpeg_with_orientation(6))

    assert upright.size == (40, 20)
    # Orientation 6 means "rotate 90 degrees clockwise to display".
    assert rotated.size == (20, 40)
    assert rotated.mode == "RGB"
    red, green, blue = rotated.getpixel((10, 5))
    assert blue > 200 and red < 60


def test_images_without_exif_and_non_rgb_modes_load_as_rgb():
    buffer = BytesIO()
    Image.new("RGBA", (3, 5), (1, 2, 3, 128)).save(buffer, format="PNG")

    image = load_rgb_image(buffer.getvalue())

    assert image.size == (3, 5)
    assert image.mode == "RGB"

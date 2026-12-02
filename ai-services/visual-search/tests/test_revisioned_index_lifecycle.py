import asyncio
import json
import threading
from pathlib import Path
from tempfile import SpooledTemporaryFile

import numpy as np
import pytest
from fastapi import UploadFile
from starlette.datastructures import Headers

from app.api.routes import add_to_index, remove_from_index, router, search_similar
from app.core.visual_search_service import VisualSearchService


class FakeEncoder:
    embedding_dim = 2
    model_name = "fake"
    device = "cpu"

    def __init__(self):
        self.calls = 0
        self.started_old = threading.Event()
        self.release_old = threading.Event()

    def encode(self, image):
        self.calls += 1
        if image == b"old":
            self.started_old.set()
            self.release_old.wait(timeout=2)
            return np.array([1.0, 0.0], dtype=np.float32)
        return np.array([0.0, 1.0], dtype=np.float32)

    def encode_batch(self, images):
        return np.array([[0.0, 1.0] for _ in images], dtype=np.float32)


class FakeIndex:
    embedding_dim = 2

    def __init__(self):
        self.items = {}
        self.add_calls = 0
        self.search_k = None

    @property
    def size(self):
        return len(self.items)

    @property
    def is_empty(self):
        return not self.items

    def add(self, embeddings, ids):
        self.add_calls += len(ids)
        for embedding, item_id in zip(embeddings, ids):
            self.items[int(item_id)] = embedding.copy()

    def remove(self, ids):
        removed = 0
        for item_id in ids:
            removed += self.items.pop(int(item_id), None) is not None
        return removed

    def search(self, query, k=10):
        self.search_k = k
        return []

    def save(self, path):
        Path(path).write_text(json.dumps({str(key): value.tolist() for key, value in self.items.items()}))

    @classmethod
    def load(cls, path, embedding_dim):
        instance = cls()
        instance.items = {
            int(key): np.array(value, dtype=np.float32)
            for key, value in json.loads(Path(path).read_text()).items()
        }
        return instance


def make_service(tmp_path, encoder=None, index=None):
    return VisualSearchService(
        encoder=encoder or FakeEncoder(),
        index=index or FakeIndex(),
        index_path=tmp_path / "index.faiss",
    )


def test_repeated_upsert_replaces_a_stable_item_id_and_same_revision_is_idempotent(tmp_path):
    encoder = FakeEncoder()
    index = FakeIndex()
    service = make_service(tmp_path, encoder, index)

    assert service.add_image(b"first", item_id=42, revision=1)
    assert service.add_image(b"replacement", item_id=42, revision=2)
    assert service.add_image(b"retry", item_id=42, revision=2)

    assert index.size == 1
    assert index.add_calls == 2
    np.testing.assert_array_equal(index.items[42], [0.0, 1.0])


def test_delayed_upsert_cannot_resurrect_an_image_after_a_newer_delete(tmp_path):
    service = make_service(tmp_path)
    service.add_image(b"first", item_id=8, revision=1)

    assert service.remove_image(item_id=8, revision=2)
    assert not service.add_image(b"delayed", item_id=8, revision=1)
    assert service.current_revision(8) == 2
    assert service.revision_is_current(8, 2, "delete")
    assert service._index.size == 0


def test_delete_tombstone_persists_across_service_restart(tmp_path):
    index_path = tmp_path / "index.faiss"
    first = VisualSearchService(FakeEncoder(), FakeIndex(), index_path)
    first.remove_image(item_id=7, revision=5)

    restarted = VisualSearchService(FakeEncoder(), FakeIndex(), index_path)
    assert restarted.current_revision(7) == 5
    assert not restarted.add_image(b"old approval", item_id=7, revision=4)
    assert restarted.revision_is_current(7, 5, "delete")


def test_deleting_an_absent_item_is_successful_and_persists_a_tombstone(tmp_path):
    service = make_service(tmp_path)

    assert not service.remove_image(item_id=12, revision=3)
    assert service.current_revision(12) == 3
    assert service.revision_is_current(12, 3, "delete")
    assert not service.remove_image(item_id=12, revision=3)

    restarted = VisualSearchService(FakeEncoder(), FakeIndex(), tmp_path / "index.faiss")
    assert restarted.current_revision(12) == 3
    assert restarted.revision_is_current(12, 3, "delete")


def test_manifest_keeps_index_and_tombstones_in_one_snapshot(tmp_path):
    index_path = tmp_path / "index.faiss"
    first = VisualSearchService(FakeEncoder(), FakeIndex(), index_path)
    first.add_image(b"current", item_id=13, revision=3)
    first.remove_image(item_id=13, revision=4)

    manifest = json.loads((tmp_path / "current.json").read_text())
    assert manifest["format_version"] == 1
    assert (tmp_path / manifest["index_file"]).exists()
    assert (tmp_path / manifest["revision_file"]).exists()

    restarted = VisualSearchService(FakeEncoder(), FakeIndex(), index_path)
    assert restarted._index.size == 0
    assert restarted.revision_is_current(13, 4, "delete")
    assert not restarted.add_image(b"stale", item_id=13, revision=3)


def test_failed_manifest_publication_restores_last_committed_generation(tmp_path, monkeypatch):
    index_path = tmp_path / "index.faiss"
    service = make_service(tmp_path)
    service.add_image(b"committed", item_id=22, revision=1)
    real_replace = __import__("os").replace

    def fail_manifest_replace(source, destination):
        if Path(destination) == tmp_path / "current.json":
            raise OSError("simulated manifest publication failure")
        return real_replace(source, destination)

    monkeypatch.setattr("app.core.visual_search_service.os.replace", fail_manifest_replace)
    with pytest.raises(OSError, match="manifest publication"):
        service.add_image(b"uncommitted", item_id=22, revision=2)

    assert service.current_revision(22) == 1
    np.testing.assert_array_equal(service._index.items[22], [0.0, 1.0])


@pytest.mark.parametrize("failed_fsync", [1, 2, 3, 4])
def test_pre_manifest_fsync_failure_keeps_the_previous_snapshot(tmp_path, monkeypatch, failed_fsync):
    index_path = tmp_path / "index.faiss"
    service = make_service(tmp_path)
    service.add_image(b"committed", item_id=31, revision=1)
    real_fsync = __import__("os").fsync
    calls = 0

    def fail_before_manifest_commit(descriptor):
        nonlocal calls
        calls += 1
        if calls == failed_fsync:
            raise OSError("simulated pre-commit fsync failure")
        return real_fsync(descriptor)

    monkeypatch.setattr("app.core.visual_search_service.os.fsync", fail_before_manifest_commit)
    with pytest.raises(OSError, match="pre-commit fsync"):
        service.add_image(b"uncommitted", item_id=31, revision=2)
    monkeypatch.undo()

    restarted = VisualSearchService(FakeEncoder(), FakeIndex(), index_path)
    assert restarted.current_revision(31) == 1
    np.testing.assert_array_equal(restarted._index.items[31], [0.0, 1.0])


def test_post_manifest_directory_fsync_failure_stops_service_until_restart(tmp_path, monkeypatch):
    index_path = tmp_path / "index.faiss"
    service = make_service(tmp_path)
    service.add_image(b"committed", item_id=32, revision=1)
    real_fsync = __import__("os").fsync
    calls = 0

    def fail_after_manifest_commit(descriptor):
        nonlocal calls
        calls += 1
        if calls == 5:
            raise OSError("simulated post-commit directory fsync failure")
        return real_fsync(descriptor)

    monkeypatch.setattr("app.core.visual_search_service.os.fsync", fail_after_manifest_commit)
    with pytest.raises(OSError, match="post-commit directory fsync"):
        service.add_image(b"new generation", item_id=32, revision=2)

    with pytest.raises(RuntimeError, match="persistence is uncertain"):
        service.current_revision(32)
    monkeypatch.undo()

    restarted = VisualSearchService(FakeEncoder(), FakeIndex(), index_path)
    assert restarted.current_revision(32) == 2
    np.testing.assert_array_equal(restarted._index.items[32], [0.0, 1.0])


def test_invalid_manifest_does_not_fall_back_to_legacy_files(tmp_path):
    index_path = tmp_path / "index.faiss"
    service = make_service(tmp_path)
    service.save()
    (tmp_path / "current.json").write_text("not json")

    with pytest.raises(json.JSONDecodeError):
        VisualSearchService(FakeEncoder(), FakeIndex(), index_path)


def test_equal_revision_cannot_name_two_different_actions(tmp_path):
    service = make_service(tmp_path)
    service.add_image(b"image", item_id=3, revision=6)

    with pytest.raises(ValueError, match="different action"):
        service.remove_image(item_id=3, revision=6)


def test_upsert_that_finishes_encoding_after_a_newer_revision_is_ignored(tmp_path):
    encoder = FakeEncoder()
    index = FakeIndex()
    service = make_service(tmp_path, encoder, index)
    old_result = []

    thread = threading.Thread(target=lambda: old_result.append(service.add_image(b"old", 99, revision=2)))
    thread.start()
    assert encoder.started_old.wait(timeout=1)
    assert service.add_image(b"new", 99, revision=3)
    encoder.release_old.set()
    thread.join(timeout=2)

    assert old_result == [False]
    assert index.size == 1
    np.testing.assert_array_equal(index.items[99], [0.0, 1.0])


def test_index_route_handlers_forward_revision_metadata_to_mutations():
    class RouteService:
        def __init__(self):
            self.added = None
            self.deleted = None

        def add_image(self, image, item_id, revision=None):
            self.added = (item_id, revision)
            return True

        def remove_image(self, item_id, revision=None):
            self.deleted = (item_id, revision)
            return True

        def current_revision(self, item_id):
            return self.added[1] if self.added else 0

        def revision_is_current(self, item_id, revision, action):
            return self.deleted == (item_id, revision) and action == "delete"

        def get_stats(self):
            return type("Stats", (), {"total_vectors": 1, "embedding_dim": 2, "model_name": "fake", "device": "cpu"})()

    service = RouteService()
    png = (
        b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01"
        b"\x08\x06\x00\x00\x00\x1f\x15\xc4\x89\x00\x00\x00\x0bIDATx\x9cc\x00\x02\x00\x00\x05\x00\x01"
        b"\xa5\xf6E\x40\x00\x00\x00\x00IEND\xaeB`\x82"
    )

    image_stream = SpooledTemporaryFile()
    image_stream.write(png)
    image_stream.seek(0)
    upload = UploadFile(
        filename="tray.png",
        file=image_stream,
        headers=Headers({"content-type": "image/png"}),
    )
    added = asyncio.run(add_to_index(service, item_id=51, file=upload, revision=4))
    assert added.item_id == 51
    assert service.added == (51, 4)
    assert added.revision == 4

    deleted = remove_from_index(item_id=51, service=service, revision=5)
    assert deleted.item_id == 51
    assert service.deleted == (51, 5)
    assert deleted.revision == 5
    routes = {route.path: route.methods for route in router.routes}
    assert "POST" in routes["/api/v1/index/add"]
    assert "DELETE" in routes["/api/v1/index/{item_id}"]


def test_search_route_can_return_every_image_hit_for_customer_product_grouping():
    class SearchService:
        def __init__(self):
            self.requested_k = None

        def search(self, image, k):
            self.requested_k = k
            return [type("Hit", (), {"item_id": 71, "score": 0.83, "rank": 1})()]

        def get_stats(self):
            return type("Stats", (), {
                "total_vectors": 143,
                "embedding_dim": 2,
                "model_name": "fake",
                "device": "cpu",
            })()

    png = base64_bytes = (
        b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01"
        b"\x08\x06\x00\x00\x00\x1f\x15\xc4\x89\x00\x00\x00\x0bIDATx\x9cc\x00\x02\x00\x00\x05\x00\x01"
        b"\xa5\xf6E\x40\x00\x00\x00\x00IEND\xaeB`\x82"
    )
    image_stream = SpooledTemporaryFile()
    image_stream.write(png)
    image_stream.seek(0)
    upload = UploadFile(
        filename="query.png",
        file=image_stream,
        headers=Headers({"content-type": "image/png"}),
    )
    service = SearchService()

    response = asyncio.run(search_similar(service, file=upload, k=10, all_matches=True))

    assert service.requested_k is None
    assert response.results_count == 1
    assert response.results[0].item_id == 71


def test_unbounded_search_uses_the_index_size_after_encoding_finishes(tmp_path):
    encoding_started = threading.Event()
    release_encoding = threading.Event()

    class BlockingEncoder(FakeEncoder):
        def encode(self, image):
            if image == b"query":
                encoding_started.set()
                release_encoding.wait(timeout=2)
            return np.array([0.0, 1.0], dtype=np.float32)

    index = FakeIndex()
    service = make_service(tmp_path, BlockingEncoder(), index)
    service.add_image(b"first", item_id=1, revision=1)

    search_thread = threading.Thread(target=lambda: service.search(b"query", k=None))
    search_thread.start()
    assert encoding_started.wait(timeout=1)
    service.add_image(b"second", item_id=2, revision=1)
    release_encoding.set()
    search_thread.join(timeout=2)

    assert not search_thread.is_alive()
    assert index.search_k == 2

"""
Visual search service — orchestrates the encoder and FAISS index.

This is the business-logic layer between FastAPI routes and the underlying
ML components. Routes should call this service, not the encoder/index directly.
"""
from __future__ import annotations

import json
import os
import tempfile
import uuid
from pathlib import Path
from threading import RLock
from typing import TYPE_CHECKING, Callable, List, Literal, NamedTuple, Union

import numpy as np

from app.core.image_loading import load_rgb_image
from app.core.photo_views import parts

if TYPE_CHECKING:
    from PIL import Image

    from app.core.base_encoder import BaseEncoder
    from app.core.faiss_index import FaissIndex, SearchResult
else:
    from typing import Any

    BaseEncoder = Any
    FaissIndex = Any
    SearchResult = Any


# From this similarity on, the whole photo is sure of its product and its parts are not looked at. Most customers
# photograph the piece itself, as large as they can: for them nothing changes, and the answer comes at once (ADR 0069).
WHOLE_IS_SURE = 0.65

Views = Literal["auto", "whole"]


class IndexStats(NamedTuple):
    """Snapshot of the current index state."""
    total_vectors: int
    embedding_dim: int
    model_name: str
    preparation: str
    device: str


class VisualSearchService:
    """
    High-level visual search operations.

    Wraps an encoder and a FAISS index, providing add/search/remove
    operations that handle image preprocessing and result formatting.
    """

    def __init__(
        self,
        encoder: BaseEncoder,
        index: FaissIndex,
        index_path: Path,
        index_loader: Callable[[Path], FaissIndex] | None = None,
    ):
        """
        Args:
            encoder: a BaseEncoder instance (e.g., DinoV2Encoder).
            index: an empty FaissIndex instance. What was saved is loaded over it.
            index_path: where to persist the index on save().
        """
        if encoder.embedding_dim != index.embedding_dim:
            raise ValueError(
                f"Dimension mismatch: encoder={encoder.embedding_dim}, "
                f"index={index.embedding_dim}"
            )
        self._encoder = encoder
        self._index = index
        self._index_path = index_path
        self._legacy_revision_path = Path(index_path).with_suffix(".revisions.json")
        self._manifest_path = Path(index_path).with_name("current.json")
        self._index_loader = index_loader or self._default_index_loader
        self._mutation_lock = RLock()
        self._available = True
        if not self._manifest_path.exists():
            # A legacy index from before the snapshots: its fingerprints are of an older preparation too.
            self._applied = self._deletions(self._load_revisions(self._legacy_revision_path))
            self._save_locked()
        elif not self._load_manifest_snapshot():
            self._save_locked()

    # --- Indexing ---

    def add_image(
        self,
        image: Union[Image.Image, bytes, str, Path],
        item_id: int,
        revision: int | None = None,
    ) -> bool:
        """
        Encode and add a single image to the index.

        Args:
            image: PIL Image, raw bytes, or file path.
            item_id: integer identifier (e.g., product_image_id from DB).
            revision: monotonically increasing desired gallery state revision.

        Returns:
            True when this revision is current or was applied, False when stale.
        """
        with self._mutation_lock:
            self._assert_available()
            revision = self._next_revision(item_id) if revision is None else revision
            should_apply, accepted = self._version_decision(item_id, revision, "upsert")
            if not should_apply:
                if accepted:
                    self._save_locked()
                return accepted

        embedding = self._encoder.encode(image)  # shape: (D,)
        with self._mutation_lock:
            self._assert_available()
            should_apply, accepted = self._version_decision(item_id, revision, "upsert")
            if not should_apply:
                if accepted:
                    self._save_locked()
                return accepted

            ids = np.array([item_id], dtype=np.int64)
            try:
                self._index.remove(ids)
                self._index.add(embedding.reshape(1, -1), ids)
                self._applied[item_id] = {"revision": revision, "action": "upsert"}
                self._save_locked()
            except BaseException:
                if self._available:
                    self._restore_committed_snapshot()
                raise

            return True

    def remove_image(self, item_id: int, revision: int | None = None) -> bool:
        """
        Remove a single image from the index by its ID.

        Returns:
            True if removed, False if the ID was not in the index.
        """
        with self._mutation_lock:
            self._assert_available()
            revision = self._next_revision(item_id) if revision is None else revision
            should_apply, accepted = self._version_decision(item_id, revision, "delete")
            if not should_apply:
                if accepted:
                    self._save_locked()
                return False

            ids = np.array([item_id], dtype=np.int64)
            try:
                removed_count = self._index.remove(ids)
                self._applied[item_id] = {"revision": revision, "action": "delete"}
                self._save_locked()
            except BaseException:
                if self._available:
                    self._restore_committed_snapshot()
                raise
            return removed_count > 0

    def revision_is_current(self, item_id: int, revision: int, action: str) -> bool:
        with self._mutation_lock:
            self._assert_available()
            current = self._applied.get(item_id)
            return current is not None and int(current["revision"]) == revision and current["action"] == action

    def current_revision(self, item_id: int) -> int:
        with self._mutation_lock:
            self._assert_available()
            current = self._applied.get(item_id)
            return int(current["revision"]) if current is not None else 0

    def indexed_items(self) -> List[int]:
        """The items that have a fingerprint, so that the caller can send what is missing."""
        with self._mutation_lock:
            self._assert_available()
            return sorted(item_id for item_id, state in self._applied.items() if state["action"] == "upsert")

    # --- Searching ---

    def search(
        self,
        image: Union[Image.Image, bytes, str, Path],
        k: int | None = 10,
        views: Views = "whole",
    ) -> List[SearchResult]:
        """
        Find the k most visually similar images to the query.

        Args:
            image: query image (any supported type).
            k: number of results to return, or None for every vector present
                when the search executes.
            views: "whole" compares the whole photo. "auto" is for a customer's photo, where the piece can be small:
                when the whole photo is not sure, its parts are compared too, and the best one counts. Without a
                graphics card the parts are left out, because they take 20 seconds there.

        Returns:
            List of SearchResult, ordered by similarity (descending).
            Empty list if the index is empty.
        """
        with self._mutation_lock:
            self._assert_available()
            is_empty = self._index.is_empty
        if is_empty:
            return []

        if views == "whole" or self._encoder.device == "cpu":
            return self._nearest(image, k)

        photo = load_rgb_image(image)
        hits = self._nearest(photo, None)
        if not hits or hits[0].score < WHOLE_IS_SURE:
            best = {hit.item_id: hit for hit in hits}
            for part in parts(photo):
                for hit in self._nearest(part, None):
                    if hit.item_id not in best or hit.score > best[hit.item_id].score:
                        best[hit.item_id] = hit
            ranked = sorted(best.values(), key=lambda hit: (-hit.score, hit.item_id))
            hits = [hit._replace(rank=rank) for rank, hit in enumerate(ranked, start=1)]
        return hits[:k]

    def _nearest(self, image: Union[Image.Image, bytes, str, Path], k: int | None) -> List[SearchResult]:
        query_embedding = self._encoder.encode(image)
        with self._mutation_lock:
            self._assert_available()
            search_limit = self._index.size if k is None else k
            return self._index.search(query_embedding, k=search_limit)

    # --- Persistence & introspection ---

    def save(self) -> None:
        """Persist the index to disk at the configured path."""
        with self._mutation_lock:
            self._assert_available()
            self._save_locked()

    def _assert_available(self) -> None:
        if not self._available:
            raise RuntimeError("Visual-search index persistence is uncertain; restart the service before accepting requests.")

    def _default_index_loader(self, path: Path) -> FaissIndex:
        loader = getattr(type(self._index), "load", None)
        if not callable(loader):
            raise RuntimeError("The index implementation must provide a load(path, embedding_dim) method.")
        return loader(path, embedding_dim=self._index.embedding_dim)

    def _load_manifest_snapshot(self) -> bool:
        """Load what was saved. False when only its deletions could be taken over, because its fingerprints are of another preparation."""
        manifest = json.loads(self._manifest_path.read_text(encoding="utf-8"))
        if not isinstance(manifest, dict) or manifest.get("format_version") != 1:
            raise ValueError("Visual-search snapshot manifest has an unsupported format.")

        index_name = manifest.get("index_file")
        revision_name = manifest.get("revision_file")
        if not all(isinstance(name, str) and name and Path(name).name == name for name in (index_name, revision_name)):
            raise ValueError("Visual-search snapshot manifest contains invalid file names.")

        index_path = self._manifest_path.parent / index_name
        revision_path = self._manifest_path.parent / revision_name
        if not index_path.is_file() or not revision_path.is_file():
            raise FileNotFoundError("The committed visual-search snapshot is incomplete.")

        applied = self._load_revisions(revision_path)
        if manifest.get("preparation") != self._encoder.preparation:
            # These fingerprints cannot be compared with new ones. The index starts empty, and Laravel sends every
            # photo again (`product-images:sync-visual-search` asks for `indexed_items`).
            print(f"The index was made with another preparation ({manifest.get('preparation')}); starting an empty one.")
            self._applied = self._deletions(applied)
            return False

        self._index = self._index_loader(index_path)
        if self._index.embedding_dim != self._encoder.embedding_dim:
            raise ValueError("Committed visual-search snapshot has an incompatible embedding dimension.")
        self._applied = applied
        return True

    @staticmethod
    def _deletions(applied: dict[int, dict[str, Union[int, str]]]) -> dict[int, dict[str, Union[int, str]]]:
        """A late upsert of a deleted photo must still be refused by an index that starts over."""
        return {item_id: state for item_id, state in applied.items() if state["action"] == "delete"}

    def _restore_committed_snapshot(self) -> None:
        try:
            self._load_manifest_snapshot()
        except BaseException:
            self._available = False
            raise

    @staticmethod
    def _fsync_directory(path: Path) -> None:
        descriptor = os.open(path, os.O_RDONLY)
        try:
            os.fsync(descriptor)
        finally:
            os.close(descriptor)

    def _version_decision(self, item_id: int, revision: int, action: str) -> tuple[bool, bool]:
        if revision < 0:
            raise ValueError("Revision must be non-negative.")

        current = self._applied.get(item_id)
        if current is None:
            return True, True

        current_revision = int(current["revision"])
        current_action = str(current["action"])
        if revision < current_revision:
            return False, False
        if revision == current_revision:
            if current_action != action:
                raise ValueError("An item revision cannot be reused for a different action.")
            return False, True

        return True, True

    def _next_revision(self, item_id: int) -> int:
        current = self._applied.get(item_id)
        return int(current["revision"]) + 1 if current is not None else 0

    def _load_revisions(self, path: Path) -> dict[int, dict[str, Union[int, str]]]:
        if not path.exists():
            return {}

        payload = json.loads(path.read_text(encoding="utf-8"))
        if not isinstance(payload, dict):
            raise ValueError("Visual-search revision state must be a JSON object.")

        result = {}
        for item_id, value in payload.items():
            revision = int(value["revision"])
            action = str(value["action"])
            if revision < 0 or action not in {"upsert", "delete"}:
                raise ValueError("Visual-search revision state contains an invalid item state.")
            result[int(item_id)] = {"revision": revision, "action": action}
        return result

    def _save_locked(self) -> None:
        index_path = Path(self._index_path)
        index_path.parent.mkdir(parents=True, exist_ok=True)
        generation = uuid.uuid4().hex
        generation_index = index_path.with_name(f"{index_path.name}.{generation}")
        generation_revisions = index_path.with_name(f"{index_path.stem}.{generation}.revisions.json")
        index_temporary = index_path.with_name(f".{generation_index.name}.tmp")
        manifest_temporary = None
        revision_temporary_name = None
        manifest_published = False

        try:
            self._index.save(index_temporary)
            with index_temporary.open("rb") as stream:
                os.fsync(stream.fileno())
            os.replace(index_temporary, generation_index)

            handle, revision_temporary_name = tempfile.mkstemp(
                prefix=f".{generation_revisions.name}.",
                suffix=".tmp",
                dir=index_path.parent,
            )
            with os.fdopen(handle, "w", encoding="utf-8") as stream:
                json.dump({str(item_id): value for item_id, value in self._applied.items()}, stream, sort_keys=True)
                stream.flush()
                os.fsync(stream.fileno())
            os.replace(revision_temporary_name, generation_revisions)
            revision_temporary_name = None
            self._fsync_directory(index_path.parent)

            manifest = {
                "format_version": 1,
                "index_file": generation_index.name,
                "revision_file": generation_revisions.name,
                "preparation": self._encoder.preparation,
            }
            handle, manifest_temporary = tempfile.mkstemp(
                prefix=f".{self._manifest_path.name}.",
                suffix=".tmp",
                dir=self._manifest_path.parent,
            )
            with os.fdopen(handle, "w", encoding="utf-8") as stream:
                json.dump(manifest, stream, sort_keys=True)
                stream.flush()
                os.fsync(stream.fileno())
            os.replace(manifest_temporary, self._manifest_path)
            manifest_temporary = None
            manifest_published = True
            self._fsync_directory(index_path.parent)
        except BaseException:
            for temporary in (index_temporary, revision_temporary_name, manifest_temporary):
                if temporary:
                    try:
                        os.unlink(temporary)
                    except FileNotFoundError:
                        pass
            if manifest_published:
                # A directory fsync failed after publication. Either complete
                # generation may survive a crash, so stop serving mutations.
                self._available = False
            else:
                # Before manifest replacement, the previous generation still
                # owns the state. Restore it so an equal-revision retry cannot
                # acknowledge an uncommitted in-memory mutation.
                self._restore_committed_snapshot()
            raise

    def get_stats(self) -> IndexStats:
        """Return a snapshot of the current index state."""
        return IndexStats(
            total_vectors=self._index.size,
            embedding_dim=self._index.embedding_dim,
            model_name=self._encoder.model_name,
            preparation=self._encoder.preparation,
            device=self._encoder.device,
        )

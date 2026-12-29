"""
HTTP routes for the visual search API.

All routes are mounted under /api/v1.
"""
import time
from typing import Annotated

from fastapi import (
    APIRouter,
    Depends,
    File,
    Form,
    HTTPException,
    Query,
    UploadFile,
    status,
)
from fastapi.concurrency import run_in_threadpool

from app.api.dependencies import get_service, require_api_key
from app.config import settings
from app.api.schemas import (
    IndexAddResponse,
    IndexDeleteResponse,
    IndexItemsResponse,
    IndexStatsResponse,
    SearchHit,
    SearchResponse,
)
from app.core.visual_search_service import Views, VisualSearchService


# Type alias to keep route signatures readable
ServiceDep = Annotated[VisualSearchService, Depends(get_service)]


# Every route is internal: Laravel's bridge and the outbox sync send the key.
router = APIRouter(
    prefix="/api/v1",
    tags=["visual-search"],
    dependencies=[Depends(require_api_key)],
)


# === Indexing ===

@router.post(
    "/index/add",
    response_model=IndexAddResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Index a product image",
)
async def add_to_index(
    service: ServiceDep,
    item_id: Annotated[int, Form(description="Integer ID for this image.")],
    file: Annotated[UploadFile, File(description="Image file to encode.")],
    revision: Annotated[int | None, Form(ge=0)] = None,
):
    """
    Encode an image with DINOv2 and add its embedding to the FAISS index
    under the given `item_id`.

    The `item_id` should typically be the `product_image_id` from the
    `product_images` table in the application database.
    """
    _validate_image_upload(file)
    image_bytes = await file.read()

    try:
        # The model works outside the event loop, so that the service answers others meanwhile.
        applied = await run_in_threadpool(service.add_image, image_bytes, item_id=item_id, revision=revision)
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to index image: {e}",
        )

    accepted_revision = service.current_revision(item_id) if revision is None else revision
    stats = service.get_stats()
    return IndexAddResponse(
        item_id=item_id,
        indexed=True,
        total_vectors=stats.total_vectors,
        revision=accepted_revision,
        applied=applied,
    )


@router.get(
    "/index/stats",
    response_model=IndexStatsResponse,
    summary="Get index statistics",
)
def index_stats(service: ServiceDep):
    """Return current index size, embedding dimension, model, and device."""
    stats = service.get_stats()
    return IndexStatsResponse(
        total_vectors=stats.total_vectors,
        embedding_dim=stats.embedding_dim,
        model_name=stats.model_name,
        preparation=stats.preparation,
        device=stats.device,
    )


@router.get(
    "/index/items",
    response_model=IndexItemsResponse,
    summary="List the indexed images",
)
def index_items(service: ServiceDep):
    """Return the ID of every image that has a fingerprint. Laravel compares it with its galleries and sends what is missing."""
    return IndexItemsResponse(items=service.indexed_items(), preparation=service.get_stats().preparation)


@router.delete(
    "/index/{item_id}",
    response_model=IndexDeleteResponse,
    summary="Remove an image from the index",
)
def remove_from_index(item_id: int, service: ServiceDep, revision: Annotated[int | None, Query(ge=0)] = None):
    """
    Remove the embedding associated with `item_id` from the index.

    Returns `removed: false` if the ID was not present (idempotent).
    """
    removed = service.remove_image(item_id, revision=revision)
    accepted_revision = service.current_revision(item_id) if revision is None else revision
    return IndexDeleteResponse(
        item_id=item_id,
        removed=removed,
        total_vectors=service.get_stats().total_vectors,
        revision=accepted_revision,
        applied=service.revision_is_current(item_id, accepted_revision, "delete"),
    )


# === Search ===

@router.post(
    "/search",
    response_model=SearchResponse,
    summary="Find visually similar images",
)
async def search_similar(
    service: ServiceDep,
    file: Annotated[UploadFile, File(description="Query image.")],
    k: Annotated[int, Form(ge=1, le=100, description="Top K results.")] = 10,
    all_matches: Annotated[bool, Form(description="Return every indexed image hit for product-level grouping.")] = False,
    views: Annotated[Views, Form(description=(
        "`whole` compares the whole photo. `auto` is for a customer's photo: when the whole of it is not sure, its "
        "parts are compared too."
    ))] = "whole",
    min_score: Annotated[float | None, Form(ge=-1.0, le=1.0, description=(
        "Override the configured similarity threshold for this request, e.g. -1 to read "
        "raw scores while calibrating. Only reachable with the internal key."
    ))] = None,
):
    """
    Encode the uploaded image and return the K most visually similar items
    from the index, ordered by cosine similarity (descending). Internal
    product search adapters can request all indexed hits before grouping
    images into product cards.

    Hits scoring below `min_score` (the configured threshold unless the
    request overrides it) are dropped, so an unrelated image returns an
    empty list. Returns an empty result list if the index is empty.
    """
    _validate_image_upload(file)
    image_bytes = await file.read()

    start = time.perf_counter()
    try:
        search_limit = None if all_matches else k
        results = await run_in_threadpool(service.search, image_bytes, k=search_limit, views=views)
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Search failed: {e}",
        )
    elapsed_ms = (time.perf_counter() - start) * 1000

    threshold = settings.min_score if min_score is None else min_score
    hits = [
        SearchHit(item_id=r.item_id, score=r.score, rank=r.rank)
        for r in results
        if r.score >= threshold
    ]
    return SearchResponse(
        query_processed=True,
        results_count=len(hits),
        results=hits,
        response_time_ms=round(elapsed_ms, 2),
        min_score=threshold,
    )


# === Validation helpers ===

ALLOWED_MIME_TYPES = {"image/jpeg", "image/jpg", "image/png", "image/webp"}
MAX_IMAGE_SIZE_BYTES = 10 * 1024 * 1024  # 10 MB


def _validate_image_upload(file: UploadFile) -> None:
    """Reject obviously bad uploads before reading bytes."""
    if file.content_type not in ALLOWED_MIME_TYPES:
        raise HTTPException(
            status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
            detail=(
                f"Unsupported content type: {file.content_type}. "
                f"Allowed: {', '.join(sorted(ALLOWED_MIME_TYPES))}"
            ),
        )
    if file.size is not None and file.size > MAX_IMAGE_SIZE_BYTES:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail=f"Image exceeds maximum size of {MAX_IMAGE_SIZE_BYTES // (1024*1024)} MB.",
        )

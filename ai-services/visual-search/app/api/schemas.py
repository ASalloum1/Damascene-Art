"""
Pydantic schemas for API request and response bodies.

These define the JSON shape of every endpoint, with automatic validation
and OpenAPI documentation.
"""
from typing import List
from pydantic import BaseModel, Field


# === Index management ===

class IndexAddResponse(BaseModel):
    """Response for POST /index/add."""
    item_id: int
    indexed: bool = Field(..., description="True if successfully added.")
    total_vectors: int = Field(..., description="Index size after this operation.")
    revision: int = Field(0, description="Monotonic image state revision accepted by the index.")
    applied: bool = Field(True, description="Whether this revision was current or applied.")


class IndexStatsResponse(BaseModel):
    """Response for GET /index/stats."""
    total_vectors: int
    embedding_dim: int
    model_name: str
    preparation: str = Field(..., description="The model and how a photo is made ready for it.")
    device: str


class IndexItemsResponse(BaseModel):
    """Response for GET /index/items."""
    items: List[int] = Field(..., description="Every item that has a fingerprint, by its ID.")
    preparation: str = Field(..., description="The model and how a photo is made ready for it.")


class IndexDeleteResponse(BaseModel):
    """Response for DELETE /index/{item_id}."""
    item_id: int
    removed: bool
    total_vectors: int
    revision: int = Field(0, description="Monotonic image state revision accepted by the index.")
    applied: bool = Field(True, description="Whether this revision was current or applied.")


# === Search ===

class SearchHit(BaseModel):
    """A single search result item."""
    item_id: int
    score: float = Field(
        ...,
        description="Cosine similarity in range [-1, 1]. Higher = more similar.",
    )
    rank: int = Field(..., description="1-based position in the result list.")


class SearchResponse(BaseModel):
    """Response for POST /search."""
    query_processed: bool
    results_count: int
    results: List[SearchHit]
    response_time_ms: float = Field(
        ..., description="Total inference + search time in milliseconds."
    )
    min_score: float = Field(
        ..., description="Similarity threshold applied to this response's hits."
    )

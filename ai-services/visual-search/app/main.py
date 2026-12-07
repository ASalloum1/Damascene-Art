"""
FastAPI application entry point.

Run locally with:
    uvicorn app.main:app --reload --host 127.0.0.1 --port 18002

Then visit:
    http://127.0.0.1:18002         → root health check
    http://127.0.0.1:18002/docs    → Swagger UI
    http://127.0.0.1:18002/redoc   → ReDoc
"""
from contextlib import asynccontextmanager

from fastapi import FastAPI

from app.api.routes import router as api_router
from app.config import settings


@asynccontextmanager
async def lifespan(app: FastAPI):
    """
    Lifespan handler: load the encoder and FAISS index at startup,
    persist the index on shutdown.
    """
    # === Startup ===
    print("=" * 60)
    print(f"Starting {settings.app_name} v{settings.app_version}")
    print("=" * 60)

    # Imports are deferred so that this module can be imported quickly
    # (e.g., for tooling that doesn't need the heavy ML libs).
    from app.core.dinov2_encoder import DinoV2Encoder
    from app.core.faiss_index import FaissIndex
    from app.core.visual_search_service import VisualSearchService

    # 1. Load the encoder (downloads model on first run, then uses cache)
    encoder = DinoV2Encoder(
        model_name=settings.model_name,
        device=settings.device,
    )

    # 2. Load the committed generation, or migrate the legacy on-disk index.
    manifest_path = settings.faiss_index_path.with_name("current.json")
    legacy_revision_path = settings.faiss_index_path.with_suffix(".revisions.json")
    if manifest_path.exists():
        print(f"Loading committed visual-search snapshot from {manifest_path}")
        index = FaissIndex(embedding_dim=encoder.embedding_dim)
    elif settings.faiss_index_path.exists() and legacy_revision_path.exists():
        print(f"Loading legacy FAISS index from {settings.faiss_index_path}")
        index = FaissIndex.load(settings.faiss_index_path, embedding_dim=encoder.embedding_dim)
        print(f"  → Index loaded with {index.size} vectors")
    elif settings.faiss_index_path.exists():
        # There is no safe way to infer deletion tombstones for this index.
        # Start empty; the Laravel gallery migration's outbox is the source of
        # truth and repopulates every extant gallery image.
        print("Legacy FAISS index has no revision history; rebuilding from the Laravel gallery outbox.")
        index = FaissIndex(embedding_dim=encoder.embedding_dim)
    else:
        print("No existing index found — creating empty index.")
        index = FaissIndex(embedding_dim=encoder.embedding_dim)

    # 3. Wire them together in the service and store on app.state
    app.state.service = VisualSearchService(
        encoder=encoder,
        index=index,
        index_path=settings.faiss_index_path,
        index_loader=lambda path: FaissIndex.load(path, embedding_dim=encoder.embedding_dim),
    )
    print("Service ready. Accepting requests.")
    print("=" * 60)

    yield  # ← server runs here

    # === Shutdown ===
    print("=" * 60)
    print("Shutting down — saving FAISS index...")
    try:
        app.state.service.save()
        print(f"  → Snapshot manifest saved to {manifest_path}")
    except Exception as e:
        print(f"  → WARNING: failed to save index: {e}")
    print("=" * 60)


# --- Create the FastAPI application ---
app = FastAPI(
    title=settings.app_name,
    version=settings.app_version,
    description=settings.app_description,
    docs_url="/docs",
    redoc_url="/redoc",
    lifespan=lifespan,
)


# --- Mount the API router ---
app.include_router(api_router)


# --- Root + health endpoints (kept here for simplicity) ---

@app.get("/", tags=["meta"])
def read_root() -> dict:
    """Root endpoint — basic service identification."""
    return {
        "service": settings.app_name,
        "version": settings.app_version,
        "status": "running",
        "docs": "/docs",
    }


@app.get("/health", tags=["meta"])
def health_check() -> dict:
    """Health check — returns 'ok' if the service is up."""
    return {
        "status": "ok",
        "environment": settings.environment,
    }

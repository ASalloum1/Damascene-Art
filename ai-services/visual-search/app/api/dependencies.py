"""
FastAPI dependency injection helpers.

Routes use these to obtain shared resources like the VisualSearchService.
"""
import secrets

from fastapi import Header, HTTPException, Request, status

from app.config import settings
from app.core.visual_search_service import VisualSearchService


def require_api_key(x_api_key: str | None = Header(None)) -> None:
    """Reject callers without the shared internal key (fail closed when unset)."""
    expected = settings.api_key
    if not expected or not x_api_key or not secrets.compare_digest(x_api_key.encode(), expected.encode()):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="invalid or missing X-API-Key",
        )


def get_service(request: Request) -> VisualSearchService:
    """
    Retrieve the VisualSearchService singleton from app.state.

    Raised if the service was not initialized (lifespan startup failed).
    """
    service = getattr(request.app.state, "service", None)
    if service is None:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Visual search service is not initialized.",
        )
    return service

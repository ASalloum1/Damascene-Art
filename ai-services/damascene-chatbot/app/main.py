import json
import logging
import secrets
import unicodedata
from contextlib import asynccontextmanager
from typing import Literal

from fastapi import Depends, FastAPI, HTTPException, Request, Response
from fastapi.concurrency import run_in_threadpool
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from fastapi.security.api_key import APIKeyHeader
from pydantic import BaseModel, Field, model_validator

from app.agents import AGENTS
from app.agents.base import Agent, StepResponse, as_data
from app.agents.handover import PREFIX, hand_over_tools, references, rules
from app.config import require_settings, settings
from app.embeddings import EmbeddingService, get_embedding_service
from app.errors import ChatbotError, RetrievalUnavailableError
from app.language import is_decisive, resolve_session_language
from app.llm import LLMService, get_llm_service
from app.store_amounts import store_amounts

logger = logging.getLogger(__name__)


# ── Auth ──────────────────────────────────────────────────

_api_key_header = APIKeyHeader(name="X-API-Key", auto_error=False)


def require_api_key(api_key: str | None = Depends(_api_key_header)) -> None:
    """Every call must carry the key shared with Laravel; the service does not start without one."""
    if not api_key or not secrets.compare_digest(api_key.encode(), settings.API_KEY.encode()):
        raise HTTPException(status_code=401, detail="Invalid or missing API key")


# ── Models ─────────────────────────────────────────────────

class ChatRequest(BaseModel):
    message: str = Field(..., min_length=1, max_length=500)
    session_id: str = Field(..., min_length=1)
    conversation_history: list[dict] = Field(default_factory=list, max_length=20)
    # The agents that this question may be handed over to (app/agents). Unknown names are left out.
    agents: list[str] = Field(default_factory=list, max_length=10)
    # The name of the product whose page the customer has open.
    page_product: str | None = Field(None, max_length=255)


class Handover(BaseModel):
    agent: str
    # The answer to another question in the same message, which is not for the agent.
    also: str
    # What the agent's tool asks for besides (Agent.details), as the model wrote it. Laravel checks it.
    details: dict[str, str] = {}


class ChatResponse(BaseModel):
    response: str
    session_id: str
    language: str
    # Set when an agent answers instead: `response` is then empty.
    handover: Handover | None = None
    # The amounts of money in the store's texts that the model read: every other amount in its answer is made up.
    store_amounts: list[float] = []


class ProductNameRequest(BaseModel):
    # The Arabic name as staff saved it (products.name holds up to 255 characters).
    name: str = Field(..., min_length=1, max_length=255)


class ProductNameResponse(BaseModel):
    name: str


class CategoryNameRequest(BaseModel):
    # The Arabic name as staff saved it (categories.name holds up to 100 characters).
    name: str = Field(..., min_length=1, max_length=100)


class BranchTextRequest(BaseModel):
    field: Literal["name", "address", "description"]
    # Laravel shows longer text in Arabic without asking (Store::TRANSLATABLE_LENGTH).
    text: str = Field(..., max_length=2000)

    @model_validator(mode="after")
    def check_arabic_source(self):
        if self.field == "name" and len(self.text) > 255:
            raise ValueError("Branch names cannot exceed 255 characters.")
        if not any(c.isalpha() and unicodedata.name(c, "").startswith("ARABIC ") for c in self.text):
            raise ValueError("Expected text containing Arabic letters.")
        return self


class BranchTextResponse(BaseModel):
    text: str


class HealthResponse(BaseModel):
    status: str
    kb_size: int
    model: str


def retrieval_query(message: str, history: list[dict]) -> str:
    """A short reply ("OK", "1") searches together with the previous question."""
    if is_decisive(message):
        return message
    for turn in reversed(history):
        if turn.get("role") == "user" and turn.get("content"):
            return f"{turn['content']} {message}"
    return message


# ── App ────────────────────────────────────────────────────

def create_app(warmup: bool = True) -> FastAPI:
    """Build the API. `warmup` loads the embedding model at startup."""

    @asynccontextmanager
    async def lifespan(_app: FastAPI):
        # Like the scene and visual-search services, stop at startup rather than run open
        # or answer every chat with an error.
        require_settings(settings)
        if warmup:
            try:
                get_embedding_service()
            except Exception:
                # /health reports "degraded" until the index can be opened.
                logger.exception("create_app: embedding service failed to load at startup")
        yield

    app = FastAPI(
        title="Damascene Art Chatbot API",
        description="RAG-powered bilingual chatbot for Damascene Art",
        version="1.1.0",
        lifespan=lifespan,
    )

    # CORS: when origins contains "*", credentials must be False per the CORS spec
    # (browsers reject the wildcard+credentials combination).
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.CORS_ORIGINS,
        allow_credentials="*" not in settings.CORS_ORIGINS,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    @app.exception_handler(ChatbotError)
    async def chatbot_error(_request: Request, exc: ChatbotError):
        return JSONResponse(
            status_code=exc.status_code,
            content={"detail": {"code": exc.code, "message": exc.message}},
        )

    @app.post("/chat", response_model=ChatResponse, dependencies=[Depends(require_api_key)])
    async def chat(
        request: ChatRequest,
        response: Response,
        embeddings: EmbeddingService = Depends(get_embedding_service),
        llm: LLMService = Depends(get_llm_service),
    ):
        """Receive a message, retrieve context, generate the reply."""
        history = request.conversation_history
        language = resolve_session_language(request.message, history)

        try:
            contexts = embeddings.search(retrieval_query(request.message, history))
        except Exception as exc:
            logger.error("chat: retrieval failed (session=%s, cause=%s)", request.session_id, type(exc).__name__)
            raise RetrievalUnavailableError() from None

        agents = [AGENTS[name] for name in request.agents if name in AGENTS]
        current = request.message
        if agents and (shown := references(agents, history, request.page_product)):
            current = f"Reference data:\n{shown}\n\nCurrent message:\n{as_data(request.message)}"
        messages = llm.build_messages(current, contexts, history, language, rules(agents))
        amounts = store_amounts(messages[0]["content"])
        # In a thread: another customer's question, or an agent's step, does not wait for this model call.
        reply = await run_in_threadpool(llm.answer, messages, hand_over_tools(agents))
        if reply.usage:
            response.headers["X-Assistant-Usage"] = json.dumps(reply.usage)
        handover = None
        if reply.tool:
            said, name = reply.arguments or {}, reply.tool.removeprefix(PREFIX)
            # A name that the model made up brings no details, and Laravel does not know it either.
            asked_for = AGENTS[name].details if name in AGENTS else {}
            handover = Handover(agent=name, also=str(said.get("also_answer") or ""), details={detail: str(said.get(detail) or "") for detail in asked_for})
        return ChatResponse(
            response="" if handover else reply.text, session_id=request.session_id, language=language, handover=handover, store_amounts=amounts,
        )

    def add_agent(agent: Agent):
        @app.post(f"/agents/{agent.name}", response_model=StepResponse, dependencies=[Depends(require_api_key)], name=f"agent_{agent.name}")
        def step(request: agent.request, response: Response, llm: LLMService = Depends(get_llm_service)):
            """One step of an agent: the tool that its model chose. Laravel carries it out and asks again (ADR 0067).

            A plain `def`, so FastAPI runs the blocking model call in its thread pool.
            """
            choice = llm.choose(agent.messages(request), agent.tools(request))
            if choice.usage:
                response.headers["X-Assistant-Usage"] = json.dumps(choice.usage)
            return StepResponse(tool=choice.tool, arguments=choice.arguments)

    for agent in AGENTS.values():
        if agent.tools:
            add_agent(agent)

    @app.post("/translate/product-name", response_model=ProductNameResponse, dependencies=[Depends(require_api_key)])
    def translate_product_name(request: ProductNameRequest, llm: LLMService = Depends(get_llm_service)):
        """The English name of a product whose staff wrote only the Arabic one (#264).

        Laravel calls it from its queue (TranslateProductName), never from a page request.
        A plain `def`, so FastAPI runs the blocking model call in its thread pool.
        """
        return ProductNameResponse(name=llm.translate_product_name(request.name))

    @app.post("/translate/category-name", response_model=ProductNameResponse, dependencies=[Depends(require_api_key)])
    def translate_category_name(request: CategoryNameRequest, llm: LLMService = Depends(get_llm_service)):
        """The English name of a category whose staff wrote only the Arabic one (#327).

        Like /translate/product-name: Laravel's queue (TranslateCategoryName) calls it, and a
        plain `def` runs the model call in the thread pool.
        """
        return ProductNameResponse(name=llm.translate_category_name(request.name))

    @app.post("/translate/branch-text", response_model=BranchTextResponse, dependencies=[Depends(require_api_key)])
    def translate_branch_text(request: BranchTextRequest, llm: LLMService = Depends(get_llm_service)):
        return BranchTextResponse(text=llm.translate_branch_text(request.field, request.text))

    @app.get("/health", response_model=HealthResponse)
    async def health():
        """Readiness: ok only with a loaded KB and a configured LLM, else 503."""
        try:
            kb_size = get_dependency(app, get_embedding_service)().count()
        except Exception as exc:
            logger.error("health: knowledge base unavailable (cause=%s)", type(exc).__name__)
            kb_size = 0
        llm = get_dependency(app, get_llm_service)()
        healthy = kb_size > 0 and llm.configured
        body = HealthResponse(status="ok" if healthy else "degraded", kb_size=kb_size, model=llm.model)
        return JSONResponse(status_code=200 if healthy else 503, content=body.model_dump())

    @app.post("/ingest", dependencies=[Depends(require_api_key)])
    async def ingest(force: bool = False, embeddings: EmbeddingService = Depends(get_embedding_service)):
        """Trigger KB ingestion (admin endpoint). `?force=true` rebuilds the index."""
        try:
            embeddings.ingest_knowledge_base(force=force)
        except Exception as exc:
            logger.error("ingest: failed (cause=%s)", type(exc).__name__)
            raise HTTPException(status_code=500, detail="Ingestion failed") from None
        return {"status": "ok", "documents": embeddings.count()}

    @app.post("/search", dependencies=[Depends(require_api_key)])
    async def search(query: str, top_k: int = 5, embeddings: EmbeddingService = Depends(get_embedding_service)):
        """Debug endpoint: search the KB without generating a response."""
        return {"query": query, "results": embeddings.search(query, top_k=top_k)}

    return app


def get_dependency(app: FastAPI, dependency):
    """The dependency as overridden for this app (tests swap in fakes)."""
    return app.dependency_overrides.get(dependency, dependency)


app = create_app()

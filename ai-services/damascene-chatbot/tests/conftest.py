"""Fakes for the chatbot tests.

Nothing here loads sentence-transformers, chromadb or a real LLM: the
service takes its encoder, vector store client and OpenAI-compatible client
as constructor arguments, and the tests hand it these stand-ins.
"""

import json

import httpx
import pytest
from fastapi.testclient import TestClient

from app.config import settings
from app.embeddings import EmbeddingService
from app.llm import LLMService
from app.main import create_app, get_embedding_service, get_llm_service

FAKE_KEY = "sk-test-secret-key-never-leak"
# The key Laravel shares with the service; the service refuses to start without one.
SERVICE_KEY = "test-shared-service-key"


@pytest.fixture(autouse=True)
def _test_service_key(monkeypatch):
    """Tests use their own shared key, never the one in a developer's .env (loaded at import)."""
    monkeypatch.setattr(settings, "API_KEY", SERVICE_KEY)
FAKE_BASE_URL = "https://llm.provider.invalid/v1/"


class FakeEncoder:
    """Maps text to a tiny deterministic vector."""

    def __init__(self):
        self.calls = 0

    def encode(self, text, normalize_embeddings=True):
        self.calls += 1
        return FakeVector([float(len(text) % 7), 1.0])


class FakeVector(list):
    def tolist(self):
        return list(self)


class FakeCollection:
    def __init__(self):
        self.rows = {}

    def count(self):
        return len(self.rows)

    def add(self, ids, documents, embeddings, metadatas):
        for row_id, document, embedding, metadata in zip(ids, documents, embeddings, metadatas):
            self.rows[row_id] = {"document": document, "embedding": embedding, "metadata": metadata}

    def query(self, query_embeddings, n_results):
        rows = list(self.rows.values())[:n_results]
        return {
            "metadatas": [[row["metadata"] for row in rows]],
            "distances": [[0.1 for _ in rows]],
        }


class FakeChromaClient:
    def __init__(self):
        self.collections = {}
        self.deleted = []

    def get_or_create_collection(self, name, metadata=None):
        return self.collections.setdefault(name, FakeCollection())

    def delete_collection(self, name):
        self.deleted.append(name)
        self.collections.pop(name, None)


class FakeChunk:
    def __init__(self, text):
        delta = type("Delta", (), {"content": text})()
        self.choices = [type("Choice", (), {"delta": delta})()]


class FakeToolChunk(FakeChunk):
    """A piece of a call, with the name on the first piece only."""

    def __init__(self, name, arguments, **fields):
        super().__init__(None)
        function = type("Function", (), {"name": name, "arguments": arguments})()
        self.choices[0].delta.tool_calls = [type("ToolCall", (), {**fields, "function": function})()]


class FakeCompletions:
    def __init__(self, owner):
        self.owner = owner

    def create(self, **kwargs):
        self.owner.calls.append(kwargs)
        if self.owner.error is not None:
            raise self.owner.error
        if self.owner.chunks is not None:
            return iter(self.owner.chunks)
        if self.owner.tool_call is not None:
            name, arguments = self.owner.tool_call
            text = arguments if isinstance(arguments, str) else json.dumps(arguments, ensure_ascii=False)
            return iter([FakeToolChunk(name, text[:7], index=0), FakeToolChunk(None, text[7:], index=0)])
        return iter([FakeChunk(part) for part in self.owner.reply_parts])


class FakeLLMClient:
    """Duck-types openai.OpenAI().chat.completions.create(stream=True)."""

    def __init__(self, reply_parts=("أهلاً ", "بكم"), error=None, tool_call=None, chunks=None):
        self.chunks = chunks
        self.reply_parts = list(reply_parts)
        self.tool_call = tool_call
        self.error = error
        self.calls = []
        # The limits that each caller asked for, as `with_options` got them.
        self.limits = []
        self.chat = type("Chat", (), {})()
        self.chat.completions = FakeCompletions(self)

    def with_options(self, **limits):
        self.limits.append(limits)
        return self

    @property
    def last_messages(self):
        return self.calls[-1]["messages"]


class FakeEmbeddingService:
    def __init__(self, kb_size=2046, contexts=None, broken=False):
        self.kb_size = kb_size
        self.contexts = contexts if contexts is not None else []
        self.broken = broken
        self.queries = []

    def count(self):
        if self.broken:
            raise RuntimeError("vector store unavailable")
        return self.kb_size

    def search(self, query, top_k=None):
        self.queries.append(query)
        return self.contexts


def provider_response(status):
    request = httpx.Request("POST", FAKE_BASE_URL + "chat/completions")
    return httpx.Response(status, request=request, json={"error": {"message": f"raw provider text {FAKE_KEY}"}})


@pytest.fixture
def fake_llm_client():
    return FakeLLMClient()


@pytest.fixture
def fake_embeddings():
    return FakeEmbeddingService()


@pytest.fixture
def make_client():
    def build(llm_client=None, embeddings=None, api_key=FAKE_KEY):
        app = create_app(warmup=False)
        llm = LLMService(client=llm_client, api_key=api_key, base_url=FAKE_BASE_URL, model="fake-model")
        app.dependency_overrides[get_llm_service] = lambda: llm
        app.dependency_overrides[get_embedding_service] = lambda: embeddings or FakeEmbeddingService()
        return TestClient(app, headers={"X-API-Key": SERVICE_KEY})

    return build


@pytest.fixture
def embedding_service_factory():
    def build(client=None, encoder=None):
        return EmbeddingService(encoder=encoder or FakeEncoder(), client=client or FakeChromaClient())

    return build

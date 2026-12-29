import httpx
import openai
import pytest

from app.prompts import get_system_prompt
from tests.conftest import FAKE_BASE_URL, FAKE_KEY, FakeEmbeddingService, FakeLLMClient, provider_response

CHAT = {"message": "ما هي طرق الدفع؟", "session_id": "web-1"}
STEP = {**CHAT, "language": "ar"}
ENDPOINTS = [
    ("/chat", CHAT),
    ("/agents/products", {**STEP, "categories": [], "shown_before": []}),
    ("/agents/orders", {**STEP, "today": "2026-12-29", "orders": []}),
]


def assert_no_leak(response):
    body = response.text
    assert FAKE_KEY not in body
    assert "llm.provider.invalid" not in body
    assert "raw provider text" not in body


def test_requests_without_the_shared_key_are_refused(make_client):
    client = make_client(llm_client=FakeLLMClient(reply_parts=["لا"]))

    missing = client.post("/chat", json=CHAT, headers={"X-API-Key": ""})
    wrong = client.post("/chat", json=CHAT, headers={"X-API-Key": "not-the-shared-key"})

    assert missing.status_code == 401
    assert wrong.status_code == 401


def test_answer_is_returned(make_client):
    client = make_client(llm_client=FakeLLMClient(reply_parts=["الدفع ", "عند الاستلام."]))

    response = client.post("/chat", json=CHAT)

    assert response.status_code == 200
    assert response.json() == {
        "response": "الدفع عند الاستلام.", "session_id": "web-1", "language": "ar", "handover": None, "store_amounts": [],
    }


def test_earlier_turns_reach_the_model_in_order(make_client):
    llm = FakeLLMClient(reply_parts=["Noted."])
    client = make_client(llm_client=llm)
    history = [
        {"role": "user", "content": "I prefer white mother-of-pearl on dark walnut"},
        {"role": "assistant", "content": "A lovely, calm combination."},
        {"role": "user", "content": "It is a gift for my sister"},
        {"role": "assistant", "content": "Then a jewellery box may suit her."},
    ]

    response = client.post("/chat", json={"message": "Which piece do you recommend?", "session_id": "s", "conversation_history": history})

    assert response.status_code == 200
    sent = llm.last_messages
    assert sent[0]["role"] == "system"
    assert sent[1:] == history + [{"role": "user", "content": "Which piece do you recommend?"}]


@pytest.mark.parametrize("reply", ["1", "OK", "شكراً"])
def test_short_reply_keeps_an_english_session_in_english(make_client, reply):
    llm = FakeLLMClient(reply_parts=["You're welcome."])
    client = make_client(llm_client=llm)
    history = [
        {"role": "user", "content": "Do you have a calm gift for my mother?"},
        {"role": "assistant", "content": "A white mother-of-pearl box would suit her."},
    ]

    client.post("/chat", json={"message": reply, "session_id": "s", "conversation_history": history})

    system = llm.last_messages[0]["content"]
    assert system.startswith(get_system_prompt("en"))
    assert "Reply in English" in system


def test_a_requested_language_reaches_both_the_model_and_the_shop_on_handover(make_client):
    llm = FakeLLMClient(tool_call=("hand_over_to_orders", {}))
    client = make_client(llm_client=llm)
    history = [{"role": "user", "content": "Where is my order?"}]
    response = client.post("/chat", json={**CHAT, "message": "أجب بالعربية", "conversation_history": history, "agents": ["orders"]})

    assert response.json()["language"] == "ar"
    assert response.json()["handover"]["agent"] == "orders"
    assert llm.last_messages[0]["content"].startswith(get_system_prompt("ar"))


def test_arabic_session_gets_the_arabic_prompt(make_client):
    llm = FakeLLMClient()
    client = make_client(llm_client=llm)

    client.post("/chat", json=CHAT)

    system = llm.last_messages[0]["content"]
    assert system.startswith(get_system_prompt("ar"))
    assert "Reply in elegant, clear Modern Standard Arabic" in system


def test_short_reply_searches_with_the_previous_question(make_client):
    embeddings = FakeEmbeddingService()
    client = make_client(llm_client=FakeLLMClient(), embeddings=embeddings)
    history = [{"role": "user", "content": "How do returns work?"}, {"role": "assistant", "content": "..."}]

    client.post("/chat", json={"message": "OK", "session_id": "s", "conversation_history": history})

    assert embeddings.queries == ["How do returns work? OK"]


@pytest.mark.parametrize(("path", "body"), ENDPOINTS)
def test_missing_api_key_is_a_503_not_an_apology(make_client, path, body, caplog):
    client = make_client(llm_client=None, api_key="")

    response = client.post(path, json=body)

    assert response.status_code == 503
    assert response.json()["detail"]["code"] == "llm_not_configured"
    assert "LLMNotConfiguredError" in caplog.text
    assert "status=503" in caplog.text


@pytest.mark.parametrize(("path", "body"), ENDPOINTS)
@pytest.mark.parametrize(
    ("error", "status", "code"),
    [
        (openai.AuthenticationError("bad key " + FAKE_KEY, response=provider_response(401), body=None), 502, "provider_auth"),
        (openai.PermissionDeniedError("denied", response=provider_response(403), body=None), 502, "provider_auth"),
        (openai.RateLimitError("quota " + FAKE_KEY, response=provider_response(429), body=None), 429, "provider_rate_limited"),
        (openai.InternalServerError("overloaded", response=provider_response(503), body=None), 503, "provider_unavailable"),
        (openai.APIConnectionError(request=httpx.Request("POST", FAKE_BASE_URL)), 503, "provider_unavailable"),
        (openai.APITimeoutError(request=httpx.Request("POST", FAKE_BASE_URL)), 504, "provider_timeout"),
        (openai.BadRequestError("bad model", response=provider_response(400), body=None), 502, "provider_error"),
        (openai.APIStatusError("billing", response=provider_response(402), body=None), 502, "provider_error"),
        (openai.NotFoundError("gone", response=provider_response(404), body=None), 502, "provider_error"),
        (openai.APIStatusError("timeout", response=provider_response(408), body=None), 504, "provider_timeout"),
        (openai.InternalServerError("raw provider text", response=provider_response(500), body=None), 503, "provider_unavailable"),
    ],
)
def test_provider_errors_keep_their_meaning(make_client, path, body, error, status, code, caplog):
    client = make_client(llm_client=FakeLLMClient(error=error))

    response = client.post(path, json=body)

    assert response.status_code == status
    assert response.json()["detail"]["code"] == code
    assert_no_leak(response)
    assert f"cause={type(error).__name__}, status={getattr(error, 'status_code', status)}" in caplog.text
    assert FAKE_KEY not in caplog.text
    assert "raw provider text" not in caplog.text
    assert FAKE_BASE_URL not in caplog.text


def test_empty_completion_is_an_error(make_client):
    client = make_client(llm_client=FakeLLMClient(reply_parts=["", "  "]))

    response = client.post("/chat", json=CHAT)

    assert response.status_code == 502
    assert response.json()["detail"]["code"] == "provider_empty"


def test_vector_store_failure_is_a_503(make_client):
    embeddings = FakeEmbeddingService()

    def broken_search(*args, **kwargs):
        raise RuntimeError("chroma down")

    embeddings.search = broken_search
    client = make_client(llm_client=FakeLLMClient(), embeddings=embeddings)

    response = client.post("/chat", json=CHAT)

    assert response.status_code == 503
    assert response.json()["detail"]["code"] == "retrieval_unavailable"


@pytest.mark.parametrize("message", ["", "x" * 501])
def test_invalid_message_is_422(make_client, message):
    client = make_client(llm_client=FakeLLMClient())

    assert client.post("/chat", json={"message": message, "session_id": "s"}).status_code == 422


def test_health_is_ok_with_a_loaded_knowledge_base(make_client):
    client = make_client(embeddings=FakeEmbeddingService(kb_size=2046))

    response = client.get("/health")

    assert response.status_code == 200
    assert response.json() == {"status": "ok", "kb_size": 2046, "model": "fake-model"}


def test_health_is_degraded_with_an_empty_knowledge_base(make_client):
    client = make_client(embeddings=FakeEmbeddingService(kb_size=0))

    response = client.get("/health")

    assert response.status_code == 503
    assert response.json()["status"] == "degraded"
    assert response.json()["kb_size"] == 0


def test_health_is_degraded_when_the_vector_store_fails(make_client):
    client = make_client(embeddings=FakeEmbeddingService(broken=True))

    response = client.get("/health")

    assert response.status_code == 503
    assert response.json()["status"] == "degraded"


def test_health_is_degraded_without_an_llm_key(make_client):
    client = make_client(api_key="", embeddings=FakeEmbeddingService(kb_size=2046))

    response = client.get("/health")

    assert response.status_code == 503
    assert response.json()["status"] == "degraded"

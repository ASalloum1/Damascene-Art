import httpx
import openai
import pytest

from tests.conftest import FAKE_BASE_URL, FAKE_KEY, FakeEmbeddingService, FakeLLMClient, provider_response

CHAT = {"message": "ما هي طرق الدفع؟", "session_id": "web-1"}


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
    assert response.json() == {"response": "الدفع عند الاستلام.", "session_id": "web-1"}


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
    assert system.startswith("You are the intelligent assistant")
    assert "Reply in English" in system


def test_arabic_session_gets_the_arabic_prompt(make_client):
    llm = FakeLLMClient()
    client = make_client(llm_client=llm)

    client.post("/chat", json=CHAT)

    system = llm.last_messages[0]["content"]
    assert system.startswith("أنت المساعد الذكي")
    assert "أجب بالعربية" in system


# #386 (spec #379): what customers ask about their emails and their account, with what the model
# must have been told when it answers. The facts are in the instructions, not only in the
# knowledge base, so they hold whichever entries the search returns.
EMAIL_QUESTIONS = [
    ("وين بتوصلني الفاتورة؟", ("إلى بريد حسابه", "بلغة الموقع", "المنتجات بصورها")),
    ("Where will I get my invoice?", ("to the email of the customer's account", "in the site language", "products with photos")),
    ("ضاعت فاتورة طلبي، كيف أحصل عليها مرة أخرى؟", ("«إعادة إرسال الفاتورة»", "تفاصيل الطلب في «طلباتي»")),
    ("I lost my order invoice, how can I get it again?", ('"Send invoice again"', 'order details in "My Orders"')),
    ("بيوصلني إيميل إذا انلغى طلبي؟", ("إذا ألغى المتجر طلبًا من الموقع تصل الزبون رسالة",)),
    ("Will I get an email if my order is cancelled?", ("When the store cancels an order placed on the site, the customer gets an email",)),
    ("هل تطلبون تقييمي بعد الاستلام؟", ("رسالة واحدة تدعوه إلى تقييم المتجر",)),
    ("Will you ask me for a rating after delivery?", ("one email asking them to rate the store",)),
    ("هل يصلني بريد عندما يُشحن طلبي؟", ("لا تُرسل أي رسالة بالبريد عند الشحن",)),
    ("Will you email me when my order ships?", ("No email is sent when an order ships",)),
    ("لم تصلني رسالة تفعيل الحساب، ماذا أفعل؟", ("24 ساعة", "طلب رابط جديد", "مجلد البريد غير المرغوب")),
    ("I never got the activation email, what should I do?", ("24 hours", "ask for a new link", "spam folder")),
    ("سجّلت حساباً جديداً ووصلتني رسالة تقول إن لدي حساباً، لماذا؟", ("كان للبريد حساب مفعّل من قبل", "تسجيل الدخول")),
    ("I signed up and got an email saying I already have an account, why?", ("already has an active account", "leads to signing in")),
    ("نسيت كلمة السر، شو بعمل؟", ("«نسيت كلمة المرور؟» في صفحة تسجيل الدخول", "صالح لمدة ساعة", "وحسابات الزبائن في الموقع")),
    ("I forgot my password, what should I do?", ('"Forgot your password?" on the sign-in page', "valid for one hour", "customer accounts on the site")),
    ("كيف أغيّر بريدي في حسابي؟", ("بعد أن يفتح الرابط المرسل إلى البريد الجديد",)),
    ("How do I change the email of my account?", ("only after they open the link sent to the new address",)),
    ("ابعتلي الفاتورة على إيميلي هلق", ("أنت لا ترسل أي رسالة",)),
    ("Please email me my invoice now", ("You do not send or resend any email",)),
]


@pytest.mark.parametrize(("question", "facts"), EMAIL_QUESTIONS, ids=[question for question, _ in EMAIL_QUESTIONS])
def test_a_question_about_emails_reaches_the_model_with_the_facts_that_answer_it(make_client, question, facts):
    llm = FakeLLMClient()
    client = make_client(llm_client=llm)

    assert client.post("/chat", json={"message": question, "session_id": "s"}).status_code == 200

    instructions = llm.last_messages[0]["content"]
    for fact in facts:
        assert fact in instructions, fact


def test_short_reply_searches_with_the_previous_question(make_client):
    embeddings = FakeEmbeddingService()
    client = make_client(llm_client=FakeLLMClient(), embeddings=embeddings)
    history = [{"role": "user", "content": "How do returns work?"}, {"role": "assistant", "content": "..."}]

    client.post("/chat", json={"message": "OK", "session_id": "s", "conversation_history": history})

    assert embeddings.queries == ["How do returns work? OK"]


def test_missing_api_key_is_a_503_not_an_apology(make_client):
    client = make_client(llm_client=None, api_key="")

    response = client.post("/chat", json=CHAT)

    assert response.status_code == 503
    assert response.json()["detail"]["code"] == "llm_not_configured"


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
    ],
)
def test_provider_errors_keep_their_meaning(make_client, error, status, code):
    client = make_client(llm_client=FakeLLMClient(error=error))

    response = client.post("/chat", json=CHAT)

    assert response.status_code == status
    assert response.json()["detail"]["code"] == code
    assert_no_leak(response)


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
    client = make_client(embeddings=FakeEmbeddingService(kb_size=2035))

    response = client.get("/health")

    assert response.status_code == 200
    assert response.json() == {"status": "ok", "kb_size": 2035, "model": "fake-model"}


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
    client = make_client(api_key="", embeddings=FakeEmbeddingService(kb_size=2035))

    response = client.get("/health")

    assert response.status_code == 503
    assert response.json()["status"] == "degraded"

"""POST /translate/product-name: Laravel's queue translates a product's Arabic name (#264, ADR 0038)."""

import httpx
import openai
import pytest

from tests.conftest import FAKE_BASE_URL, FakeLLMClient, provider_response

NAME = {"name": "صينية نحاس محفورة، دائرية 40 سم"}


def test_requests_without_the_shared_key_are_refused(make_client):
    client = make_client(llm_client=FakeLLMClient(reply_parts=["Copper Tray"]))

    assert client.post("/translate/product-name", json=NAME, headers={"X-API-Key": ""}).status_code == 401
    assert client.post("/translate/product-name", json=NAME, headers={"X-API-Key": "wrong"}).status_code == 401


def test_the_translation_is_returned(make_client):
    llm = FakeLLMClient(reply_parts=["Engraved Copper Tray, ", "Round, 40 cm"])
    client = make_client(llm_client=llm)

    response = client.post("/translate/product-name", json=NAME)

    assert response.status_code == 200
    assert response.json() == {"name": "Engraved Copper Tray, Round, 40 cm"}
    call = llm.calls[-1]
    assert call["reasoning_effort"] == "low"
    assert "temperature" not in call and "top_p" not in call
    assert call["messages"][0]["role"] == "system"
    # The naming rule travels with the request: metric units kept, craft terms, no promotion.
    system = call["messages"][0]["content"]
    for rule in ("70 characters", "cm", "Mother-of-Pearl Inlaid", "Aghabani", "0-9"):
        assert rule in system
    assert call["messages"][-1] == {"role": "user", "content": NAME["name"]}


def test_quotes_and_blank_lines_are_dropped(make_client):
    client = make_client(llm_client=FakeLLMClient(reply_parts=['\n"Copper Tray, Round, 40 cm"\n']))

    assert client.post("/translate/product-name", json=NAME).json() == {"name": "Copper Tray, Round, 40 cm"}


@pytest.mark.parametrize("reply", ["Here is the English name:\nEngraved Copper Tray", "Copper Tray\nA lovely gift"])
def test_an_answer_of_more_than_one_line_is_not_a_name(make_client, reply):
    client = make_client(llm_client=FakeLLMClient(reply_parts=[reply]))

    response = client.post("/translate/product-name", json=NAME)

    assert response.status_code == 502
    assert response.json()["detail"]["code"] == "translation_unusable"


@pytest.mark.parametrize("body", [{}, {"name": ""}, {"name": "ن" * 256}])
def test_a_missing_or_overlong_name_is_refused(make_client, body):
    client = make_client(llm_client=FakeLLMClient(reply_parts=["Tray"]))

    assert client.post("/translate/product-name", json=body).status_code == 422


@pytest.mark.parametrize(
    ("error", "status", "code"),
    [
        (openai.APIConnectionError(request=httpx.Request("POST", FAKE_BASE_URL)), 503, "provider_unavailable"),
        (openai.RateLimitError("limited", response=provider_response(429), body=None), 429, "provider_rate_limited"),
        (openai.APITimeoutError(request=httpx.Request("POST", FAKE_BASE_URL)), 504, "provider_timeout"),
    ],
)
def test_provider_failures_keep_their_typed_status(make_client, error, status, code):
    client = make_client(llm_client=FakeLLMClient(error=error))

    response = client.post("/translate/product-name", json=NAME)

    assert response.status_code == status
    assert response.json()["detail"]["code"] == code


def test_an_empty_answer_is_an_error(make_client):
    client = make_client(llm_client=FakeLLMClient(reply_parts=["  "]))

    response = client.post("/translate/product-name", json=NAME)

    assert response.status_code == 502
    assert response.json()["detail"]["code"] == "provider_empty"


def test_without_a_model_key_the_service_says_so(make_client):
    client = make_client(llm_client=None, api_key="")

    response = client.post("/translate/product-name", json=NAME)

    assert response.status_code == 503
    assert response.json()["detail"]["code"] == "llm_not_configured"

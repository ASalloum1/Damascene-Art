"""Branch translations for the customer directory, with a fake model."""

import openai
import pytest

from tests.conftest import FAKE_KEY, SERVICE_KEY, FakeLLMClient, provider_response

ROUTE = "/translate/branch-text"


@pytest.mark.parametrize(
    ("field", "source", "reply", "rule"),
    [
        ("name", "فرع السوق", "Souq Branch", "short"),
        ("address", "شارع الثورة، دمشق", "Al-Thawra Street, Damascus", "Latin"),
        ("description", "حرف يدوية\nمن دمشق", "Handicrafts\nfrom Damascus", "line breaks"),
    ],
)
def test_translates_one_field_under_its_own_rule(make_client, field, source, reply, rule):
    llm = FakeLLMClient(reply_parts=[reply])
    client = make_client(llm_client=llm)

    response = client.post(ROUTE, json={"field": field, "text": source})

    assert response.status_code == 200
    assert response.json() == {"text": reply}
    system, user = llm.last_messages
    assert system["role"] == "system"
    assert field in system["content"] and rule in system["content"]
    assert user == {"role": "user", "content": source}
    assert llm.calls[0]["reasoning_effort"] == "low"
    assert "temperature" not in llm.calls[0] and "top_p" not in llm.calls[0]


def test_requires_the_shared_key_and_keeps_provider_secrets_private(make_client, caplog):
    error = openai.AuthenticationError(FAKE_KEY, response=provider_response(401), body=None)
    llm = FakeLLMClient(error=error)
    client = make_client(llm_client=llm)
    body = {"field": "name", "text": "فرع السوق"}

    for key in ("", "wrong"):
        assert client.post(ROUTE, json=body, headers={"X-API-Key": key}).status_code == 401
    assert not llm.calls

    response = client.post(ROUTE, json=body)
    assert response.status_code == 502
    for key in (SERVICE_KEY, FAKE_KEY):
        assert key not in response.text + caplog.text


@pytest.mark.parametrize(
    ("field", "reply"),
    [
        ("name", "Souq\nBranch"),
        ("name", "N" * 71),
        ("name", "Here is the English name: Souq"),
        ("address", "Souq\nDamascus"),
        ("address", "Souq, دمشق"),
        ("address", "English translation: Damascus"),
        ("description", "Here is the translation:\nSouq"),
        ("description", "Sure!\nSouq"),
        ("description", "Translated text:\nSouq"),
        ("description", "Here you go:\nSouq"),
        ("address", "This is the translation: Damascus"),
        ("description", "Here's your English description:\nSouq"),
        ("name", "Translation: Souq"),
        ("name", "Here is the translation\nSouq"),
        ("name", "Here is the translated name: Souq"),
        ("description", "Here's the English version:\nSouq"),
        ("address", "Here is the English translation of the address: Damascus"),
        ("name", "Here is the branch name: Souq"),
        ("description", "Here are the translations:\nSouq"),
        ("description", "D" * 37),  # 12 Arabic characters, at most 36 translated.
    ],
)
def test_refuses_unusable_answers(make_client, field, reply):
    client = make_client(llm_client=FakeLLMClient(reply_parts=[reply]))
    response = client.post(ROUTE, json={"field": field, "text": "ن" * 12})
    assert response.status_code == 502
    assert response.json()["detail"]["code"] == "translation_unusable"


@pytest.mark.parametrize(
    ("field", "reply"),
    [
        ("description", "Here is our oldest branch in Damascus."),
        ("description", "Here are copper, brass and wood crafts."),
        ("name", "Translation services and crafts"),
        ("description", "Here is what we offer: copper and brass."),
        ("description", "Translations of old books: a reading corner."),
    ],
)
def test_accepts_translations_that_start_with_intro_words(make_client, field, reply):
    client = make_client(llm_client=FakeLLMClient(reply_parts=[reply]))
    response = client.post(ROUTE, json={"field": field, "text": "ن" * 40})
    assert response.status_code == 200
    assert response.json() == {"text": reply}


@pytest.mark.parametrize("text", ["", "Damascus 123", "ن" * 256])
def test_only_arabic_names_that_fit_the_store_field_reach_the_model(make_client, text):
    llm = FakeLLMClient(reply_parts=["Damascus"])
    client = make_client(llm_client=llm)
    assert client.post(ROUTE, json={"field": "name", "text": text}).status_code == 422
    assert not llm.calls


@pytest.mark.parametrize("field", ["address", "description"])
def test_long_addresses_and_descriptions_never_reach_the_model(make_client, field):
    llm = FakeLLMClient(reply_parts=["Damascus"])
    client = make_client(llm_client=llm)
    assert client.post(ROUTE, json={"field": field, "text": "ن" * 2001}).status_code == 422
    assert not llm.calls
    assert client.post(ROUTE, json={"field": field, "text": "ن" * 2000}).status_code != 422

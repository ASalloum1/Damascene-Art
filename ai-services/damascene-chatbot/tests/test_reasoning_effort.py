import pytest

from app.llm import LLMService
from tests.conftest import FAKE_BASE_URL, FAKE_KEY, FakeLLMClient


def generate(llm):
    return llm.answer(llm.build_messages("كيف بقدر ادفع؟", [], [], "ar"), []).text


def test_plain_answers_default_to_helium_with_low_effort():
    client = FakeLLMClient()
    generate(LLMService(client=client))

    call = client.calls[-1]
    assert call["model"] == "gemini-helium"
    assert call["reasoning_effort"] == "low"
    assert "temperature" not in call and "top_p" not in call


def test_the_configured_reasoning_effort_is_sent_to_the_provider():
    client = FakeLLMClient()
    llm = LLMService(client=client, api_key=FAKE_KEY, base_url=FAKE_BASE_URL, model="fake-model", reasoning_effort="minimal")

    generate(llm)

    assert client.calls[-1]["reasoning_effort"] == "minimal"


@pytest.mark.parametrize("value", ["", "default"])
def test_an_empty_or_default_reasoning_effort_leaves_the_provider_default(value):
    client = FakeLLMClient()
    llm = LLMService(client=client, api_key=FAKE_KEY, base_url=FAKE_BASE_URL, model="fake-model", reasoning_effort=value)

    generate(llm)

    assert "reasoning_effort" not in client.calls[-1]

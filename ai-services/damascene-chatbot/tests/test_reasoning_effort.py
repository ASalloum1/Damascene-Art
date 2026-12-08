import asyncio

import pytest

from app.config import settings
from app.llm import LLMService
from tests.conftest import FAKE_BASE_URL, FAKE_KEY, FakeLLMClient


def generate(llm):
    return asyncio.run(llm.generate_response("كيف بقدر ادفع؟", [], [], "ar"))


def test_reasoning_effort_defaults_to_low():
    # NFR-P06: `low` halved the live median (7.5 s to 3.6 s) with policy answers unchanged.
    assert settings.LLM_REASONING_EFFORT == "low"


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

import json
import logging
from types import SimpleNamespace

import pytest

from app.llm import LLMService
from tests.conftest import FakeChunk, FakeLLMClient, FakeToolChunk
from tests.test_agents import ASK, STEP


@pytest.mark.parametrize("fields", [{"index": 0}, {"index": None}, {}], ids=["zero", "null", "absent"])
def test_one_complete_call_in_a_chunk(fields):
    client = FakeLLMClient(chunks=[FakeToolChunk("search_products", '{"words":"box"}', **fields)])

    reply = LLMService(client=client).answer([], [])

    assert (reply.tool, reply.arguments) == ("search_products", {"words": "box"})


def test_parallel_calls_keep_their_own_arguments():
    first = FakeToolChunk("search_products", '{"words":', index=0)
    second = FakeToolChunk("show_products", '{"picks":', index=1)
    first.choices[0].delta.tool_calls.extend(second.choices[0].delta.tool_calls)
    client = FakeLLMClient(chunks=[first, FakeToolChunk(None, '[]}', index=1), FakeToolChunk(None, '"box"}', index=0)])

    reply = LLMService(client=client).answer([], [])

    assert (reply.tool, reply.arguments) == ("search_products", {"words": "box"})


@pytest.mark.parametrize("index", [None, 0])
def test_a_second_call_with_the_same_index_cannot_append_to_the_first(index):
    client = FakeLLMClient(chunks=[
        FakeToolChunk("search_products", '{"words":"box"}', index=index),
        FakeToolChunk("show_products", '{"picks":', index=index),
        FakeToolChunk(None, '[]}', index=index),
    ])

    reply = LLMService(client=client).answer([], [])

    assert (reply.tool, reply.arguments) == ("search_products", {"words": "box"})


def test_usage_without_choices_counts_thinking_and_names_the_served_model(caplog):
    usage = SimpleNamespace(prompt_tokens=21, completion_tokens=2, total_tokens=30)
    client = FakeLLMClient(chunks=[FakeChunk("Hello"), SimpleNamespace(choices=[], usage=usage, model="served-model")])

    with caplog.at_level(logging.INFO, logger="app.llm"):
        reply = LLMService(client=client, model="requested-model").answer([], [])

    assert reply.text == "Hello"
    assert "used 21 + 9 tokens" in caplog.text and "(model=served-model)" in caplog.text


def test_words_and_a_tool_call_survive_in_the_same_answer():
    client = FakeLLMClient(chunks=[FakeChunk("One moment."), FakeToolChunk("search_products", "{}", index=0)])

    reply = LLMService(client=client).answer([], [])

    assert (reply.text, reply.tool, reply.arguments) == ("One moment.", "search_products", {})


@pytest.mark.parametrize("route,body", [("/chat", ASK), ("/agents/products", STEP)])
def test_usage_for_the_question_command_is_private_to_the_service(make_client, route, body):
    chunk = FakeToolChunk("search_products", "{}", index=0) if route != "/chat" else FakeChunk("Hello")
    chunk.model = "served-model"
    usage = SimpleNamespace(prompt_tokens=21, total_tokens=30, prompt_tokens_details=SimpleNamespace(cached_tokens=10))
    client = FakeLLMClient(chunks=[chunk, SimpleNamespace(choices=[], usage=usage)])

    answer = make_client(llm_client=client).post(route, json=body)

    assert answer.status_code == 200 and "usage" not in answer.json()
    assert json.loads(answer.headers["X-Assistant-Usage"]) == {
        "requested": "fake-model", "served": "served-model", "input": 21, "output": 9, "cached": 10,
    }


@pytest.mark.parametrize("models", [[], ["other-model", "fake-model"]])
def test_a_missing_or_conflicting_served_model_has_no_price(make_client, models):
    chunks = [FakeChunk("Hello")]
    for model in models:
        chunk = FakeChunk("")
        chunk.model = model
        chunks.append(chunk)
    chunks.append(SimpleNamespace(choices=[], usage=SimpleNamespace(prompt_tokens=21, total_tokens=30)))

    answer = make_client(llm_client=FakeLLMClient(chunks=chunks)).post("/chat", json=ASK)

    assert answer.status_code == 200 and answer.json()["response"] == "Hello"
    assert "X-Assistant-Usage" not in answer.headers

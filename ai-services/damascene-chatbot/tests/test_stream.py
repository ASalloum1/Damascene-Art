import logging
from types import SimpleNamespace

import pytest

from app.llm import LLMService
from tests.conftest import FakeChunk, FakeLLMClient, FakeToolChunk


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


def test_a_second_unindexed_call_cannot_append_to_the_first():
    client = FakeLLMClient(chunks=[
        FakeToolChunk("search_products", '{"words":"box"}', index=None),
        FakeToolChunk("show_products", '{"picks":', index=None),
        FakeToolChunk(None, '[]}', index=None),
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

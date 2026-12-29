"""Handing over to a person (#199): the conversation agent names the topic and prepares the customer's message.

There is no step after it. Laravel adds the order, says the sentence, and the customer sends the message or not.
"""

from app.agents import AGENTS
from app.agents.handover import hand_over_tools, rules
from tests.conftest import FakeLLMClient
from tests.test_agents import everything_said, tools_of
from tests.test_orders_agent import STEP

ALL = ["products", "orders", "person"]


def test_a_reply_to_the_choice_stays_with_the_original_complaint():
    prompt = rules([AGENTS["person"]], [])
    assert "same topic" in prompt
    assert "التاني" in prompt


def ask(make_client, llm, message="وصلتني العلبة مكسورة"):
    return make_client(llm_client=llm).post("/chat", json={"message": message, "session_id": "s", "agents": ALL}).json()


def test_the_topic_and_the_message_come_with_the_hand_over(make_client):
    llm = FakeLLMClient(tool_call=("hand_over_to_person", {"topic": "damaged", "message": "وصلتني العلبة مكسورة."}))

    answer = ask(make_client, llm)

    assert answer["handover"] == {"agent": "person", "also": "", "details": {"topic": "damaged", "message": "وصلتني العلبة مكسورة."}}
    assert tools_of(llm.calls[-1]) == ["hand_over_to_products", "hand_over_to_orders", "hand_over_to_person"]


def test_the_other_agents_bring_no_details(make_client):
    llm = FakeLLMClient(tool_call=("hand_over_to_orders", {"also_answer": "3 أيام.", "topic": "damaged"}))

    assert ask(make_client, llm)["handover"] == {"agent": "orders", "also": "3 أيام.", "details": {}}


def test_a_person_has_no_step_of_their_own(make_client):
    assert make_client(llm_client=FakeLLMClient()).post("/agents/person", json=STEP).status_code == 404


def test_the_topics_are_those_that_the_owner_decided():
    schema = hand_over_tools([AGENTS["person"]])[0]["function"]["parameters"]

    assert schema["properties"]["topic"]["enum"] == ["damaged", "wrong", "missing", "late", "cancel", "change", "refund", "complaint", "asked"]
    assert schema["required"] == ["topic", "message"]
    assert "also_answer" in schema["properties"]


def test_every_agent_leaves_these_cases_to_a_person_and_general_questions_to_the_store_texts(make_client):
    llm = FakeLLMClient()
    ask(make_client, llm, "كيف برجّع منتج؟")
    said = everything_said(llm.calls[-1])

    assert "hand_over_to_person" in said
    assert "answer that yourself" in AGENTS["person"].hand_over_rule
    # The orders agent once sent these back to the conversation agent.
    assert "answer that yourself" not in AGENTS["orders"].hand_over_rule
    assert "hand_over_to_person" not in rules([AGENTS["orders"]], [])


def test_the_orders_agent_finds_the_order_that_a_complaint_is_about(make_client):
    llm = FakeLLMClient(tool_call=("answer_orders", {"rows": [2], "about": "other"}))

    make_client(llm_client=llm).post("/agents/orders", json={**STEP, "message": "وصلتني المراية مكسورة"})

    assert "has arrived" in everything_said(llm.calls[-1])

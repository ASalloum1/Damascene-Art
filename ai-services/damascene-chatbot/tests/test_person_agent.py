"""Handing over to a person (#199): the conversation agent names the topic for the store.

There is no step after it. Laravel adds the order, says the sentence, and the customer sends the message or not.
"""

from app.agents import AGENTS
from app.agents.handover import hand_over_tools
from app.prompts import TRUST
from tests.conftest import FakeLLMClient
from tests.test_agents import STEP as PRODUCT_STEP
from tests.test_agents import everything_said, tools_of
from tests.test_orders_agent import STEP

ALL = ["products", "orders", "person", "picture"]


def test_the_conversation_model_sees_a_choice_with_its_original_complaint(make_client):
    llm = FakeLLMClient(tool_call=("hand_over_to_person", {"topic": "damaged"}))
    history = [
        {"role": "user", "content": "وصلتني العلبة مكسورة"},
        {"role": "assistant", "content": "أي منتج تقصد؟"},
    ]
    body = {"message": "التاني", "session_id": "s", "agents": ALL, "conversation_history": history}
    answer = make_client(llm_client=llm).post("/chat", json=body).json()
    system, *turns = llm.calls[-1]["messages"]
    assert system["content"].count(AGENTS["person"].hand_over_rule) == 1
    assert turns == [*history, {"role": "user", "content": body["message"]}]
    assert answer["handover"]["details"] == {"topic": "damaged"}


def ask(make_client, llm, message="وصلتني العلبة مكسورة"):
    return make_client(llm_client=llm).post("/chat", json={"message": message, "session_id": "s", "agents": ALL}).json()


def test_a_draft_from_the_model_is_discarded(make_client):
    llm = FakeLLMClient(tool_call=("hand_over_to_person", {"topic": "damaged", "message": "وصلتني العلبة مكسورة."}))

    answer = ask(make_client, llm)

    assert answer["handover"] == {"agent": "person", "also": "", "details": {"topic": "damaged"}}


def test_the_other_agents_bring_no_details(make_client):
    llm = FakeLLMClient(tool_call=("hand_over_to_orders", {"also_answer": "3 أيام.", "topic": "damaged"}))

    assert ask(make_client, llm)["handover"] == {"agent": "orders", "also": "3 أيام.", "details": {}}


def test_a_person_has_no_step_of_their_own(make_client):
    assert make_client(llm_client=FakeLLMClient()).post("/agents/person", json=STEP).status_code == 404


def test_the_topics_are_those_that_the_owner_decided():
    schema = hand_over_tools([AGENTS["person"]])[0]["function"]["parameters"]

    assert schema["properties"]["topic"]["enum"] == ["damaged", "wrong", "missing", "late", "cancel", "change", "refund", "complaint", "asked"]
    assert schema["required"] == ["topic"]
    assert set(schema["properties"]) == {"topic", "also_answer"}


def test_only_the_conversation_model_gets_person_routing_and_topic_details(make_client):
    person = AGENTS["person"]
    llm = FakeLLMClient()
    ask(make_client, llm, "كيف برجّع منتج؟")
    chat = llm.calls[-1]
    system = chat["messages"][0]["content"]
    assert system.count(TRUST) == 1
    assert system.count(person.hand_over_rule) == 1
    assert person.hand_over_when not in system
    assert tools_of(chat) == [f"hand_over_to_{name}" for name in ALL]
    for tool in chat["tools"]:
        function = tool["function"]
        fields = function["parameters"]["properties"]
        if function["name"] == "hand_over_to_person":
            assert function["description"] == person.hand_over_when
            assert fields["topic"] == person.details["topic"]
            assert fields["topic"]["description"] not in system
        else:
            assert person.details.keys().isdisjoint(fields)

    for agent, step, tool in [
        ("orders", STEP, "answer_orders"),
        ("orders", {**STEP, "choosing": True}, "answer_orders"),
        ("products", PRODUCT_STEP, "show_products"),
    ]:
        specialist = FakeLLMClient(tool_call=(tool, {}))
        make_client(llm_client=specialist).post(f"/agents/{agent}", json=step)
        call = specialist.calls[-1]
        assert person.hand_over_rule not in everything_said(call)
        assert all("topic" not in t["function"]["parameters"]["properties"] for t in call["tools"])

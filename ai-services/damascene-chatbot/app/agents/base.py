import json
from collections.abc import Callable
from dataclasses import dataclass, field
from typing import Any, Literal

from pydantic import BaseModel, Field


class StepRequest(BaseModel):
    """What every agent gets for a step. It begins from nothing each time: the service keeps no state."""

    message: str = Field(..., min_length=1, max_length=500)
    session_id: str = Field(..., min_length=1)
    conversation_history: list[dict] = Field(default_factory=list, max_length=20)
    language: Literal["ar", "en"]
    # The last step: the model may only answer.
    must_finish: bool = False


class StepResponse(BaseModel):
    """The tool that the model chose, for Laravel to carry out. Laravel checks the arguments: a model may write anything."""

    tool: str
    arguments: dict[str, Any]


@dataclass(frozen=True)
class Agent:
    name: str
    # When the conversation agent hands over: what the tool says of itself, and a rule among those of handover.py. It
    # reads nothing else about the agent.
    hand_over_when: str
    hand_over_rule: str
    # What a step reads and may do. Without `tools` the agent has no step: the hand-over says everything.
    request: type[StepRequest] = StepRequest
    messages: Callable[[Any], list[dict]] | None = None
    tools: Callable[[Any], list[dict]] | None = None
    # The thinking effort of a step, or None for the usual one.
    effort: Callable[[Any], str | None] = lambda _request: None
    # What the conversation agent has to say with the hand-over, as properties of its tool.
    details: dict = field(default_factory=dict)


def tool(name: str, description: str, properties: dict, required: list[str]) -> dict:
    return {
        "type": "function",
        "function": {
            "name": name,
            "description": description,
            "parameters": {"type": "object", "properties": properties, "required": required},
        },
    }


def as_data(value: Any) -> str:
    """Text of a product or a customer stays inside one line of JSON, so it cannot pass for a part of the prompt."""
    return json.dumps(value, ensure_ascii=False)

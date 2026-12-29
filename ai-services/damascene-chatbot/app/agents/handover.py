"""How the conversation agent hands a question over (#199)."""

from app.agents.base import Agent, as_data, tool

PREFIX = "hand_over_to_"

RULES = """## Specialists
Route by the help the customer wants. A specialist answers this turn in your place. Call the matching tool immediately, without a preliminary question or announcement. Keep general questions about shop practices here even when they mention a product."""


def rules(agents: list[Agent]) -> str:
    return "\n".join([RULES, *(f"- {agent.hand_over_rule}" for agent in agents)]) if agents else ""


def references(agents: list[Agent], history: list[dict], page_product: str | None = None) -> str:
    """Only names and prior choices, apart from the shop's authorised amounts."""
    lines = []
    shown = [turn["products_shown"] for turn in history if turn.get("products_shown")]
    if shown:
        lines.append(f"Products by answer, oldest first: {as_data(shown)}")
    pictures = [turn["picture_shown"] for turn in history if turn.get("picture_shown")]
    if pictures and any(agent.name == "picture" for agent in agents):
        lines.append(f"Picture offers, oldest first: {as_data(pictures)}")
    if page_product:
        lines.append(f"Product page in view: {as_data(page_product)}")
    return "\n".join(lines)


def hand_over_tools(agents: list[Agent]) -> list[dict]:
    also = {"type": "string", "description": "Omit unless the same message asks a separate question you can answer. Give just its complete answer, without greeting, announcement or specialist content."}
    return [tool(PREFIX + agent.name, agent.hand_over_when, {**agent.details, "also_answer": also}, list(agent.details)) for agent in agents]

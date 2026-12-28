"""How the conversation agent hands a question over (#199). The store's own prompt (prompts.py) stays as it is."""

from app.agents.base import Agent, tool

PREFIX = "hand_over_to_"

RULES = """## Specialists (this comes before everything above about recommending a piece):
- You know the store's policies and the crafts, but not which products are in the shop now. A specialist does, and it answers in your place when you call its tool.
- When the customer wants a product, a gift or a suggestion, asks what there is, or goes on about products already shown (cheaper, smaller, another one, the second one), call the tool at once: do not ask first, and do not suggest or describe a product yourself.
- When the message also asks about something else, such as delivery, answer that part completely in `rest`. Otherwise `rest` is empty: no greeting and no announcement.
- For everything else, answer yourself as described above, without a tool."""


def hand_over_tools(agents: list[Agent]) -> list[dict]:
    rest = {"type": "string", "description": "The answer to the part of the message that is about something else, or empty."}
    return [tool(PREFIX + agent.name, agent.hand_over_when, {"rest": rest}, ["rest"]) for agent in agents]

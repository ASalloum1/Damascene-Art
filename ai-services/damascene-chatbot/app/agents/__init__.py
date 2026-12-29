"""The agents that the conversation agent can hand a question over to (#199, ADR 0067).

A new one is a file like products.py with a line here, and a class with a line in Laravel
(backend/app/Services/assistant/Assistant.php), which runs the loop and decides what it may read.
"""

from app.agents import orders, person, picture, products
from app.agents.base import Agent

AGENTS: dict[str, Agent] = {agent.name: agent for agent in (products.AGENT, orders.AGENT, person.AGENT, picture.AGENT)}

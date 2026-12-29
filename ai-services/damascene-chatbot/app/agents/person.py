"""Handing over to the store's team (#199): the owner decided which cases a person takes at once.

The conversation agent chooses a topic. Laravel prepares the message from the customer’s own words and links
the purchase when known. The customer decides whether to edit and send it.
"""

from app.agents.base import Agent

AGENT = Agent(
    name="person",
    hand_over_when="Offer contact with the team for a complaint, a problem with a purchase, a request to act on a placed order or a wish to speak to someone.",
    hand_over_rule="""Use `hand_over_to_person` for the customer’s own case. Treat an incident as a general question unless the conversation makes clear it happened to them. A request for contact details alone stays here. If the last reply asked which product or order they meant and they choose one, hand over again under the original topic.""",
    details={
        "topic": {
            "type": "string",
            "enum": ["damaged", "wrong", "missing", "late", "cancel", "change", "refund", "complaint", "asked"],
            "description": "Choose the specific issue: damaged for breakage on arrival, wrong for a different product, missing for an absent item or part, late for a delayed or lost order, cancel or change for a placed order, refund for money back. Use complaint for other grievances and asked when they simply want to speak to someone.",
        },
    },
)

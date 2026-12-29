"""The card with which a customer has a picture made of a product: with a name on it, changed, or in their own room (#199).

The conversation agent says which product, and what the customer has told already. Laravel finds the product, checks each
value against the customer's own words and gives the card. Only a press of the customer makes a picture.
"""

from app.agents.base import Agent

AGENT = Agent(
    name="picture",
    hand_over_when="Offer a picture of a shop product personalised, changed or in the customer’s room, including revisions to an earlier picture.",
    hand_over_rule="""Use `hand_over_to_picture` for the customer’s own design before looking for existing products, even if the product is unspecified or the shop must explain a material limit. Only the customer starts generation by pressing the button. Keep repairs, placed orders and questions about custom order terms, cost or timing out of this tool.""",
    details={
        "kind": {
            "type": "string",
            "enum": ["writing", "change", "room"],
            "description": "Use writing for any added lettering, change for other alterations, room for placement in the customer’s space.",
        },
        "product": {
            "type": "string",
            "description": "Copy the exact shown, pictured or open name only when it identifies the customer’s choice. Otherwise copy their word for the kind, or leave empty.",
        },
        "text": {
            "type": "string",
            "description": "Copy the inscription letter for letter as written by the customer, or leave empty.",
        },
        "hand": {
            "type": "string",
            "enum": ["none", "naskh", "ruqaa", "kufi"],
            "description": "The Arabic script the customer chose, otherwise none.",
        },
        "craft": {
            "type": "string",
            "enum": ["none", "shell", "laser"],
            "description": "The customer’s latest explicit choice for the lettering: shell for mother-of-pearl inlay, laser for engraving, otherwise none.",
        },
        "wish": {
            "type": "string",
            "description": "Copy only the remaining changes or placement from this message in the customer’s own words, or leave empty.",
        },
    },
)

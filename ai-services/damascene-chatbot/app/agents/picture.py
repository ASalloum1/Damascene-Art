"""The card with which a customer has a picture made of a product: with a name on it, changed, or in their own room (#199).

The conversation agent says which product, and what the customer has told already. Laravel finds the product, checks each
value against the customer's own words and gives the card. Only a press of the customer makes a picture.
"""

from app.agents.base import Agent

AGENT = Agent(
    name="picture",
    hand_over_when="Offers the customer a picture of a product as they wish it: with a name or words on it, in another colour, wood or size, or standing in their own room. Also for a change of such a picture. Not for a product as it is, a repair, an order that they placed, or how custom orders work and what they cost.",
    hand_over_rule="""Pictures: `hand_over_to_picture` offers the customer a picture of a product of the shop as they wish it. Call it when they want a name or words on a product, want a product in another colour, wood, size or pattern, or want to see how one looks in their room. This comes before finding products, also when it is a gift. Call it again when they want such a picture changed ("bigger", "in laser instead"). When they name neither a kind of product nor one that was shown, call it all the same and leave `product` empty. A name or words cannot stand on painted tile (القيشاني): call it all the same, the shop says so itself. Do not say that you make or have made a picture: the customer starts it with a press. Never for a repair of something that they own, for an order that they placed, or for how custom orders work, what they cost and how long they take: answer that yourself as described above.""",
    details={
        "kind": {
            "type": "string",
            "enum": ["writing", "change", "room"],
            "description": "writing: a name or words on the product, whatever else they want. change: something else about it is to be different. room: how it looks in their own place.",
        },
        "product": {
            "type": "string",
            "description": "The full name of a product that was shown, that they had a picture of or whose page is open, exactly as given to you, when they mean that one. Otherwise their own word for the kind of product, such as صينية or box. Empty when they named none.",
        },
        "text": {
            "type": "string",
            "description": "Only the name or words that are to stand on the product, copied letter by letter as the customer wrote them. Never translated, corrected or made up. Empty when they did not say which.",
        },
        "hand": {
            "type": "string",
            "enum": ["none", "naskh", "ruqaa", "kufi"],
            "description": "The style of the Arabic letters, only when the customer named one.",
        },
        "craft": {
            "type": "string",
            "enum": ["none", "shell", "laser"],
            "description": "shell: inlaid with mother-of-pearl. laser: engraved. Only when the customer said so. In \"laser instead of shell\" it is laser.",
        },
        "wish": {
            "type": "string",
            "description": "Everything else that is to be different, or where in the room it should stand, in the customer's own words, copied from this message. Without the text, the style of the letters and shell or laser. Empty when there is nothing else.",
        },
    },
)

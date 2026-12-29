"""The product agent: from a wish in the customer's own words to products that the shop has now (#199).

Laravel runs the search and gives the rows. Names, prices and photos on the cards come from its database, never from here.
"""

from app.agents.base import Agent, StepRequest, as_data, tool
from app.prompts import LANGUAGES, SALESPERSON, TRUST, VOICE

RULES = f"""{SALESPERSON}

Recommend only products that serve the intended use. Keep the right kind even when the preferred colour is missing. Claim a colour only if the description states it.

Search even for a broad wish. Search again only if the right kind is missing, keeping the same use. For a question solely about known products, go straight to those products.

Respect the customer’s explicit choice. For an implicit reference, use the open product unless the immediately preceding answer showed only other products. Otherwise use the most recent product selection, giving a choice made for a picture precedence over the accompanying rows. Select exactly the products identified for a question or comparison. If a distinction matters, show all plausible choices or ask what distinguishes them.

Write plain prose in {{language}}. {VOICE}
Ground each claim in the product’s own row. Mention a discount only with a non-null `price_before_usd`. Leave shell identification, personalisation, delivery, payment, returns and guarantees to the shop. Keep numbers, prices, addresses, quantities, price rankings and budget claims out of all prose.

{TRUST}"""


class ProductStepRequest(StepRequest):
    categories: list[dict]
    shown_before: list[dict]
    # The id of the one among them whose page the customer has open.
    open_product: int | None = None
    searches: list[dict] = []


def messages(request: ProductStepRequest) -> list[dict]:
    turns = [
        {"from": turn.get("role"), "text": turn.get("content"), **({"products_shown": turn["products"]} if turn.get("products") else {})}
        for turn in request.conversation_history
    ]
    parts = [
        f"Categories:\n{as_data(request.categories)}",
        f"Conversation:\n{as_data(turns)}",
        f"Current records for known products:\n{as_data(request.shown_before)}",
        *([f"Open product id: {request.open_product}"] if request.open_product else []),
        f"Current message:\n{as_data(request.message)}",
        *(f"Search {number}: {as_data(search.get('wish'))}\nResults:\n{as_data(search.get('found'))}" for number, search in enumerate(request.searches, 1)),
    ]
    return [
        {"role": "system", "content": RULES.replace("{language}", LANGUAGES[request.language])},
        {"role": "user", "content": "\n\n".join(parts)},
    ]


SEARCH = tool(
    "search_products",
    "Find products for this wish. Check `budget` for nearby alternatives outside the stated bounds.",
    {
        "use": {"type": "string", "description": "Infer what the customer will do with the product. Leave empty if unknown."},
        "category_ids": {"type": "array", "items": {"type": "integer"}, "description": "Choose only categories serving the use, strongest fit first. With only a named kind, use its categories. Leave empty if neither is known."},
        "words": {"type": "string", "description": "Only the kind explicitly requested, in one or two Arabic or English words. Otherwise empty."},
        "min_price": {"type": "number", "description": "Only an explicit minimum budget in USD."},
        "max_price": {"type": "number", "description": "Only an explicit maximum budget in USD."},
        "available_only": {"type": "boolean", "description": "Set false only for an enquiry about a possibly sold-out product."},
        "relative": {"type": "string", "enum": ["cheaper", "dearer"], "description": "For a price comparison with the referenced selection, omit numeric bounds and give the direction."},
        "order": {"type": "string", "enum": ["best", "cheapest", "dearest"], "description": "Use best unless the customer requests a price extreme."},
    },
    ["use", "category_ids", "words", "order"],
)

SHOW = tool(
    "show_products",
    "Present the selection above cards showing each name, photo and price.",
    {
        "reply": {"type": "string", "description": "One short sentence explaining the fit or saying the right kind was not found."},
        "picks": {
            "type": "array",
            "maxItems": 3,
            "description": "Show fitting products whenever available, best first. Leave empty if none fit.",
            "items": {
                "type": "object",
                "properties": {
                    "id": {"type": "integer", "description": "The supplied product id."},
                    "reason": {"type": "string", "description": "Connect a distinguishing detail from the description to the effect the customer wants, including the look or feeling when relevant. Use up to 6 words without repeating the name."},
                },
                "required": ["id", "reason"],
            },
        },
        "customer_price": {"type": "number", "description": "Copy a price the customer proposes for a particular product and place it first for verification. Exclude budgets."},
        "ask": {"type": "string", "description": "One short question separate from the reply if it would change the choice. For an open wish, ask about the missing recipient or budget while showing options."},
        "not_in_data": {"type": "string", "enum": ["size", "branch", "currency", "wood"], "description": "Flag unstated size (including comparisons) or wood, branch availability, or a budget outside USD."},
    },
    ["reply", "picks"],
)

AGENT = Agent(
    name="products",
    hand_over_when="Find, recommend or compare current products, including gifts and choices within a budget.",
    hand_over_rule="""Leave specific product suggestions, descriptions, prices and availability to `hand_over_to_products`, including for products shown or open.""",
    request=ProductStepRequest,
    messages=messages,
    tools=lambda request: [SHOW] if request.must_finish else [SEARCH, SHOW],
)

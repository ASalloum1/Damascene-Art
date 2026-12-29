"""The orders agent: which of the customer's own orders a question means, and what about them (#199).

Laravel sends the latest orders of the signed-in customer, without an amount, an address or a phone. It writes the answer
itself from what the shop has recorded, so a wrong choice shows the wrong order, never a wrong fact about one.
"""

from pydantic import Field

from app.agents.base import Agent, StepRequest, as_data, tool
from app.prompts import TRUST

RULES = f"""Identify the orders that answer the customer’s question. The shop supplies the answer from its records.

Match the customer’s clues together: number, date, product (including short or colloquial names) and whether it has arrived (`completed`) or is still expected. Resolve references to earlier answers through `orders_shown`.
For an unspecified order, prefer orders in progress (`new`, `processing`, `shipped`) if any. For a list, start with the latest. When several orders fit, include the alternatives instead of assuming which one the customer means.

{TRUST}"""


CHOICE = f"""Identify the kind of product the customer reports a problem with. The customer chooses the purchase. Match by kind alone across the supplied items, regardless of date, order number or recency.

{TRUST}"""


class OrdersStepRequest(StepRequest):
    today: str
    orders: list[dict] = Field(..., max_length=5)
    choosing: bool = False


def messages(request: OrdersStepRequest) -> list[dict]:
    parts = [
        f"Today: {as_data(request.today)}",
        f"Orders, newest first:\n{as_data(request.orders)}",
        f"Conversation:\n{as_data(request.conversation_history)}",
        f"Current message:\n{as_data(request.message)}",
    ]
    return [{"role": "system", "content": CHOICE if request.choosing else RULES}, {"role": "user", "content": "\n\n".join(parts)}]


ANSWER = tool(
    "answer_orders",
    "Select orders and the information requested.",
    {
        "rows": {"type": "array", "maxItems": 3, "items": {"type": "integer"}, "description": "Order `row` values, closest matches first, newest first for ties. Empty if none fit."},
        "about": {
            "type": "string",
            "enum": ["stage", "arrival", "products", "return", "amount", "other"],
            "description": "Use stage for general enquiries, status or past events and dates, arrival for expected delivery or parcel location, products for contents, return for eligibility or deadline, amount for cost, payment or invoice, other for remaining questions.",
        },
    },
    ["rows", "about"],
)

MATCHES = tool(
    "answer_orders",
    "List the received purchases for the customer to choose from.",
    {
        "rows": {"type": "array", "items": {"type": "integer"}, "description": "Every matching `item` number, including repeat purchases. All items if no kind was named. Empty if none match."},
        "kind": {"type": "string", "description": "Copy the product kind verbatim from the current message. Leave empty if absent."},
    },
    ["rows", "kind"],
)

AGENT = Agent(
    name="orders",
    hand_over_when="Look up facts about orders the customer placed, including return eligibility.",
    hand_over_rule="""Use `hand_over_to_orders` for information even if sign-in is uncertain. Exclude complaints and requests to act on an order.""",
    request=OrdersStepRequest,
    messages=messages,
    tools=lambda request: [MATCHES if request.choosing else ANSWER],
)

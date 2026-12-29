"""Handing over to the store's team (#199): the owner decided which cases a person takes at once.

The conversation agent names the topic and prepares the customer's message. Laravel says the sentence and adds the order;
the customer reads the message, changes it and sends it, or not.
"""

from app.agents.base import Agent

AGENT = Agent(
    name="person",
    hand_over_when="Offers the customer a message to the store's team, already written: for something broken, wrong or missing, a late or lost order, cancelling or changing an order, their money back, a complaint, or when they ask for a person. Not for how returning, cancelling or paying works in general.",
    hand_over_rule="""The store's team: `hand_over_to_person` prepares a message to them, which the customer sends. Call it at once, and do not try to solve it first, when something that the customer bought arrived broken, wrong or incomplete, when their order is late or lost, when they want to cancel or change an order that they placed, want their money back for it, complain, or ask for a person or an employee. A general question about how returning, cancelling or paying works is none of these, and neither is a question for the phone number or WhatsApp: answer that yourself as described above. When you do not know whether it already happened to them, it is a general question. If the last answer asked which product or order the customer meant and they are choosing one ("the square one", "التاني"), call the tool again with the same topic. A new question is independent.""",
    details={
        "topic": {
            "type": "string",
            "enum": ["damaged", "wrong", "missing", "late", "cancel", "change", "refund", "complaint", "asked"],
            "description": "damaged: it arrived broken. wrong: another product came. missing: a part or a product of the order is not there. late: an order that did not come. cancel: to cancel an order. change: something else about an order that they placed, such as its address. refund: their money back. complaint: anything else that they are unhappy about. asked: they only want to speak to a person.",
        },
        "message": {
            "type": "string",
            "description": "The message to the team in the customer's own name (I ...), in their language, one to three short and polite sentences. Only what the customer told you in this conversation: no order number, date, amount or detail that they did not say, no promise, and nothing that they did not ask for: 'where is my order?' does not ask when it arrives, and 'it came broken' asks neither for another one nor for money. You may say it more politely.",
        },
    },
)

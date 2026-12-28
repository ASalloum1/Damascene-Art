import re

NUMBER = r"\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?"
MONEY = re.compile(rf"\$\s?({NUMBER})|({NUMBER})\s?(?:\$|دولار|USD\b|dollars?\b)", re.IGNORECASE)
# How to write an amount is shown with amounts that are none (prompts.py).
EXAMPLES = re.compile(r"أمثلة للتنسيق|Formatting examples")


def store_amounts(text: str) -> list[float]:
    """The amounts of money that the store's own texts name. Laravel takes any other one out of the model's answer."""
    lines = (line for line in text.splitlines() if not EXAMPLES.search(line))
    return sorted({float((before or after).replace(",", "")) for line in lines for before, after in MONEY.findall(line)})

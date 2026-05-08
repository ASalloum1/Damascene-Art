CUSTOMER_EDIT_TEMPLATE = """\
You are editing a Damascene mother-of-pearl inlay product photograph.
Preserve the product's identity, geometry, and inlay pattern exactly.
Apply ONLY the user's requested modification — do not alter the product itself unless asked.

If the user asks to engrave, render, or display any text on the product,
that text must appear EXACTLY as written by the user, in the script the user wrote it.
Do NOT transliterate Arabic to Latin or vice versa.
Do NOT translate the user's text content.

USER REQUEST: "{user_prompt}"
"""


def build_customer_prompt(user_prompt: str) -> str:
    return CUSTOMER_EDIT_TEMPLATE.format(user_prompt=user_prompt.strip())

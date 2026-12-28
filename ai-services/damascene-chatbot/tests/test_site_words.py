"""The buttons and pages that the chatbot names when it speaks of Google are the ones on the site.

The prompts and the knowledge base are texts, so they repeat the words. A button renamed in the
customer app fails here until every text about signing in with Google says the new name.
"""

import json
import re
from pathlib import Path

import pytest

from app.prompts import get_system_prompt

SERVICE = Path(__file__).resolve().parents[1]
CUSTOMER_APP = SERVICE.parents[1] / "frontend/customer-guest/src"
KB = json.loads((SERVICE / "damascene_knowledge_base.json").read_text(encoding="utf-8"))

# Where each name is written: under a key, first in Arabic and then in English,
NAMES = {
    "a first password": ("sign-in/words/password.ts", "create"),
    "a forgotten password": ("sign-in/words/auth.ts", "forgotPassword"),
    "the staff sign-in": ("sign-in/words/auth.ts", "staff"),
}
# or in place, both languages side by side, in the one line that has this text.
IN_PLACE = {
    "the Google button": ("sign-in/GoogleButton.tsx", 'className="google-button"'),
    "the account page": ("header/parts.tsx", "'/account'"),
    "the register page": ("header/Tools.tsx", '"/register"'),
}
QUOTED = {"ar": r"«([^»]+)»", "en": r"\"([^\"]+)\"|(?<!\w)'([^']+)'(?!\w)"}


def on_the_site(language):
    words = {}
    at = ("ar", "en").index(language)
    for name, (path, key) in NAMES.items():
        found = re.findall(rf"\b{key}: '([^']+)'", (CUSTOMER_APP / path).read_text(encoding="utf-8"))
        assert len(found) == 2, f"{path}: expected {key} in two languages, found {found}"
        words[name] = found[at]
    for name, (path, mark) in IN_PLACE.items():
        lines = [line for line in (CUSTOMER_APP / path).read_text(encoding="utf-8").split("\n") if mark in line]
        found = re.findall(r"t\('([^']+)', '([^']+)'\)", "".join(lines))
        assert len(found) == 1, f"{path}: expected one text beside {mark}, found {found}"
        words[name] = found[0][at]
    return words


def quoted_beside_google(language, texts):
    """Every name in quotes in the paragraphs that speak of Google."""
    paragraphs = [paragraph for text in texts for paragraph in text.split("\n") if "Google" in paragraph]
    return {"".join(match) for paragraph in paragraphs for match in re.findall(QUOTED[language], paragraph)}


@pytest.mark.parametrize("language", ("ar", "en"))
def test_the_instructions_name_the_buttons_as_the_site_does(language):
    words = on_the_site(language)

    assert quoted_beside_google(language, [get_system_prompt(language)]) == set(words.values()) - {words["the register page"]}


@pytest.mark.parametrize("language", ("ar", "en"))
def test_the_answers_name_the_buttons_as_the_site_does(language):
    answers = [entry[f"answer_{language}"] for entry in KB]

    assert quoted_beside_google(language, answers) == set(on_the_site(language).values())

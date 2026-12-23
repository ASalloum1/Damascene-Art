"""The time limits the chatbot tells customers are the ones the backend sets.

The prompts and the knowledge base are texts, so they repeat the numbers. A limit changed
in the backend fails here until every text that states it says the new one.
"""

import json
import re
from pathlib import Path

import pytest

from app.prompts import get_system_prompt

SERVICE = Path(__file__).resolve().parents[1]
BACKEND = SERVICE.parents[1] / "backend"
KB = json.loads((SERVICE / "damascene_knowledge_base.json").read_text(encoding="utf-8"))

TEXTS = {
    language: [get_system_prompt(language), *(entry[f"answer_{language}"] for entry in KB)]
    for language in ("ar", "en")
}
VALIDITY = {"ar": r"صالح لمدة (\d+ ساعة|ساعة)", "en": r"valid for (one hour|\d+ hours?)"}
NAMES_THE_PASSWORD = {"ar": "كلمة مرور جديدة", "en": "new password"}


def backend_number(path, pattern):
    found = re.findall(pattern, (BACKEND / path).read_text(encoding="utf-8"))
    assert len(found) == 1, f"{path}: expected one {pattern}, found {found}"
    return int(found[0])


def stated_validity(language, about_the_password):
    """Every "valid for ..." in the texts, for the password link or for the other links."""
    stated = set()
    for text in TEXTS[language]:
        for paragraph in text.split("\n"):
            if (NAMES_THE_PASSWORD[language] in paragraph) == about_the_password:
                stated.update(re.findall(VALIDITY[language], paragraph))
    return stated


@pytest.mark.parametrize("language", ("ar", "en"))
def test_links_that_prove_an_address_last_as_long_as_the_texts_say(language):
    hours = backend_number("app/Models/OneTimeLink.php", r"const HOURS = (\d+);")

    assert stated_validity(language, about_the_password=False) == {f"{hours} ساعة" if language == "ar" else f"{hours} hours"}


@pytest.mark.parametrize("language", ("ar", "en"))
def test_a_password_link_lasts_as_long_as_the_texts_say(language):
    minutes = backend_number("config/auth.php", r"'expire' => (\d+),")
    in_words = {60: {"ar": "ساعة", "en": "one hour"}}

    assert minutes in in_words, f"The link now lasts {minutes} minutes: write it in the texts, then here"
    assert stated_validity(language, about_the_password=True) == {in_words[minutes][language]}


@pytest.mark.parametrize("language", ("ar", "en"))
def test_an_invoice_can_be_sent_again_as_often_as_the_texts_say(language):
    times = backend_number("config/mail.php", r"'invoice_resends_per_day' => (\d+),")
    stated = {"ar": r"حتى (\d+) مرات في اليوم", "en": r"up to (\d+) times a day"}[language]

    said = [number for text in TEXTS[language] for number in re.findall(stated, text)]

    assert len(said) >= 2, "the prompt and the knowledge base both state the limit"
    assert set(said) == {str(times)}

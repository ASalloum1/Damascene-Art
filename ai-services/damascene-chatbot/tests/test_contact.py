"""The store's phone, WhatsApp, email and Instagram in the assistant's words.

They have one place, `src/lib/contact.ts` of the customer site. The assistant does not know them: it
writes `{phone}`, and its window puts the line of that name there. So a new number needs no change
here and no new ingest, and the customer always sees the digits of the store.
"""

import json
import re
from pathlib import Path

import pytest

from app.prompts import get_system_prompt

SERVICE = Path(__file__).resolve().parents[1]
CONTACT = (SERVICE.parents[1] / "frontend/customer-guest/src/lib/contact.ts").read_text(encoding="utf-8")
LINES = set(re.findall(r"^  (\w+): \{ text: ", CONTACT, re.MULTILINE))
KB = json.loads((SERVICE / "damascene_knowledge_base.json").read_text(encoding="utf-8"))
ANSWERS = {language: {entry["id"]: entry[f"answer_{language}"] for entry in KB} for language in ("ar", "en")}
# How each line is called in a text. The email of an answer is the customer's, so only the instructions name the store's.
NAMES = {
    "phone": {"ar": r"رقم هاتفنا|الاتصال بنا|اتصلوا بنا", "en": r"\bour phone|\bcall us\b"},
    "whatsapp": {"ar": "واتس", "en": "whatsapp"},
    "instagram": {"ar": "[اإ]نست[غقج]رام", "en": "instagram"},
}


def names_of(text):
    return set(re.findall(r"\{(\w+)\}", text))


@pytest.mark.parametrize("language", ("ar", "en"))
def test_the_instructions_give_every_line_by_its_name(language):
    assert LINES == {"email", "phone", "whatsapp", "instagram"}
    assert names_of(get_system_prompt(language)) == LINES


@pytest.mark.parametrize("language", ("ar", "en"))
def test_an_answer_names_only_lines_that_the_store_has(language):
    named = {entry_id: names_of(answer) for entry_id, answer in ANSWERS[language].items() if names_of(answer)}

    assert named["SVC-001"] == {"phone", "whatsapp"}
    assert set().union(*named.values()) <= LINES


@pytest.mark.parametrize("language", ("ar", "en"))
@pytest.mark.parametrize("line", NAMES)
def test_an_answer_that_speaks_of_a_line_gives_it(line, language):
    spoken = {entry_id for entry_id, answer in ANSWERS[language].items() if re.search(NAMES[line][language], answer, re.IGNORECASE)}

    assert spoken
    assert spoken == {entry_id for entry_id, answer in ANSWERS[language].items() if f"{{{line}}}" in answer}


def test_no_text_has_a_number_or_an_address_of_its_own():
    texts = {f"{entry_id} {language}": answer for language, answers in ANSWERS.items() for entry_id, answer in answers.items()}
    texts |= {language: get_system_prompt(language) for language in ("ar", "en")}
    own = re.compile(r"\+?\d(?:[ -]?\d){6,}|\S+@\S+|wa\.me|instagram\.com|facebook\.com", re.IGNORECASE)

    assert {name: found.group(0) for name, text in texts.items() if (found := own.search(text))} == {}


@pytest.mark.parametrize("entry_id", ["ORD-044", "SVC-129", "SVC-167"])
def test_orders_are_placed_on_the_site_and_not_by_phone_or_message(entry_id):
    for language, answers in ANSWERS.items():
        assert {"ar": "عبر موقعنا", "en": "on our website"}[language] in answers[entry_id]
        assert not names_of(answers[entry_id])


# No hours and no time to answer are fixed for the phone and WhatsApp, so no answer that gives one states them.
PROMISED = {"ar": r"\d|ساع|دقائق|فور|حالاً|بأسرع", "en": r"\d|\bhours?\b|minutes?|instant|immediate|as soon as"}


@pytest.mark.parametrize("language", ("ar", "en"))
def test_an_answer_that_gives_a_number_promises_no_time(language):
    giving = {entry_id: answer for entry_id, answer in ANSWERS[language].items() if names_of(answer) & {"phone", "whatsapp"}}

    assert giving
    assert {entry_id: found.group(0) for entry_id, answer in giving.items() if (found := re.search(PROMISED[language], answer, re.IGNORECASE))} == {}

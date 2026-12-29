"""What the assistant says about repairing a piece (#417).

The store repairs wooden mosaic boxes, wherever they were bought: the customer starts on a page of its own.
Any other piece goes to the team, which says what is possible.
"""

import json
import re
from pathlib import Path

import pytest

from app.prompts import get_system_prompt

SERVICE = Path(__file__).resolve().parents[1]
SITE = SERVICE.parents[1] / "frontend/customer-guest/src"
KB = {entry["id"]: entry for entry in json.loads((SERVICE / "damascene_knowledge_base.json").read_text(encoding="utf-8"))}

# Every answer to somebody who asks whether a broken or old piece can be repaired. A box may be the piece in all of them.
ABOUT_A_REPAIR = ["CRE-023", "CRE-140", "CST-075", "HRT-073", "HRT-329", "MAT-234", "ORD-054", "SVC-058"]
NOT_FOR_OTHER_PIECES = {"CRE-140", "MAT-234"}  # they ask about a mosaic box or mosaic alone

REFUSES = {
    "ar": re.compile(r"لا (?:نقدم|نقدّم|نوفر|نوفّر|نرمم|نرمّم|نصلح|نقبل)[^.]*(?:ترميم|إصلاح|قطع خارجية|القطع الخارجية)"),
    "en": re.compile(r"(?:do not|don't|cannot|no longer) (?:\w+ )?(?:offer|provide|restore|repair|accept)[^.]*(?:restor|repair|external)", re.IGNORECASE),
}


def words_of(file, start):
    """The Arabic and the English of the one text in a file of the site that begins with `start`."""
    found = re.findall(rf"t\('({start}[^']*)', '([^']+)'\)", (SITE / file).read_text(encoding="utf-8"))
    assert len(set(found)) == 1, f"{file}: expected one text that begins with {start}, found {found}"
    return dict(zip(("ar", "en"), found[0]))


PAGE = words_of("repair/Repair.tsx", "رمّم صندوقك")
MENU = words_of("header/parts.tsx", "الترميم")
CONTACT = {"ar": "تواصل معنا", "en": "Contact"}


def repair_rule(language):
    lines = [line for line in get_system_prompt(language).split("\n") if PAGE[language] in line]
    assert len(lines) == 1, f"expected one line about the page, found {len(lines)}"
    return lines[0]


@pytest.mark.parametrize("language", ("ar", "en"))
def test_the_instructions_say_what_the_repair_page_does_and_does_not_do(language):
    rule = repair_rule(language)

    facts = {
        "ar": [f"«{MENU['ar']}»", "الموزاييك الخشبية", "اشتراها", "تسجيل الدخول", "تصوّر مقترح", "بالكلام", "لا يدفع", "السعر", "في المحادثة", CONTACT["ar"]],
        "en": [f'"{MENU["en"]}"', "wooden mosaic boxes", "bought", "sign", "suggested picture", "in words", "pays nothing", "price", "in the conversation", CONTACT["en"]],
    }[language]
    assert [fact for fact in facts if fact not in rule] == []


@pytest.mark.parametrize("language", ("ar", "en"))
@pytest.mark.parametrize("entry_id", ABOUT_A_REPAIR)
def test_an_answer_about_a_repair_leads_to_the_page(entry_id, language):
    answer = KB[entry_id][f"answer_{language}"]

    assert PAGE[language] in answer
    assert entry_id in NOT_FOR_OTHER_PIECES or CONTACT[language] in answer, "any other piece goes to the team"


@pytest.mark.parametrize("language", ("ar", "en"))
def test_nothing_says_that_the_store_repairs_no_pieces(language):
    texts = {"the instructions": get_system_prompt(language)} | {entry_id: entry[f"answer_{language}"] for entry_id, entry in KB.items()}

    assert {name: hit.group() for name, text in texts.items() if (hit := REFUSES[language].search(text))} == {}


@pytest.mark.parametrize("language", ("ar", "en"))
def test_no_answer_promises_the_result_or_says_how_the_box_reaches_the_store(language):
    promises = {
        "ar": re.compile(r"كأنها لم تُمس|حالتها المثالية|نرسل من يأخذ|ترسل الصندوق إلى|أحضر الصندوق"),
        "en": re.compile(r"flawless original|as if untouched|we collect the box|ship (?:us )?the box|bring the box", re.IGNORECASE),
    }[language]

    assert [entry_id for entry_id in ABOUT_A_REPAIR if promises.search(KB[entry_id][f"answer_{language}"])] == []

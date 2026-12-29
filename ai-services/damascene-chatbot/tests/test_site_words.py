"""The buttons, pages and order stages that the chatbot names are the ones on the site.

The prompts and the knowledge base are texts, so they repeat the words. A name changed in the
customer app fails here until every text that sends a customer there says the new one.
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
ACCOUNT_LINKS = "header/parts.tsx"
# or in place, both languages side by side, in the one line that has this text.
IN_PLACE = {
    "the Google button": ("sign-in/GoogleButton.tsx", 'className="google-button"'),
    "the account page": (ACCOUNT_LINKS, "'/account'"),
    "the addresses page": (ACCOUNT_LINKS, "'/addresses'"),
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
        found = texts_beside(path, mark)
        assert len(found) == 1, f"{path}: expected one text beside {mark}, found {found}"
        words[name] = found[0][at]
    return words


def texts_beside(path, mark):
    """The texts, in Arabic and in English, on the lines of a file of the site that have this mark."""
    lines = [line for line in (CUSTOMER_APP / path).read_text(encoding="utf-8").split("\n") if mark in line]
    return re.findall(r"t\('([^']+)', '([^']+)'\)", "".join(lines))


def last_text_beside(path, mark, language):
    found = texts_beside(path, mark)
    assert found, f"{path}: no text beside {mark}"
    return found[-1][("ar", "en").index(language)]


def names_in_quotes(language, text):
    return ["".join(match) for match in re.findall(QUOTED[language], text)]


def quoted_beside_google(language, texts):
    """Every name in quotes in the paragraphs that speak of Google."""
    paragraphs = [paragraph for text in texts for paragraph in text.split("\n") if "Google" in paragraph]
    return {name for paragraph in paragraphs for name in names_in_quotes(language, paragraph)}


@pytest.mark.parametrize("language", ("ar", "en"))
def test_the_instructions_name_the_buttons_as_the_site_does(language):
    words = on_the_site(language)

    assert quoted_beside_google(language, [get_system_prompt(language)]) == set(words.values()) - {words["the register page"], words["the addresses page"]}


@pytest.mark.parametrize("language", ("ar", "en"))
def test_the_answers_name_the_buttons_as_the_site_does(language):
    answers = [entry[f"answer_{language}"] for entry in KB]

    assert quoted_beside_google(language, answers) == set(on_the_site(language).values())


def order_stages(language):
    """What the page of an order calls each stage, from the first to the last."""
    source = (CUSTOMER_APP / "my-orders/words.ts").read_text(encoding="utf-8")
    blocks = re.findall(r"\n    stage: \{\n(.*?)\n    \},", source, re.DOTALL)
    assert len(blocks) == 2, f"expected the stages in two languages, found {len(blocks)}"
    names = re.findall(r"^\s+\w+: \{ name: '([^']+)'", blocks[("ar", "en").index(language)], re.MULTILINE)
    assert len(names) == 4, names
    return names


def ended_statuses(language):
    """What the list of past orders says of an order that will not arrive any more, and of one that did."""
    source = (CUSTOMER_APP / "orders/words.ts").read_text(encoding="utf-8")
    return [dict(re.findall(r"(ar|en): '([^']+)'", row))[language] for row in re.findall(r"^  (?:completed|cancelled|returned|refused): \{ ar.*$", source, re.MULTILINE)]


def orders_page(language):
    return last_text_beside(ACCOUNT_LINKS, "'/orders'", language)


def invoice_button(language):
    return last_text_beside("my-orders/Receipt.tsx", "void send()", language)


def quoted_beside_the_orders_page(language, text):
    """The names in quotes in the sentences that send a customer to the page of the orders."""
    parts = re.split(r"\n|(?<=[.;])\s+", text)
    return [name for part in parts if orders_page(language).lower() in part.lower() for name in names_in_quotes(language, part)]


@pytest.mark.parametrize("language", ("ar", "en"))
def test_the_instructions_follow_an_order_with_the_words_of_its_page(language):
    named = quoted_beside_the_orders_page(language, get_system_prompt(language))

    assert [name for name in named if name in order_stages(language)] == order_stages(language)
    assert set(named) == {*order_stages(language), orders_page(language), invoice_button(language)}


@pytest.mark.parametrize("language", ("ar", "en"))
def test_the_answers_follow_an_order_with_the_words_of_its_page(language):
    known = {*order_stages(language), *ended_statuses(language), orders_page(language), invoice_button(language), on_the_site(language)["the account page"]}
    named = {entry["id"]: quoted_beside_the_orders_page(language, entry[f"answer_{language}"]) for entry in KB}

    # A word of the shipping companies, which that answer says is not one of ours.
    assert {(entry_id, name) for entry_id, names in named.items() for name in names if name not in known} <= {("SHP-097", "Exception")}
    # An answer that lists the stages has all four, in the order in which they come.
    listing = {entry_id: [name for name in names if name in order_stages(language)] for entry_id, names in named.items()}
    whole = [entry_id for entry_id, stages in listing.items() if stages[-4:] == order_stages(language)]
    assert whole
    assert {entry_id for entry_id, stages in listing.items() if len(stages) > 2} == set(whole)


@pytest.mark.parametrize("language", ("ar", "en"))
def test_the_answer_about_the_statuses_explains_each_name(language):
    answer = next(entry for entry in KB if entry["id"] == "ORD-019")[f"answer_{language}"]
    names, stages = names_in_quotes(language, answer), order_stages(language)

    assert names[: len(stages)] == stages
    assert set(names[len(stages) :]) <= set(ended_statuses(language))


# Which answer sends a customer to which place, and where the site writes its name.
PLACES = {
    "the button of the cart": (("ORD-003",), "pages/PiecePage.tsx", 'className="solid buy-add"'),
    "the field for a coupon": (("ORD-057",), "pages/CartPage.tsx", 'name="coupon"'),
    "the wishlist": (("ORD-241", "SVC-159"), ACCOUNT_LINKS, "'/wishlist'"),
    "the addresses page": (("SVC-017", "SVC-091", "SVC-210"), ACCOUNT_LINKS, "'/addresses'"),
    "the account page": (("SVC-017", "SVC-210"), ACCOUNT_LINKS, "'/account'"),
    "the page about us": (("HRT-084",), ACCOUNT_LINKS, "'/about'"),
    "the sold-out products": (("SVC-024", "SVC-104"), "parts/Frame.tsx", "sold_out=1"),
}


@pytest.mark.parametrize("language", ("ar", "en"))
@pytest.mark.parametrize("place", PLACES)
def test_an_answer_names_a_place_as_the_site_does(place, language):
    entries, path, mark = PLACES[place]
    name = last_text_beside(path, mark, language)

    assert [entry["id"] for entry in KB if entry["id"] in entries and name not in names_in_quotes(language, entry[f"answer_{language}"])] == []


# Places that the customer site does not have, or has under another name. Only the answers and the
# instructions are searched: a customer may still ask with the old word.
GONE = {
    "ar": r"بطاق\S* (?:طلب|الطلب)|داخل بطاقته|قيد التجهيز|إعادة إرسال الفاتورة|(?:الفرع|فرع) (?:ال)?مفضل|لوحة التحكم|قائمة الأمنيات|قسم العناية|أرشيف التراث|صفحة الطلب(?:ات)? الخاصة?\b",
    "en": r"order card|Send invoice again|preferred branch|dashboard|Saved for Later|Heritage (?:Care|Archive)",
}


@pytest.mark.parametrize("language", ("ar", "en"))
def test_no_text_sends_a_customer_to_a_place_the_site_does_not_have(language):
    texts = {entry["id"]: entry[f"answer_{language}"] for entry in KB} | {"the instructions": get_system_prompt(language)}

    assert {name: found.group(0) for name, text in texts.items() if (found := re.search(GONE[language], text, re.IGNORECASE))} == {}


def test_the_two_policies_name_the_same_pages_buttons_and_stages():
    from app.prompts import POLICIES
    from tests.test_repairs import MENU, PAGE

    def labels(language):
        names = on_the_site(language) | {
            "orders": orders_page(language),
            "invoice": invoice_button(language),
            "contact": last_text_beside(ACCOUNT_LINKS, "'/contact'", language),
            "repair": PAGE[language],
            "repair menu": MENU[language],
            **{f"stage {i}": name for i, name in enumerate(order_stages(language))},
        }
        by_text = {text: key for key, text in names.items()}
        return [by_text[name] for name in names_in_quotes(language, POLICIES[language])]

    assert labels("ar") == labels("en")
    assert "contact" in labels("ar")

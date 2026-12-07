"""Guards the knowledge base against policy answers the app does not offer.

Facts: cash on delivery only; returns through an optional return request and
a return visit at any branch; shipping fee and delivery estimate at checkout;
no fixed return window, refund timeframe or tracking channel outside My Orders.
A forbidden term may appear only in a sentence that denies it.
"""

import json
import re
from pathlib import Path

import pytest

KB_PATH = Path(__file__).resolve().parents[1] / "damascene_knowledge_base.json"
KB = json.loads(KB_PATH.read_text(encoding="utf-8"))

FORBIDDEN_EN = re.compile(
    r"credit card|debit card|corporate card|paypal|stripe|apple pay|google pay|bank transfer|wire transfer|"
    r"instal+ments?|store credit|gift voucher|\bsms\b|whatsapp|tracking number|tracking link|\bdhl\b|aramex|fedex|"
    r"original payment method|business days|within \d+ days|\d+ ?(?:to|-) ?\d+ (?:business )?days|\d+-day|"
    r"free shipping|return label|guest checkout",
    re.IGNORECASE,
)
FORBIDDEN_AR = re.compile(
    r"بطاقة ائتمان|البطاقات الائتمانية|بطاقات الدفع|بطاقة دفع|باي ?بال|سترايب|تحويل بنكي|حوالة|تقسيط|"
    r"رصيد متجر|رصيد المتجر|بطاقة هدية|رسائل نصية|رسالة نصية|واتس ?اب|رقم تتبع|رابط تتبع|طريقة الدفع الأصلية|"
    r"أيام عمل|خلال \d+ يوم|\d+ (?:إلى|-) \d+ (?:يوم|أيام)|شحن مجاني|الشحن المجاني"
)
NEGATION_EN = re.compile(
    r"\b(no|not|don't|doesn't|do not|does not|never|without|neither|nor|isn't|aren't|cannot|can't|none|instead of|rather than|only)\b",
    re.IGNORECASE,
)
NEGATION_AR = re.compile(r"(^|[\s،,.(])(لا|ليس|ليست|لسنا|لن|لم|دون|بدون|غير|ولا|فلا|فقط|بدلاً)([\s،,.)]|$)")
ARABIC_INDIC_DIGITS = re.compile(r"[٠-٩۰-۹]")


def sentences(text):
    return re.split(r"(?<=[.!?؟])\s+|\n", text)


def affirmative_hits(answer, forbidden, negation):
    return [s for s in sentences(answer) if forbidden.search(s) and not negation.search(s)]


def test_knowledge_base_keeps_every_entry():
    assert len(KB) == 2035
    assert len({entry["id"] for entry in KB}) == len(KB)
    for entry in KB:
        for field in ("category", "question_ar", "answer_ar", "question_en", "answer_en"):
            assert entry[field].strip(), (entry["id"], field)


@pytest.mark.parametrize(("language", "forbidden", "negation"), [("en", FORBIDDEN_EN, NEGATION_EN), ("ar", FORBIDDEN_AR, NEGATION_AR)])
def test_no_answer_promises_a_policy_the_app_does_not_have(language, forbidden, negation):
    offenders = {
        entry["id"]: hits
        for entry in KB
        if (hits := affirmative_hits(entry[f"answer_{language}"], forbidden, negation))
    }
    assert offenders == {}


def test_payment_answer_is_cash_on_delivery():
    entry = next(e for e in KB if e["id"] == "ORD-009")
    assert "cash on delivery" in entry["answer_en"].lower()
    assert "عند الاستلام" in entry["answer_ar"]


def test_return_policy_answer_uses_the_branch_return_visit():
    entry = next(e for e in KB if e["id"] == "CAT-009")
    assert "any of our branches" in entry["answer_en"]
    assert "14" not in entry["answer_en"] + entry["answer_ar"]


def test_policy_answers_use_western_digits():
    policy = {"orders_and_payment", "shipping_and_delivery", "customer_service", "custom_orders"}
    offenders = [e["id"] for e in KB if e["category"] in policy and ARABIC_INDIC_DIGITS.search(e["answer_ar"])]
    assert offenders == []

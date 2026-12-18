"""Guards the knowledge base against answers that contradict the store policy
approved in decision #193.

Facts: prices in US dollars; inside Syria cash on delivery only and one standard
shipping option whose cost is not fixed in advance and is paid to the courier on
delivery; no stated delivery times; outside Syria the team contacts the customer
after the order; returns within 3 days of delivery at any branch, refunded in
cash; cancellation through the team before shipping; no direct exchange.

Rule 18 terms (fee amounts, delivery times, express shipping, card, PayPal or
wallet payments, e-mail notifications, certificates of authenticity, invoices,
GDPR, store credit, currency conversion, phone or WhatsApp numbers) are not
mentioned at all. The facts #193 itself denies (tracking numbers, SMS, direct
exchanges) may appear only in a sentence that denies them.
"""

import json
import re
from pathlib import Path

import pytest

KB_PATH = Path(__file__).resolve().parents[1] / "damascene_knowledge_base.json"
KB = json.loads(KB_PATH.read_text(encoding="utf-8"))


@pytest.mark.parametrize("entry_id", ["CAT-012", "ORD-011", "SVC-121"])
def test_currency_answers_explain_the_dollar_prefix(entry_id):
    entry = next(e for e in KB if e["id"] == entry_id)
    assert "علامة $ قبل" in entry["answer_ar"]
    assert "$ immediately before" in entry["answer_en"]


# Facts #193 denies: these may appear only in a sentence that denies them.
FORBIDDEN_EN = re.compile(
    r"bank transfer|wire transfer|instal+ments?|gift voucher|\bsms\b|text messages?|tracking number|tracking link|"
    r"\bdhl\b|aramex|fedex|original payment method|business days|free shipping|return label|guest checkout|"
    r"(?<!cultural )exchang(?!e ideas)|swap",
    re.IGNORECASE,
)
FORBIDDEN_AR = re.compile(
    r"سترايب|تحويل بنكي|حوالة|تقسيط|رسائل نصية|رسالة نصية|رقم تتبع|رابط تتبع|طريقة الدفع الأصلية|"
    r"أيام عمل|شحن مجاني|الشحن المجاني|الاستبدال|استبدال (?:ال)?(?:قطع|طلب|منتج)|مسار استبدال|تبديل القطعة"
)
# Rule 18: never mentioned, not even to deny them.
UNSTATED_EN = re.compile(
    r"express (?:shipping|delivery|option|service)|or express|expedited|priority shipping|certificate|certif|gdpr|"
    r"general data protection|invoice|store credit|account credit|\bcurrenc|exchange rate|"
    r"(?:credit|debit|bank|payment|gift) cards?|\bcards?,? (?:or|and) (?:online|bank)|(?:take|accept)\w* cards?|"
    r"card payments?|paypal|apple pay|google pay|stripe|wallet|whatsapp|call us|hotline|telephone|"
    r"\bour (?:phone|number)|e-?mail(?! address)|newsletter|\$ ?\d|\d+ ?(?:usd|dollars?)\b",
    re.IGNORECASE,
)
UNSTATED_AR = re.compile(
    r"(?:شحن|توصيل)\S*\s+(?:ال)?(?:سريع|مستعجل|السريع)|شهادة (?:ال)?أصالة|شهادة توثق|شهادة منشأ|GDPR|"
    r"حماية البيانات العامة|فاتورة|فواتير|رصيد|تحويل (?:ال)?عمل|سعر الصرف|عملة|عملات|بطاقة ائتمان|"
    r"بطاقات الائتمان|بطاقات? (?:ال)?دفع|بطاقة مصرفية|(?:بال|أو ال|نقبل ال|يقبل ال)بطاقات|بطاقات? (?:ال)?هدايا|"
    r"بطاقة هدية|باي ?بال|محفظ|واتس|"
    r"اتصلوا بنا|اتصل بنا|أرقام (?:ال)?هاتف|رقم هاتفنا|الخط الساخن|البريد الإلكتروني|بريد إلكتروني|بريدية|"
    r"النشرة البريدية|\$ ?\d|\d+ ?دولار"
)
# The policy before #193: shipping fees and estimates at checkout, a choice of
# shipping, packaging options, no stated return window.
OLD_POLICY_EN = re.compile(
    r"shipping (?:fee|cost)[^.]*(?:checkout|calculated|before you confirm|added to)|estimated (?:time|delivery)|"
    r"delivery estimate|(?:standard|regular) or express|shipping options? at checkout|choose[^.]*shipping|"
    r"gift[- ]wrap|packaging (?:option|fee|choice)|period (?:available )?for returns|return window[^.]*team|"
    r"focus(?:es)? on (?:delivery within )?syria|confirm[^.]*before (?:you )?order|no fixed return|within (?!3 days)\d+ days|(?<!\d)(?!3-day)\d+-day|\d+ ?(?:to|-|–) ?\d+ (?:business )?(?:days|weeks)",
    re.IGNORECASE,
)
OLD_POLICY_AR = re.compile(
    r"رسوم الشحن[^.]*(?:إتمام الطلب|تُحسب|قبل تأكيد)|المدة التقديرية|(?:العادي|العادية) و(?:ال)?سريع|"
    r"تختار[^.]*(?:الشحن|طريقة الشحن)|تغليف (?:ال)?هد(?:ية|ايا)|خيارات (?:ال)?تغليف|رسوم (?:ال)?تغليف|"
    r"نركّز حالياً|نركز حاليا|المدة المتاحة للإرجاع|مدة محددة للإرجاع|خلال (?!3 أيام)\d+ (?:يوم|أيام)|\d+ ?(?:إلى|-|–) ?\d+ (?:يوم|أيام|أسابيع)"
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


@pytest.mark.parametrize(("language", "forbidden", "negation"), [("en", FORBIDDEN_EN, NEGATION_EN), ("ar", FORBIDDEN_AR, NEGATION_AR)], ids=["en", "ar"])
def test_no_answer_promises_a_policy_the_app_does_not_have(language, forbidden, negation):
    offenders = {
        entry["id"]: hits
        for entry in KB
        if (hits := affirmative_hits(entry[f"answer_{language}"], forbidden, negation))
    }
    assert offenders == {}


@pytest.mark.parametrize(("language", "unstated"), [("en", UNSTATED_EN), ("ar", UNSTATED_AR)], ids=["en", "ar"])
def test_no_answer_mentions_a_rule_18_term(language, unstated):
    offenders = {
        entry["id"]: match.group(0)
        for entry in KB
        if (match := unstated.search(entry[f"answer_{language}"]))
    }
    assert offenders == {}


@pytest.mark.parametrize(("language", "old_policy"), [("en", OLD_POLICY_EN), ("ar", OLD_POLICY_AR)], ids=["en", "ar"])
def test_no_answer_keeps_the_policy_before_decision_193(language, old_policy):
    offenders = {
        entry["id"]: match.group(0)
        for entry in KB
        if (match := old_policy.search(entry[f"answer_{language}"]))
    }
    assert offenders == {}


def test_no_answer_uses_an_em_dash():
    offenders = [e["id"] for e in KB if "—" in e["answer_en"] + e["answer_ar"]]
    assert offenders == []


@pytest.mark.parametrize("entry_id", ["ORD-089", "ORD-169", "ORD-180", "ORD-196", "SVC-192"])
def test_decision_193_removes_certificates_invoices_and_gdpr(entry_id):
    entry = next(e for e in KB if e["id"] == entry_id)
    text = entry["answer_en"] + entry["answer_ar"]
    for term in ("certificate", "invoice", "GDPR", "شهادة", "فاتورة", "حماية البيانات"):
        assert term not in text, (entry_id, term)


def test_shipping_answer_is_one_standard_option_paid_to_the_courier():
    entry = next(e for e in KB if e["id"] == "CAT-007")
    assert "courier" in entry["answer_en"] and "مندوب" in entry["answer_ar"]
    assert "express" not in entry["answer_en"].lower() and "السريع" not in entry["answer_ar"]


def test_payment_answer_is_cash_on_delivery():
    entry = next(e for e in KB if e["id"] == "ORD-009")
    assert "cash on delivery" in entry["answer_en"].lower()
    assert "عند الاستلام" in entry["answer_ar"]


def test_return_policy_answer_is_three_days_at_a_branch_with_a_cash_refund():
    entry = next(e for e in KB if e["id"] == "CAT-009")
    assert "any of our branches" in entry["answer_en"] or "any branch" in entry["answer_en"]
    assert "3 days" in entry["answer_en"] and "3 أيام" in entry["answer_ar"]
    assert "cash" in entry["answer_en"] and "نقد" in entry["answer_ar"]
    assert "14" not in entry["answer_en"] + entry["answer_ar"]


def test_policy_answers_use_western_digits():
    policy = {"orders_and_payment", "shipping_and_delivery", "customer_service", "custom_orders"}
    offenders = [e["id"] for e in KB if e["category"] in policy and ARABIC_INDIC_DIGITS.search(e["answer_ar"])]
    assert offenders == []

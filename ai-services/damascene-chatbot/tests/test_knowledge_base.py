"""Guards the knowledge base against answers that contradict the store policy
approved in decision #193.

Facts: prices in US dollars; inside Syria cash on delivery only and one standard
shipping option whose cost is not fixed in advance and is paid to the courier on
delivery; no stated delivery times; outside Syria the team contacts the customer
after the order; returns within 3 days of delivery at any branch, refunded in
cash; cancellation through the team before shipping; no direct exchange.

Rule 18 terms (fee amounts, delivery times, express shipping, card, PayPal or
wallet payments, certificates of authenticity, GDPR, store credit, currency
conversion) are not mentioned at all. The phone, WhatsApp and Instagram are in
test_contact.py. The facts #193
itself denies (tracking numbers, SMS, direct exchanges) may appear only in a
sentence that denies them.

Spec #379 changed one part of rule 18: the store now emails the order invoice, a
cancellation, one rating request, and the links that activate an account, choose a
new password or confirm a new email. Only the entries in ABOUT_EMAILS may name an
email or an invoice, and each says what the site does. Nothing is emailed when an
order ships or moves on, and there is no PDF of the invoice and no newsletter.

Spec #389 (ADR 0057): customers sign in and sign up with Google. Only the entries in
ABOUT_GOOGLE, and the ones about signing up and a forgotten password, may name it.
"""

import json
import re
from pathlib import Path

import pytest

KB_PATH = Path(__file__).resolve().parents[1] / "damascene_knowledge_base.json"
KB = json.loads(KB_PATH.read_text(encoding="utf-8"))


def test_the_store_is_called_damascene_art_in_arabic_too():
    """The owner's rule of 2026-12-23. «الفن الدمشقي» stays the name of the craft."""
    old_name = re.compile(r"(?<!ال)فن دمشقي?|دمشق آرت|'الفن الدمشقي'")
    named = [entry["id"] for entry in KB for field in ("question_ar", "answer_ar") if old_name.search(entry[field])]
    assert named == []


def test_cigar_storage_needs_a_custom_request_and_the_teams_confirmation():
    entry = next(item for item in KB if item["id"] == "CST-106")
    assert "طلب خاص" in entry["answer_ar"] and "يؤكد الفريق إمكان تنفيذه" in entry["answer_ar"]
    assert "custom request" in entry["answer_en"] and "team confirms whether it can be made" in entry["answer_en"]


def test_custom_writing_on_brass_leaves_the_method_to_the_team():
    for entry in KB:
        if entry["id"] in {"ORD-185", "ORD-243"}:
            assert "engraved" not in entry["answer_en"] and "engraving" not in entry["answer_en"]
            assert "النقش" not in entry["answer_ar"]


def test_3d_models_are_named_only_to_a_customer_who_asks_for_them():
    """The owner's decision of 2026-12-28 (#402): the store usually has none, and tries to get them for whoever contacts it."""
    models = re.compile(r"3D|(?:نماذج|تصاميم) ثلاثية|three-dimensional (?:model|render|design)")
    naming = {entry["id"]: entry for entry in KB if models.search(entry["answer_ar"] + entry["answer_en"])}
    assert set(naming) == {"SVC-115", "CST-133"}
    for entry in naming.values():
        assert "3D" in entry["question_ar"] and "3D" in entry["question_en"]
        assert "عادةً" in entry["answer_ar"] and "تواصلوا معنا" in entry["answer_ar"]
        assert "do not usually" in entry["answer_en"] and "contact us" in entry["answer_en"]


@pytest.mark.parametrize("entry_id", ["CAT-012", "ORD-011", "SVC-121"])
def test_currency_answers_explain_the_dollar_prefix(entry_id):
    entry = next(e for e in KB if e["id"] == entry_id)
    assert "علامة $ قبل" in entry["answer_ar"]
    assert "$ immediately before" in entry["answer_en"]


# Facts #193 denies: these may appear only in a sentence that denies them.
FORBIDDEN_EN = re.compile(
    r"bank transfer|wire transfer|instal+ments?|gift voucher|\bsms\b|text messages?|tracking number|tracking link|"
    r"\bdhl\b|aramex|fedex|original payment method|business days|free shipping|return label|guest checkout|"
    r"(?<!cultural )exchang(?!e ideas)|swap|\bpdf\b|marketing emails?",
    re.IGNORECASE,
)
FORBIDDEN_AR = re.compile(
    r"سترايب|تحويل بنكي|حوالة|تقسيط|رسائل نصية|رسالة نصية|رقم تتبع|رابط تتبع|طريقة الدفع الأصلية|"
    r"أيام عمل|شحن مجاني|الشحن المجاني|الاستبدال|استبدال (?:ال)?(?:قطع|طلب|منتج)|مسار استبدال|تبديل القطعة|PDF|رسائل تسويقية"
)
# Rule 18: never mentioned, not even to deny them.
UNSTATED_EN = re.compile(
    r"express (?:shipping|delivery|option|service)|or express|expedited|priority shipping|certificate|certif|gdpr|"
    r"general data protection|store credit|account credit|\bcurrenc|exchange rate|"
    r"(?:credit|debit|bank|payment|gift) cards?|\bcards?,? (?:or|and) (?:online|bank)|(?:take|accept)\w* cards?|"
    r"card payments?|paypal|apple pay|google pay|stripe|wallet|hotline|"
    r"newsletter|\$ ?\d|\d+ ?(?:usd|dollars?)\b",
    re.IGNORECASE,
)
UNSTATED_AR = re.compile(
    r"(?:شحن|توصيل)\S*\s+(?:ال)?(?:سريع|مستعجل|السريع)|شهادة (?:ال)?أصالة|شهادة توثق|شهادة منشأ|GDPR|"
    r"حماية البيانات العامة|رصيد|تحويل (?:ال)?عمل|سعر الصرف|عملة|عملات|بطاقة ائتمان|"
    r"بطاقات الائتمان|بطاقات? (?:ال)?دفع|بطاقة مصرفية|(?:بال|أو ال|نقبل ال|يقبل ال)بطاقات|بطاقات? (?:ال)?هدايا|"
    r"بطاقة هدية|باي ?بال|محفظ|الخط الساخن|بريدية|"
    r"النشرة البريدية|\$ ?\d|\d+ ?دولار"
)
# Spec #379: what only the entries in ABOUT_EMAILS may name.
EMAIL_TOPIC_EN = re.compile(r"invoice|e-?mail(?! address)", re.IGNORECASE)
EMAIL_TOPIC_AR = re.compile(r"فاتور|فواتير|البريد الإلكتروني|بريد إلكتروني|بريد (?:ال)?حساب|\bبريدكم?\b|رسا\S+ بالبريد")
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
    assert len(KB) == 2046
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


INVOICE = ("فاتور", "بريد حساب"), ("invoice", "email of your account")
INVOICE_AGAIN = (
    ("«أرسل الفاتورة إلى بريدي»", "صفحة الطلب التي تُفتح من «طلباتي»"),
    ("'Email me the invoice'", "on the order's page, which opens from My orders"),
)
FORGOTTEN_PASSWORD = (
    ("«نسيت كلمة المرور؟» في صفحة تسجيل الدخول", "كلمة مرور جديدة", "لمدة ساعة", "مرة واحدة", "رابطاً جديداً"),
    ("'Forgot your password?' on the sign-in page", "a new password", "one hour", "works once", "a new link"),
)
# The same link, where the answer is not about a forgotten one.
FORGOTTEN_PASSWORD_LINK = (("كلمة مرور جديدة", "لمدة ساعة", "مرة واحدة"), ("a new password", "one hour", "works once"))
ACTIVATION = ("لتفعيل الحساب", "24 ساعة", "رابطاً جديداً"), ("activate your account", "24 hours", "a new link")
GOOGLE_OPENS_AT_ONCE = ("«الدخول عبر Google»", "Gmail أو Google Workspace", "دون رابط تفعيل"), ("'Continue with Google'", "Gmail or Google Workspace", "no activation link")
GOOGLE_HAS_NONE = ("فُتح حسابكم عبر Google", "حتى تنشئوها"), ("opened your account with Google", "until you create one")
NEW_EMAIL_CONFIRMED = ("صفحة «حسابي»", "رابط التأكيد", "البريد الجديد"), ("My account page", "confirmation link", "new address")
CANCELLATION = ("عند إلغائه", "بريد حسابك"), ("When it is cancelled", "email of your account")
RATING_ONCE = ("بعد تسليم طلبكم", "رسالة واحدة", "تقييم المتجر"), ("After your order is delivered", "one email", "rate the store", "My Orders")
NO_PROGRESS_EMAIL = ("لا نرسل رسائل بالبريد", "«طلباتي»"), ("do not send emails", "My orders")
NO_MARKETING = ("لا نرسل رسائل تسويقية",), ("do not send marketing emails",)
SPAM_FIRST = ("مجلد البريد غير المرغوب",), ("spam folder",)

# Every entry that may name an email or an invoice, with what its answer has to say. Entries that
# answer the same question share their facts, so they cannot drift apart.
ABOUT_EMAILS = {
    # after the order is confirmed
    "CAT-012": [INVOICE],
    "ORD-005": [INVOICE],
    "ORD-006": [INVOICE],
    "ORD-260": [INVOICE],
    # "will I get an invoice?"
    "ORD-016": [INVOICE, INVOICE_AGAIN, SPAM_FIRST],
    "SHP-172": [INVOICE, INVOICE_AGAIN],
    "ORD-239": [INVOICE],
    # another copy
    "ORD-061": [INVOICE_AGAIN],
    "ORD-108": [INVOICE_AGAIN],
    "SVC-178": [INVOICE_AGAIN],
    # "the email did not arrive"
    "ORD-084": [INVOICE, SPAM_FIRST, INVOICE_AGAIN],
    "ORD-171": [INVOICE, SPAM_FIRST, INVOICE_AGAIN],
    "SVC-085": [INVOICE, SPAM_FIRST, INVOICE_AGAIN],
    # paper in the parcel, and gifts
    "ORD-096": [INVOICE],
    "ORD-196": [INVOICE],
    "SHP-038": [INVOICE],
    "SVC-111": [INVOICE],
    # nothing when the order ships or moves on
    "ORD-249": [NO_PROGRESS_EMAIL, INVOICE],
    "SHP-118": [NO_PROGRESS_EMAIL],
    # cancellation and rating
    "ORD-028": [CANCELLATION],
    "ORD-068": [CANCELLATION],
    "ORD-150": [RATING_ONCE],
    # the account
    "SVC-016": [ACTIVATION, SPAM_FIRST, GOOGLE_OPENS_AT_ONCE],
    "ORD-102": [FORGOTTEN_PASSWORD, SPAM_FIRST],
    "SVC-018": [FORGOTTEN_PASSWORD, SPAM_FIRST, GOOGLE_HAS_NONE],
    "ORD-152": [NEW_EMAIL_CONFIRMED],
    "SVC-054": [NEW_EMAIL_CONFIRMED, (("24 ساعة",), ("24 hours",)), SPAM_FIRST],
    # newsletters
    "SVC-028": [NO_MARKETING],
    "SVC-036": [NO_MARKETING],
    "SVC-070": [NO_MARKETING],
}


GOOGLE_BUTTON = ("«الدخول عبر Google»",), ("'Continue with Google'",)
GOOGLE_VOUCHES = ("Gmail أو Google Workspace",), ("Gmail or Google Workspace",)
NOT_THE_GOOGLE_PASSWORD = ("كلمة مرور حسابكم في موقعنا", "لا كلمة مرور Google", "لنتأكد من أن الحساب لكم"), (
    "the password of your account on our site", "not your Google password", "to be sure that the account is yours",
)
FIRST_PASSWORD = ("«إنشاء كلمة مرور»", "صفحة «حسابي»"), ("'Create password'", "'My account' page")
GOOGLE_AFTER_THE_PASSWORD = (
    ("تنتهي جلساتكم على كل الأجهزة", "يبقى الدخول عبر Google", "وقد نطلب كلمة المرور الجديدة مرة واحدة"),
    ("signed out on every device", "Google still opens the same account", "We may ask for the new password once"),
)

# Every entry about signing in with Google, with what its answer has to say (#393, ADR 0057).
ABOUT_GOOGLE = {
    # how
    "SVC-201": [GOOGLE_BUTTON, GOOGLE_VOUCHES, (("صفحة تسجيل الدخول", "صفحة إنشاء الحساب", "دون نموذج"), ("sign-in page", "create-account page", "no form"))],
    # why an activation email came, and why the password was asked for
    "SVC-202": [GOOGLE_VOUCHES, GOOGLE_BUTTON, SPAM_FIRST, (("مرة واحدة", "Yahoo"), ("once", "Yahoo"))],
    "SVC-203": [NOT_THE_GOOGLE_PASSWORD, GOOGLE_VOUCHES, (("مرة واحدة", "كلمة مرور جديدة، فقد نطلبها مرة واحدة", "«نسيت كلمة المرور؟»"), ("once", "a new password, we may ask for it once", "'Forgot your password?'"))],
    # a password for an account without one, and Google after it
    "SVC-204": [FIRST_PASSWORD, FORGOTTEN_PASSWORD_LINK, GOOGLE_AFTER_THE_PASSWORD, GOOGLE_VOUCHES],
    # an account from before
    "SVC-205": [GOOGLE_VOUCHES, (("الحساب نفسه", "لا يُنشأ حساب ثانٍ", "كلمة مرور الحساب مرة واحدة", "لم يُفعَّل", "كلمة مروره السابقة تتوقف"), ("the same account", "no second account", "the account's password once", "never activated", "its earlier password stops working"))],
    # what comes from Google
    "SVC-021": [(("إذا دخلتم عبر Google", "اسمكم وبريدكم وصورتكم", "والرقم الذي يميّز به حسابكم"), ("sign in with Google", "your name, your email address and your picture", "the number that Google gives your account"))],
    "SVC-206": [(("اسمكم وبريدكم وصورتكم", "والرقم الذي تميّز به Google حسابكم", "لا نرى كلمة مرور Google"), ("Your name, your email address and your picture", "the number that Google gives your account", "never see your Google password"))],
    "SVC-207": [(("مرة واحدة", "صفحة «حسابي»", "لا تعود صورة Google"), ("once", "'My account' page", "the Google picture does not come back"))],
    "SVC-210": [(("رقم الهاتف", "عند أول طلب"), ("phone number", "when you place your first order"))],
    # what there is not
    "SVC-208": [(("لا يوجد زر", "صفحة تسجيل الدخول"), ("There is no button", "sign-in page")), FIRST_PASSWORD],
    "SVC-209": [(("لا يتوفر", "Google", "البريد وكلمة المرور"), ("is not available", "Google", "email and password"))],
    "SVC-211": [(("للعملاء فقط", "«دخول المدراء»"), ("for customers only", "'Staff sign in'"))],
}
ABOUT_BOTH = ABOUT_EMAILS | ABOUT_GOOGLE


def in_order(text, facts):
    """Whether the facts appear in the text one after the other."""
    position = 0
    for fact in facts:
        position = text.find(fact, position)
        if position < 0:
            return False
    return True


@pytest.mark.parametrize("entry_id", ABOUT_BOTH)
def test_an_answer_about_an_email_or_google_says_what_the_site_does(entry_id):
    entry = next(e for e in KB if e["id"] == entry_id)
    for arabic, english in ABOUT_BOTH[entry_id]:
        for fact in arabic:
            assert fact in entry["answer_ar"], (entry_id, fact)
        for fact in english:
            assert fact in entry["answer_en"], (entry_id, fact)


@pytest.mark.parametrize("entry_id", [entry_id for entry_id, facts in ABOUT_EMAILS.items() if SPAM_FIRST in facts and INVOICE_AGAIN in facts])
def test_a_missing_invoice_is_looked_for_then_sent_again_then_the_team_is_asked(entry_id):
    entry = next(e for e in KB if e["id"] == entry_id)
    assert in_order(entry["answer_ar"], ("مجلد البريد غير المرغوب", INVOICE_AGAIN[0][0], "تواصل معنا"))
    assert in_order(entry["answer_en"], ("spam folder", INVOICE_AGAIN[1][0], "Contact us"))


@pytest.mark.parametrize(("language", "topic"), [("en", EMAIL_TOPIC_EN), ("ar", EMAIL_TOPIC_AR)], ids=["en", "ar"])
def test_no_other_answer_names_an_email_or_an_invoice(language, topic):
    offenders = {
        entry["id"]: match.group(0)
        for entry in KB
        if entry["id"] not in ABOUT_BOTH and (match := topic.search(entry[f"answer_{language}"]))
    }
    assert offenders == {}


@pytest.mark.parametrize("language", ("ar", "en"))
def test_no_other_answer_names_google(language):
    named = {entry["id"] for entry in KB if "Google" in entry[f"answer_{language}"]}
    assert named == {*ABOUT_GOOGLE, "SVC-016", "SVC-018"}


# ADR 0057: linking and unlinking from the account page, and other companies' sign-in, do not exist.
NOT_OFFERED_EN = re.compile(r"facebook|\bapple\b|\b(?:un)?link(?:s|ed|ing)?\b[^.]*\bGoogle\b", re.IGNORECASE)
NOT_OFFERED_AR = re.compile(r"facebook|\bapple\b|فيسبوك|(?:ربط|فك ربط)[^.]*Google", re.IGNORECASE)


@pytest.mark.parametrize(("language", "promise", "negation"), [("en", NOT_OFFERED_EN, NEGATION_EN), ("ar", NOT_OFFERED_AR, NEGATION_AR)], ids=["en", "ar"])
def test_answers_name_what_google_sign_in_does_not_offer_only_to_deny_it(language, promise, negation):
    answers = {entry_id: next(e for e in KB if e["id"] == entry_id)[f"answer_{language}"] for entry_id in ABOUT_GOOGLE}

    assert {entry_id for entry_id, answer in answers.items() if promise.search(answer)} >= {"SVC-208", "SVC-209"}
    assert {entry_id: hits for entry_id, answer in answers.items() if (hits := affirmative_hits(answer, promise, negation))} == {}


def test_no_answer_offers_privacy_settings_the_site_does_not_have():
    # The site has no visitor analytics and no cookie settings (SVC-123).
    offered = re.compile(r"cookie settings|decline analytics|إعدادات ملفات تعريف الارتباط|رفض التحليلات")
    assert [e["id"] for e in KB if offered.search(e["answer_en"] + e["answer_ar"])] == []


PRIVACY_PAGE = KB_PATH.resolve().parents[2] / "frontend/customer-guest/src/reading/words/privacy.ts"
# What the site gives to other companies, and what it gives to none. The privacy page says it, and an answer that leaves one out misleads.
GIVEN = {
    "ar": ["لا نبيع", "بالذكاء الاصطناعي لدى شركات أخرى", "للمساعد", "صورة غرفت", "نص تقييم", "رمّم صندوقك", "ولا نرسلها إلى أي شركة"],
    "en": ["do not sell your data", "artificial intelligence run by other companies", "write to the assistant", "photo of your room", "text of your review", "Repair your box", "go to no other company"],
}


@pytest.mark.parametrize("language", ("ar", "en"))
def test_the_answers_about_third_parties_say_what_the_privacy_page_says(language):
    asked = [e for e in KB if "third parties" in e["question_en"]]
    assert {e["id"] for e in asked} >= {"SVC-020", "ORD-206"}
    texts = {"the page": PRIVACY_PAGE.read_text(encoding="utf-8")} | {e["id"]: e[f"answer_{language}"] for e in asked}
    assert {name: missing for name, text in texts.items() if (missing := [words for words in GIVEN[language] if words not in text])} == {}


@pytest.mark.parametrize(("path", "times"), [("README.md", 2), ("INTEGRATION.md", 3), ("../../docs/api.md", 1)])
def test_the_docs_state_the_number_of_entries(path, times):
    stated = re.findall(r"([\d,]+)(?: QA pairs|-pair knowledge base| bilingual Q&A pairs)|\"kb_size\": (\d+)", (KB_PATH.parent / path).read_text(encoding="utf-8"))
    assert [int("".join(number).replace(",", "")) for number in stated] == [len(KB)] * times


# Before #384 a customer who forgot the password had to ask the team.
TEAM_RESTORES_ACCESS_EN = re.compile(r"(?:team|staff)[^.]*(?:regain|restore|recover|reset)[^.]*(?:access|account|password)", re.IGNORECASE)
TEAM_RESTORES_ACCESS_AR = re.compile(r"(?:فريق|موظف)[^.]*(?:استعادة|إعادة تعيين)[^.]*(?:حساب|كلمة المرور|الوصول)")
# An email that follows the order after it is confirmed, within one clause; a sentence may only
# deny it.
PROGRESS_EMAIL_EN = re.compile(
    r"(?:e-?mail|notif|messag)[^.,]*(?:when|once|as soon as|each time)[^.,]*(?:\bships?\b|shipped|stage|status|on its way)|"
    r"(?:when|once|as soon as|each time)[^.,]*(?:\bships?\b|shipped|on its way)[^.]*(?:e-?mail|notif)",
    re.IGNORECASE,
)
PROGRESS_EMAIL_AR = re.compile(r"(?:نرسل|تصلك|يصلك|سيصل)[^.،]*(?:رسالة|رسائل|بريد|إشعار)[^.،]*(?:شحن|مرحلة|المراحل|حالة)")


@pytest.mark.parametrize(
    ("language", "stale"), [("en", TEAM_RESTORES_ACCESS_EN), ("ar", TEAM_RESTORES_ACCESS_AR)], ids=["en", "ar"]
)
def test_no_answer_sends_a_forgotten_password_to_the_team(language, stale):
    offenders = {e["id"]: match.group(0) for e in KB if (match := stale.search(e[f"answer_{language}"]))}
    assert offenders == {}


@pytest.mark.parametrize(
    ("language", "promise", "negation"),
    [("en", PROGRESS_EMAIL_EN, NEGATION_EN), ("ar", PROGRESS_EMAIL_AR, NEGATION_AR)],
    ids=["en", "ar"],
)
def test_no_answer_promises_an_email_about_the_order_progress(language, promise, negation):
    offenders = {e["id"]: hits for e in KB if (hits := affirmative_hits(e[f"answer_{language}"], promise, negation))}
    assert offenders == {}


@pytest.mark.parametrize("entry_id", ABOUT_BOTH)
def test_an_answer_about_an_email_never_says_when_it_arrives(entry_id):
    entry = next(e for e in KB if e["id"] == entry_id)
    for sentence in sentences(entry["answer_en"]):
        if EMAIL_TOPIC_EN.search(sentence):
            assert not re.search(r"\bminutes?\b|instantly|immediately", sentence)
    for sentence in sentences(entry["answer_ar"]):
        if EMAIL_TOPIC_AR.search(sentence):
            assert not re.search(r"دقائق|دقيقة|فوراً|في الحال", sentence)


def test_no_answer_uses_an_em_dash():
    offenders = [e["id"] for e in KB if "—" in e["answer_en"] + e["answer_ar"]]
    assert offenders == []


# #402. A sentence-wide negation exception would hide promises such as
# "no limit" and "no plastic". Allow denials only at the relevant verb.
UNSUPPORTED = {
    "lead": (r"خال[يةٍ]* (?:تماماً )?من الرصاص|بلا رصاص|لا يحتوي على الرصاص", r"lead[- ]free|free of lead|contains? no lead"),
    "food": (
        r"آمن\S* (?:تماماً |ومناسبة )?ل(?:لطعام|لأغذية|(?:تقديم|حفظ|ملامسة) (?:الأطعمة|الطعام))|آمن\S* غذائياً",
        r"food[- ]safe\b|safe (?:for (?:serving )?|to serve )food",
    ),
    "sterilisation": (r"تعقيم|نعقّم|نعقم|معقّ?م", r"sterili[sz]|saniti[sz]"),
    "crates": (
        r"(?:صناديق|صندوق) (?:ال)?خشبي\S* (?:للشحن|(?:ال)?مبطن|(?:ال)?مخصص)|صناديق شحن خشبية|"
        r"صناديقنا الخشبية (?:مصنوعة من مواد متينة|مثبتة)|(?:نصنع|نشحن|نغلّ?ف|نستخدم)[^.]*صناديق خشبية",
        r"wooden (?:shipping )?crates?",
    ),
    "contracts": (
        r"توقيع اتفاقيات عدم الإفصاح|(?:نقدّ?م|نوقّ?ع|تطوير|نضمن|نوفّ?ر)[^.]*?(?:عقود|اتفاقيات|تصاميم) حصرية",
        r"sign(?:ing)? (?:an? )?(?:non-disclosure|exclusive|NDAs?)|(?:offer|develop|guarantee|provide)[^.]*exclusive (?:contracts?|designs?|agreements?)",
    ),
    "glass": (
        r"زجاجنا|مصابيحنا الزجاجية|كؤوسنا الزجاجية|(?<!لا )ن(?:عرض|بيع|صنع|وفّ?ر) (?:منتجات من |كؤوساً? من )?(?:ال)?زجاج\S* (?:ال)?منفوخ",
        r"\bour (?:hand[- ])?blown[- ]glass|our (?:syrian |ornamental )?glass (?:tumblers|lamps|globes)|"
        r"\bwe (?:offer|sell|make) (?:hand[- ])?blown[- ]glass",
    ),
    "tea": (
        r"ت(?:تحمل|حمل) حرارة الشاي|مناسب\S* للشاي الساخن|يمكن[^.]*الشاي الساخن[^.]*الزجاج المنفوخ",
        r"(?:withstand|suitable for|safe for|can (?:serve|hold|pour|drink))[^.]*hot tea|hot tea (?:is safe|can be served)",
    ),
    "range": (
        r"صابوننا|بروكارنا|حريرنا|أعوادنا|صناعنا[^.]*آلات عود|(?<!لا )ن(?:بيع|قدّ?م|وفّ?ر|عرض|صنع) "
        r"(?:أقمشة |آلة |منتجات من )?(?:ال)?(?:حرير|عود\b|آلات عود|صابون|بروكار)",
        r"\bour (?:heritage |silk |damask |syrian )?(?:brocade|silk|ouds?\b|soap)|our [^.]*luthiers[^.]*ouds?\b|"
        r"\bwe (?:sell|offer|make|craft) (?:custom |laurel |an? |damascene )?(?:silk|ouds?\b|soap|brocade)",
    ),
    "deletion": (
        r"تُ?محى البيانات بشكل نهائي|تلبية طلبكم فوراً|(?:نحذف|حذف) (?:ال)?(?:حساب|بيانات)\S* (?:فور|مباشرة|في الحال)",
        r"data is permanently erased|fulfill your request promptly|delet\w* (?:your |the )?(?:account|data) (?:at once|immediately|instantly)|"
        r"account (?:is |will be )?deleted (?:at once|immediately|instantly)",
    ),
    "person": (r"(?:فرد|شخص) حقيقي[^.]*يقرأ|يقرأ[^.]*شخص حقيقي", r"real (?:person|member|human)[^.]*reads"),
    "quantity": (
        r"لا (?:يوجد |نضع )?حد(?:وداً?|اً)?(?: أقصى)? (?:ل(?!ه\b)|على)|ما تشاء من القطع|كمي(?:ة|ات) غير محدودة",
        r"no (?:maximum |quantity )?limits?\b|no maximum (?:order )?quantity|not impose a maximum|"
        r"unlimited (?:quantity|quantities)|as many (?:available )?(?:pieces|items) as you wish",
    ),
    "shell": (
        r"صدف[^.]*100%|100%[^.]*صدف|صدف\S* (?:ال)?طبيعي\S* (?:فقط|حصراً)|(?:حصرياً|فقط|سوى)[^.]*صدف\S* (?:ال)?طبيعي|"
        r"(?:لا نستخدم|نتجنب|دون بدائل|لا نلجأ)[^.]*بلاستيك|صدفنا (?:كله )?طبيعي",
        r"100% natural|exclusively (?:use |on )?natural|only natural (?:shell|mother-of-pearl)|"
        r"natural (?:shell|mother-of-pearl) only|(?:no|avoiding any|never use) plastic (?:alternatives?|substitutes?|or synthetic)|"
        r"our (?:shell|mother-of-pearl) is (?:always |entirely |exclusively )?natural",
    ),
    "wood": (
        r"(?<!لا )(?:نستخدم|نعتمد|أخشابنا|نقدّ?م|نصنع|نوفّ?ر)(?:(?!لا نستخدم)[^.])*?"
        r"(?:المشمش|الحور\b|السرو|الأبنوس|البلوط|الكينا|الأرز|الصنوبر|الماهوجني|القيقب|الساج)",
        r"\b(?:we (?:use|offer|select|make)|our (?:wood|timber|foundation|boxes)|we selectively use)"
        r"(?:(?!exclude )[^.])*?\b(?:apricot|poplar|cypress|ebony|oak|eucalyptus|cedar|pine|mahogany|maple|teak)\b",
    ),
    "wood_care": (
        r"(?:مسحة|قطرة|استخدام|استخدم|ضع|افرك|امسح|ادهن|بفرك)[^.]*?"
        r"(?:زيت (?:الزيتون|الجوز|(?:بذر )?الكتان)|شمع العسل|الزيت\b|الشمع\b|زيتاً|شمعاً|نواة جوز)|(?:زيّ?توا|شمّ?عوا) الخشب",
        r"(?:apply|application of|use|drop of|rub)[^.]*(?:olive oil|walnut oil|linseed oil|mineral oil|beeswax|wood wax)|"
        r"(?:oil|wax) (?:your |the )?(?:wood|inlay)|apply (?:oil|wax) to",
    ),
    "tiles": (
        r"إدخال عناصر خاصة|(?<!لا )(?:ننقش|نكتب|نحفر|نضيف|نضع|يمكن(?:نا|كم)? (?:نقش|كتابة|حفر|إضافة|وضع))[^.]*(?:القيشاني|البلاط)",
        r"introduce personalized elements|(?:engrave|write|add|put)[^.]*(?:name|logo)[^.]*tiles?|"
        r"tiles? can be (?:engraved|personalized)",
    ),
}


@pytest.mark.parametrize("topic", UNSUPPORTED)
def test_no_unsupported_shop_claim(topic):
    offenders = {}
    for language, pattern in zip(("ar", "en"), UNSUPPORTED[topic]):
        promise = re.compile(pattern, re.IGNORECASE)
        for entry in KB:
            if hit := promise.search(entry[f"answer_{language}"]):
                offenders[entry["id"], language] = hit.group()
    assert offenders == {}


@pytest.mark.parametrize("language", ("ar", "en"))
def test_answers_are_distinct(language):
    # The owner expressly froze these two pairs of identical replies in #402.
    frozen = [{"SVC-115", "CST-133"}, {"CST-065", "CST-110"}]
    by_answer = {}
    for entry in KB:
        answer = " ".join(entry[f"answer_{language}"].casefold().split())
        by_answer.setdefault(answer, set()).add(entry["id"])
    assert [ids for ids in by_answer.values() if len(ids) > 1 and ids not in frozen] == []


@pytest.mark.parametrize("entry_id", ["ORD-089", "ORD-169", "ORD-180", "ORD-196", "SVC-192"])
def test_decision_193_removes_certificates_and_gdpr(entry_id):
    entry = next(e for e in KB if e["id"] == entry_id)
    text = entry["answer_en"] + entry["answer_ar"]
    for term in ("certificate", "GDPR", "شهادة", "حماية البيانات"):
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

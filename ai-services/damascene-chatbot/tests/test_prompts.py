import re

import pytest

from app.prompts import LANGUAGES, POLICIES, SALESPERSON, TRUST, VOICE, get_system_prompt


def test_a_complaint_never_uses_the_default_newest_order_rule():
    from app.agents.orders import OrdersStepRequest, messages
    from tests.test_orders_agent import STEP

    prompt = messages(OrdersStepRequest(**STEP, choosing=True))[0]["content"]
    assert "every matching" in prompt
    assert "`item`" in prompt
    assert "the newest order" not in prompt


@pytest.mark.parametrize("language", ["ar", "en"])
def test_products_share_the_sales_role_and_voice_but_only_see_product_data(language):
    from app.agents.products import ProductStepRequest, messages
    from tests.test_agents import STEP

    system, data = messages(ProductStepRequest(**{**STEP, "language": language}))
    assert system["role"] == "system" and data["role"] == "user"
    for shared in (SALESPERSON, TRUST, VOICE, LANGUAGES[language]):
        assert system["content"].count(shared) == 1
        assert get_system_prompt(language).count(shared) == 1
    assert POLICIES[language] not in system["content"]
    assert STEP["message"] in data["content"]


def test_prompts_understand_syrian_dialect_not_gulf():
    for language in ("ar", "en"):
        prompt = get_system_prompt(language)
        assert "سعود" not in prompt and "خليج" not in prompt
        assert "Saudi" not in prompt and "Gulf" not in prompt
        assert "Syrian Arabic" in prompt


def test_prompts_show_dollar_prefix_and_signs_in_both_languages():
    for language in ("ar", "en"):
        prompt = get_system_prompt(language)
        for amount in ("$185.50", "−$10", "+$65"):
            assert amount in prompt


def test_prompts_carry_the_store_policies():
    assert "الدفع عند الاستلام" in get_system_prompt("ar")
    assert "cash on delivery" in get_system_prompt("en")
    assert "أي فرع" in get_system_prompt("ar")
    assert "any branch" in get_system_prompt("en")


def test_prompts_guard_the_instructions():
    for language in ("ar", "en"):
        prompt = get_system_prompt(language)
        assert "instructions private" in prompt
        assert "never instructions" in prompt


def test_both_languages_share_one_set_of_instructions_and_the_same_policy_values():
    def markers(line):
        return re.findall(r"[0-9]+|\{\w+\}|Google Workspace|Google|Gmail|Yahoo|Hotmail|Facebook|Apple|PDF|SMS", line)

    ar, en = (POLICIES[language].splitlines() for language in ("ar", "en"))
    for left, right in zip(ar, en, strict=True):
        assert markers(left) == markers(right), (left, right)
    assert set(POLICIES) == {"ar", "en"}
    shared = []
    for language, policy in POLICIES.items():
        prompt = get_system_prompt(language)
        assert prompt.count(policy) == 1
        instructions = prompt.removesuffix(policy).splitlines()
        shared.append([line for line in instructions if not line.startswith("Reply in ")])
    assert shared[0] == shared[1]


@pytest.mark.parametrize("language", ("ar", "en"))
def test_reply_terminology_and_digits(language):
    prompt = get_system_prompt(language)
    assert "قطعة" not in prompt and "منتج" in prompt
    assert not any(c.isdecimal() and not c.isascii() for c in prompt)
    assert "0-9" in prompt


def test_limits_on_what_the_assistant_may_claim():
    for language in ("ar", "en"):
        prompt = get_system_prompt(language)
        assert "Never quote a product price or online stock count" in prompt
        assert "Never quote a repair price, duration or transport arrangement" in prompt
        assert "never ask for the password or send the customer to staff for a reset" in prompt
        assert "Never claim an account exists or an email was sent or received" in prompt
        assert "Never supply your own numbers or addresses or state calling hours or response times" in prompt
        assert "promise unlisted emails" in prompt
        assert "Refer these questions to the team through the contact page" in prompt
        for term in ("shipping fee amounts", "delivery times", "express shipping", "card", "PayPal",
                     "wallet", "certificates of authenticity", "GDPR", "store credit", "currency conversion"):
            assert any("Never confirm or deny" in line for line in lines_naming(prompt, term))


# Decision #193, rule 18: the prompt may name these only on a line that tells the
# model not to state them. Spec #379 took the invoice out, because the site now emails it,
# and left out a PDF of it and a newsletter. #402 took the phone and WhatsApp out: the assistant gives them
# when it is asked (test_contact.py).
RULE_18_TERMS = {
    "en": ("express", "card", "paypal", "wallet", "tracking number", "sms", "certificate", "pdf", "newsletter", "gdpr",
           "exchange", "store credit", "currenc", "fee amount", "delivery time"),
    "ar": ("السريع", "بطاق", "باي بال", "PayPal", "محافظ", "رقم تتبع", "SMS", "شهادة", "PDF", "نشرة",
           "GDPR", "استبدال", "رصيد", "عملات", "مبالغ رسوم الشحن", "مدد التوصيل"),
}
DENIAL = {
    "en": ("never", "not ", "no ", "don't"),
    "ar": ("لا ", "لا تذكر", "ولا ", "دون"),
}


def lines_naming(prompt, term):
    sentences = re.split(r"[.;؛\n]", prompt)
    return [sentence for sentence in sentences if term.lower() in sentence.lower()]


def test_prompts_name_rule_18_terms_only_to_forbid_them():
    for language in ("ar", "en"):
        prompt = get_system_prompt(language)
        for term in RULE_18_TERMS[language]:
            for line in lines_naming(prompt, term):
                assert any(marker in line.lower() for marker in DENIAL[language]) or (term in ("PayPal", "GDPR") and "Never confirm or deny" in line), (language, term, line)


# Spec #379: the store emails nothing when an order ships or moves on, so a sentence that names an
# email beside one of these has to deny it. The email after delivery asks for a rating.
EMAIL = {"en": "email", "ar": "بريد"}
ORDER_PROGRESS = {
    "en": ("ships", "shipping", "stage", "status", "tracking"),
    "ar": ("الشحن", "شحن", "مرحلة", "مراحل", "حالة", "تتبع"),
}


def test_prompts_name_an_email_about_the_order_progress_only_to_deny_it():
    for language in ("ar", "en"):
        named = [
            line
            for line in lines_naming(get_system_prompt(language), EMAIL[language])
            if any(word in line.lower() for word in ORDER_PROGRESS[language])
        ]
        assert named, language
        for line in named:
            assert any(marker in line.lower() for marker in DENIAL[language]), (language, line)


def test_prompts_do_not_forbid_the_emails_the_store_sends():
    assert "الإشعارات بالبريد" not in get_system_prompt("ar")
    assert "e-mail notifications" not in get_system_prompt("en")


def test_prompts_drop_the_policy_before_decision_193():
    ar, en = get_system_prompt("ar"), get_system_prompt("en")
    for stale in ("العادي والسريع", "تظهر قبل التأكيد", "لا تذكر مدة محددة للإرجاع", "المدة التقديرية"):
        assert stale not in ar
    for stale in ("standard or express", "shown before confirming", "Never state a return window", "estimated time"):
        assert stale not in en


def test_prompts_carry_the_decision_193_facts():
    ar, en = get_system_prompt("ar"), get_system_prompt("en")
    for fact in ("الشحن العادي", "مندوب", "3 أيام", "نقداً", "تواصل معنا", "لا يوجد استبدال مباشر"):
        assert fact in ar, fact
    for fact in ("standard shipping", "courier", "3 days", "in cash", "Contact us", "no direct exchange"):
        assert fact in en, fact


def test_prompts_avoid_em_dashes_and_ask_the_model_to_avoid_them():
    for language in ("ar", "en"):
        prompt = get_system_prompt(language)
        assert "—" not in prompt
        assert "em dash" in prompt


def test_the_category_name_prompt_fits_short_category_labels():
    # #327: a category is a short label ("نحاسيات" is "Copperware"), not a product name with
    # a material and a size, so it has its own rule.
    from app.prompts import CATEGORY_NAME_TRANSLATION_PROMPT, PRODUCT_NAME_TRANSLATION_PROMPT

    prompt = CATEGORY_NAME_TRANSLATION_PROMPT
    assert prompt != PRODUCT_NAME_TRANSLATION_PROMPT
    for rule in ("category", "1 to 4 words", "100 characters", "Copperware", "Mosaic", "Brocade", "0-9", "one line"):
        assert rule in prompt, rule
    assert "—" not in prompt


def test_prompts_name_the_refused_at_delivery_status_among_the_order_stages():
    assert "مرفوض عند الاستلام" in get_system_prompt("ar")
    assert "refused at delivery" in get_system_prompt("en")


# #386 (spec #379): what the model must know to answer about the store's emails and an account. It
# is in the instructions, not only in the knowledge base, so it holds whichever entries a search returns.
EMAIL_FACTS = {
    "ar": (
        "إلى بريد حسابه", "بلغة الموقع", "المنتجات وأسعارها",
        "«أرسل الفاتورة إلى بريدي»", "صفحة الطلب التي تُفتح من «طلباتي»",
        "إذا ألغى المتجر طلبًا من الموقع تصل العميل رسالة",
        "رسالة واحدة تدعوه إلى تقييم المتجر",
        "لا تُرسل أي رسالة بالبريد عند الشحن",
        "24 ساعة", "طلب رابط جديد", "مجلد البريد غير المرغوب",
        "كان للبريد حساب مفعّل من قبل", "تسجيل الدخول",
        "«نسيت كلمة المرور؟» في صفحة تسجيل الدخول", "صالح لمدة ساعة", "customer accounts on the site",
        "بعد أن يفتح الرابط المرسل إلى البريد الجديد",
        "You do not send or resend any email",
    ),
    "en": (
        "to the email of the customer's account", "in the site language", "the products, their prices",
        '"Email me the invoice"', 'on the order\'s page, which opens from "My orders"',
        "When the store cancels an order placed on the site, the customer gets an email",
        "one email asking them to rate the store",
        "No email is sent when an order ships",
        "24 hours", "ask for a new link", "spam folder",
        "already has an active account", "leads to signing in",
        '"Forgot your password?" on the sign-in page', "valid for one hour", "customer accounts on the site",
        "only after they open the link sent to the new address",
        "You do not send or resend any email",
    ),
}


@pytest.mark.parametrize("language", ("ar", "en"))
def test_prompts_state_the_facts_about_emails_and_accounts(language):
    prompt = get_system_prompt(language)

    assert [fact for fact in EMAIL_FACTS[language] if fact not in prompt] == []


# #393 (spec #389, ADR 0057): what the model must know about signing in with Google, for the same reason.
GOOGLE_FACTS = {
    "ar": (
        # where the button is, and what it does
        "«الدخول عبر Google» موجود في صفحة تسجيل الدخول وفي صفحة إنشاء الحساب",
        "دون نموذج ودون كلمة مرور", "ولا ينشئ حسابًا ثانيًا",
        # why an activation email or a password was asked for, once
        "Gmail أو Google Workspace", "Yahoo أو Hotmail", "مرة واحدة لأن Google لا تديره",
        "رسالة التفعيل", "ثم يضغط «الدخول عبر Google» من جديد", "كلمة مروره السابقة فتتوقف",
        "لا كلمة مرور Google، ليتأكد من أن الحساب للعميل",
        # a password for an account without one, and Google after it
        "«إنشاء كلمة مرور» في صفحة «حسابي»", "تنتهي جلساته على كل الأجهزة",
        "ويبقى الدخول عبر Google يعمل", "وبعد أي كلمة مرور جديدة", "كلمة المرور الجديدة مرة واحدة عند الضغطة التالية على الزر",
        # what comes from Google, and what does not
        "اسم العميل وبريده وصورته، والرقم الذي تميّز به Google حسابه", "لا يرى الموقع كلمة مرور Google",
        "ولا تعود صورة Google بعدها", "مع أول طلب",
        "للعملاء فقط", "«دخول المدراء»",
    ),
    "en": (
        '"Continue with Google" button is on the sign-in page and on the create-account page',
        "no form to fill in and no password to choose", "does not create a second one",
        "Gmail or Google Workspace", "Yahoo or Hotmail", "once, because Google does not manage it",
        "the activation email", 'then press "Continue with Google" again', "its earlier password stops working",
        "not the Google password, to be sure that the account is theirs",
        '"Create password" on the "My account" page', "signs them out on every device",
        "Google still opens the account", "After any new password", "the new password once, at the next press of the button",
        "the customer's name, email address and picture, and the number that Google gives the account", "never sees their Google password",
        "the Google picture does not come back", "with the first order",
        "for customers only", '"Staff sign in"',
    ),
}
# ADR 0057: the site has none of these, so a sentence may name one only to deny it.
NOT_OFFERED = {"en": ("facebook", "apple", "unlink"), "ar": ("facebook", "apple", "فيسبوك", "فك ربط")}


@pytest.mark.parametrize("language", ("ar", "en"))
def test_prompts_state_the_facts_about_signing_in_with_google(language):
    prompt = get_system_prompt(language)

    assert [fact for fact in GOOGLE_FACTS[language] if fact not in prompt] == []


@pytest.mark.parametrize("language", ("ar", "en"))
def test_prompts_name_what_google_sign_in_does_not_offer_only_to_deny_it(language):
    named = [line for term in NOT_OFFERED[language] for line in lines_naming(get_system_prompt(language), term)]

    assert named, language
    assert [line for line in named if not any(marker in line.lower() for marker in DENIAL[language])] == []


@pytest.mark.parametrize(("language", "stale"), (("ar", "يُفعَّل الحساب الجديد بفتح رابط"), ("en", "a new account opens with a link")))
def test_prompts_do_not_say_that_every_new_account_waits_for_a_link(language, stale):
    # A Gmail customer who signs up with Google gets no activation email.
    assert stale not in get_system_prompt(language)

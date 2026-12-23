import re

import pytest

from app.prompts import get_system_prompt


def test_prompts_understand_syrian_dialect_not_gulf():
    for language in ("ar", "en"):
        prompt = get_system_prompt(language)
        assert "سعود" not in prompt and "خليج" not in prompt
        assert "Saudi" not in prompt and "Gulf" not in prompt
    assert "السورية" in get_system_prompt("ar")
    assert "Syrian" in get_system_prompt("en")


def test_prompts_show_dollar_prefix_and_signs_in_both_languages():
    for language in ("ar", "en"):
        prompt = get_system_prompt(language)
        for amount in ("$185.50", "−$10.00", "+$65"):
            assert amount in prompt


def test_prompts_carry_the_store_policies():
    assert "الدفع عند الاستلام" in get_system_prompt("ar")
    assert "cash on delivery" in get_system_prompt("en")
    assert "أي فرع" in get_system_prompt("ar")
    assert "any branch" in get_system_prompt("en")


def test_prompts_guard_the_instructions():
    assert "تعليمات" in get_system_prompt("ar")
    assert "instructions" in get_system_prompt("en")


# Decision #193, rule 18: the prompt may name these only on a line that tells the
# model not to state them. Spec #379 took the invoice out, because the site now emails it,
# and left out a PDF of it and a newsletter.
RULE_18_TERMS = {
    "en": ("express", "card", "paypal", "wallet", "tracking number", "sms", "certificate", "pdf", "newsletter", "gdpr",
           "exchange", "store credit", "currenc", "phone", "whatsapp", "fee amount", "delivery time"),
    "ar": ("السريع", "بطاق", "باي بال", "PayPal", "محافظ", "رقم تتبع", "SMS", "شهادة", "PDF", "نشرة",
           "GDPR", "استبدال", "رصيد", "عملات", "هاتف", "واتساب", "مبالغ رسوم الشحن", "مدد التوصيل"),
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
                assert any(marker in line.lower() for marker in DENIAL[language]), (language, term, line)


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
    for language, instruction in (("ar", "الشرطة الطويلة"), ("en", "em dash")):
        prompt = get_system_prompt(language)
        assert "—" not in prompt
        assert instruction in prompt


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
        "«إعادة إرسال الفاتورة»", "تفاصيل الطلب في «طلباتي»",
        "إذا ألغى المتجر طلبًا من الموقع تصل الزبون رسالة",
        "رسالة واحدة تدعوه إلى تقييم المتجر",
        "لا تُرسل أي رسالة بالبريد عند الشحن",
        "24 ساعة", "طلب رابط جديد", "مجلد البريد غير المرغوب",
        "كان للبريد حساب مفعّل من قبل", "تسجيل الدخول",
        "«نسيت كلمة المرور؟» في صفحة تسجيل الدخول", "صالح لمدة ساعة", "وحسابات الزبائن في الموقع",
        "بعد أن يفتح الرابط المرسل إلى البريد الجديد",
        "أنت لا ترسل أي رسالة",
    ),
    "en": (
        "to the email of the customer's account", "in the site language", "the products, their prices",
        '"Send invoice again"', 'order details in "My Orders"',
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

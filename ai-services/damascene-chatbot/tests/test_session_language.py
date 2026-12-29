import pytest

from app.language import resolve_session_language

ENGLISH_HISTORY = [
    {"role": "user", "content": "I am looking for a calm gift for my mother"},
    {"role": "assistant", "content": "A white mother-of-pearl box would suit a calm taste."},
]
ARABIC_HISTORY = [
    {"role": "user", "content": "أبحث عن هدية هادئة لوالدتي"},
    {"role": "assistant", "content": "يناسبها صندوق مطعّم بالصدف الأبيض."},
]


@pytest.mark.parametrize("reply", ["1", "OK", "ok!", "شكراً", "تمام", "👍", "Thanks"])
def test_short_replies_keep_an_english_conversation_in_english(reply):
    assert resolve_session_language(reply, ENGLISH_HISTORY) == "en"


@pytest.mark.parametrize("reply", ["1", "OK", "شكراً", "yes"])
def test_short_replies_keep_an_arabic_conversation_in_arabic(reply):
    assert resolve_session_language(reply, ARABIC_HISTORY) == "ar"


def test_first_message_sets_the_language():
    assert resolve_session_language("Hello", []) == "en"
    assert resolve_session_language("مرحبا", []) == "ar"
    assert resolve_session_language("1", []) == "ar"


def test_a_full_sentence_switches_the_language():
    assert resolve_session_language("What payment methods do you accept?", ARABIC_HISTORY) == "en"
    assert resolve_session_language("ما هي طرق الدفع المتاحة لديكم؟", ENGLISH_HISTORY) == "ar"


def test_mixed_arabic_with_an_english_word_stays_arabic():
    assert resolve_session_language("بدي box هادي للصالون", ENGLISH_HISTORY) == "ar"


def test_language_comes_from_the_customer_not_the_assistant():
    history = [
        {"role": "user", "content": "Do you have brass lanterns in stock?"},
        {"role": "assistant", "content": "نعم، لدينا فوانيس نحاسية مطرّقة يدوياً."},
    ]
    assert resolve_session_language("OK", history) == "en"


@pytest.mark.parametrize(("request_text", "history", "language"), [
    ("English please", ARABIC_HISTORY, "en"),
    ("أجب بالعربية", ENGLISH_HISTORY, "ar"),
    ("Show me boxes in Arabic", ENGLISH_HISTORY, "ar"),
    ("شو عندكم هدايا؟ جاوبني بالإنجليزي", ARABIC_HISTORY, "en"),
    ("Please switch to Arabic.", ENGLISH_HISTORY, "ar"),
    ("بالإنكليزية لو سمحت", ARABIC_HISTORY, "en"),
    ("ممكن تجاوبني بالإنجليزي؟", ARABIC_HISTORY, "en"),
    ("Please reply in Arabic and show me boxes", ENGLISH_HISTORY, "ar"),
    ("أجبني بالعربية", ENGLISH_HISTORY, "ar"),
    ("أرني الصناديق باللغة الإنجليزية", ARABIC_HISTORY, "en"),
    ("Can you answer me in Arabic?", ENGLISH_HISTORY, "ar"),
])
def test_a_language_request_overrides_script_and_survives_short_replies(request_text, history, language):
    assert resolve_session_language(request_text, history) == language
    turns = [*history, {"role": "user", "content": request_text}, {"role": "user", "content": "2"}]
    assert resolve_session_language("OK", turns) == language


def test_the_latest_language_request_or_full_message_decides():
    history = [*ARABIC_HISTORY, {"role": "user", "content": "English please"}]
    assert resolve_session_language("شكراً", history) == "en"
    assert resolve_session_language("بالعربي", history) == "ar"
    assert resolve_session_language("ما هي طرق الدفع؟", history) == "ar"
    assert resolve_session_language("أريد الرد باللغة الإنجليزية", history) == "en"


@pytest.mark.parametrize(("greeting", "reply", "language"), [("مرحبا", "OK", "ar"), ("hi", "بدي علبة", "ar"), ("Hello", "OK", "en")])
def test_among_short_turns_arabic_letters_decide(greeting, reply, language):
    history = [{"role": "user", "content": greeting}, {"role": "assistant", "content": "English please"}]
    assert resolve_session_language(reply, history) == language


def test_a_language_named_for_the_product_does_not_choose_the_reply_language():
    assert resolve_session_language("Can you engrave my name in Arabic?", ENGLISH_HISTORY) == "en"
    assert resolve_session_language("بدي اسمي بالإنجليزي على الصندوق", ARABIC_HISTORY) == "ar"
    assert resolve_session_language("Do you sell Arabic calligraphy?", ENGLISH_HISTORY) == "en"


def test_a_language_mentioned_in_passing_is_not_a_request():
    assert resolve_session_language("Do not answer in Arabic", ENGLISH_HISTORY) == "en"
    assert resolve_session_language("I speak Arabic", ENGLISH_HISTORY) == "en"
    assert resolve_session_language("Show me a box with my name in Arabic", ENGLISH_HISTORY) == "en"

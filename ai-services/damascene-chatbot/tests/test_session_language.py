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

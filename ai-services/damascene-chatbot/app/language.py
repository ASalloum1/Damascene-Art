"""Session language for the chatbot.

The reply language belongs to the conversation, not to the latest message:
a short reply such as "1", "OK" or «شكراً» must not flip an English
conversation to Arabic or the reverse. A message decides the language only
when it carries enough words; otherwise the customer's latest decisive
message in the history does.
"""

import re

ARABIC_LETTER = re.compile(r"[؀-ۿݐ-ݿﭐ-﷿ﹰ-﻿]")
LATIN_LETTER = re.compile(r"[A-Za-z]")
WORD = re.compile(r"[\w؀-ۿ]+", re.UNICODE)

# A message needs at least this many words with letters to set the language.
DECISIVE_WORDS = 3
DEFAULT_LANGUAGE = "ar"


def script_of(text: str) -> str | None:
    """'ar' or 'en' by the dominant letters, or None when there are none."""
    arabic = len(ARABIC_LETTER.findall(text))
    latin = len(LATIN_LETTER.findall(text))
    if arabic == 0 and latin == 0:
        return None
    # Arabic with a few English words ("بدي box هادي") is still Arabic.
    return "ar" if arabic >= latin * 0.3 else "en"


def is_decisive(text: str) -> bool:
    """True when the message is long enough to choose the language."""
    words = [w for w in WORD.findall(text) if ARABIC_LETTER.search(w) or LATIN_LETTER.search(w)]
    return len(words) >= DECISIVE_WORDS


def resolve_session_language(message: str, history: list[dict] | None = None) -> str:
    """Language ('ar' or 'en') the assistant should answer this turn in."""
    if is_decisive(message):
        return script_of(message) or DEFAULT_LANGUAGE

    for turn in reversed(history or []):
        if turn.get("role") != "user":
            continue
        content = str(turn.get("content") or "")
        if is_decisive(content):
            return script_of(content) or DEFAULT_LANGUAGE

    # No decisive customer message yet: follow the latest letters there are.
    candidates = [message] + [
        str(turn.get("content") or "") for turn in reversed(history or []) if turn.get("role") == "user"
    ]
    for text in candidates:
        language = script_of(text)
        if language:
            return language
    return DEFAULT_LANGUAGE

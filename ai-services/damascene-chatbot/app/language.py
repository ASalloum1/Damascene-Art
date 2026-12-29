"""A customer can choose a reply language even in a short message or in the other language."""

import re
import unicodedata

ARABIC_LETTER = re.compile(r"[؀-ۿݐ-ݿﭐ-﷿ﹰ-﻿]")
LATIN_LETTER = re.compile(r"[A-Za-z]")
WORD = re.compile(r"[\w؀-ۿ]+", re.UNICODE)

# Without an explicit request, only a full message can switch languages.
DECISIVE_WORDS = 3
DEFAULT_LANGUAGE = "ar"

FOLD = str.maketrans("أإآة", "اااه")
LANGUAGE = r"(?:(?:in|to) |ب(?:اللغه )?)?(?:ال)?(?:(?P<ar>arabic|عربيه?)|(?P<en>english|ان[جك]ليزيه?))"
POLITE = r"(?:please|من فضلك|لو سمحت|ممكن)"
REPLY = r"(?:answer(?: me)?|reply|respond|speak|switch|continue|اجب(?:ني)?|الرد|ت?رد|ت?جاوب(?:ني)?|احكي|كمل)"
DIRECT_REQUEST = re.compile(
    rf"(?:(?:can|could|would) you |اريد |بدي )?(?:{POLITE} )?(?:{REPLY} )?"
    rf"{LANGUAGE}(?: {POLITE})?(?=$| and )"
)
INFORMATION_REQUEST = re.compile(
    rf"\b(?:show me|tell me|explain|ارني|اشرح|ورجيني) .+? (?=in |بال){LANGUAGE}(?: {POLITE})?$"
)
LETTERING = re.compile(r"\b(?:names?|inscription|lettering|engrav\w*|اسم\w*|كتابه|نقش)\b")


def requested_language(text: str) -> str | None:
    folded = unicodedata.normalize("NFKC", text).casefold().translate(FOLD)
    folded = re.sub(r"[ـً-ْ]", "", folded)
    for clause in reversed(re.split(r"[.!?؟,،;؛\n]", folded)):
        clause = " ".join(clause.split())
        if match := DIRECT_REQUEST.match(clause):
            return match.lastgroup
        # A trailing language can describe the lettering on a product.
        if not LETTERING.search(clause) and (match := INFORMATION_REQUEST.search(clause)):
            return match.lastgroup
    return None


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
    turns = [str(turn.get("content") or "") for turn in history or [] if turn.get("role") == "user"]
    turns.append(message)
    for text in reversed(turns):
        if language := requested_language(text):
            return language
        if is_decisive(text):
            return script_of(text) or DEFAULT_LANGUAGE
    # Only short turns so far. Who writes Arabic also types "hi" and "OK", so Arabic letters decide.
    scripts = {script_of(text) for text in turns}
    return "en" if "en" in scripts and "ar" not in scripts else DEFAULT_LANGUAGE

"""Basic Arabic normalisation (#94 §4), applied to every text before any model in #134 reads it."""

import re

_ALEF = re.compile("[أإآٱ]")
_TATWEEL = "ـ"


def normalize(text: str) -> str:
    """Unify alef forms to ا, teh marbuta ة to ه and alef maqsura ى to ي; remove tatweel. Other text is unchanged."""
    return _ALEF.sub("ا", text).replace("ة", "ه").replace("ى", "ي").replace(_TATWEEL, "")


def preprocess(text: str) -> str:
    """The one preprocessing every #134 model shares (TF-IDF, BiGRU, Transformer): normalise, then lowercase."""
    return normalize(text).lower()

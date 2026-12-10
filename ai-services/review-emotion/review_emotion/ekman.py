"""The collapse from a corpus's own labels to Ekman's six (owner decision, #120 comment of 2026-12-10).

Stored data keeps every original label; this module is the only place that maps them. The same
`collapse` serves SemEval-2018 E-c train, dev and test, and GoEmotions.
"""

from collections.abc import Mapping

from review_emotion import EMOTIONS

# SemEval-2018 E-c label -> Ekman emotion, or None when the label is dropped.
SEMEVAL_TO_EKMAN: dict[str, str | None] = {
    "anger": "anger",
    "anticipation": None,
    "disgust": "disgust",
    "fear": "fear",
    "joy": "joy",
    "love": "joy",
    "optimism": "joy",
    "pessimism": "sadness",
    "sadness": "sadness",
    "surprise": "surprise",
    "trust": None,
}


def collapse(labels: Mapping[str, int], rule: Mapping[str, str | None]) -> dict[str, int] | None:
    """Map one row's original 0/1 labels to Ekman's six.

    Returns None for a row that had a label and lost all of them to the rule ("newly empty"):
    such rows are removed. A row with no label in the original stays, as neutral (all zeros).
    A label the rule does not know raises KeyError.
    """
    out = dict.fromkeys(EMOTIONS, 0)
    had_label = False
    for name, value in labels.items():
        target = rule[name]
        if value:
            had_label = True
            if target is not None:
                out[target] = 1
    if had_label and not any(out.values()):
        return None
    return out


def goemotions_rule(mapping: Mapping[str, list[str]]) -> dict[str, str]:
    """Invert GoEmotions' official `ekman_mapping.json` (Ekman group -> source labels)."""
    rule: dict[str, str] = {}
    for group, members in mapping.items():
        if group not in EMOTIONS:
            raise ValueError(f"goemotions_rule: {group!r} is not an Ekman emotion")
        for member in members:
            if member in rule:
                raise ValueError(f"goemotions_rule: {member!r} is mapped twice")
            rule[member] = group
    return rule

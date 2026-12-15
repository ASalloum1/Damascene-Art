"""Evaluation benchmark tooling for spec #134 (#120 part B).

Quota sheet, generation prompt, draft checks, pilot blinding, agreement, the owner's edge-case
check and the gold freeze.
Benchmark files live outside the repository in ``REVIEW_EMOTION_DATA_DIR``; the order of
operations is in ``docs/academic/review-emotion/labelling-protocol.md``.
"""

SPLITS: tuple[str, ...] = ("pilot", "dev", "test")
LANGUAGES: tuple[str, ...] = ("msa", "syr", "en")
SOURCES: tuple[str, ...] = ("product_review", "store_rating")
GENERATORS: tuple[str, ...] = ("claude-opus-5-5", "gemini-4-neon")
EDGE_CASES: tuple[str, ...] = ("sarcasm", "syrian_negation", "code_mixing", "star_text_conflict")
ANNOTATORS: tuple[str, ...] = ("A", "B")

# Fields a labeller or editor may see. Everything else in a slot stays with the scripts.
PUBLIC_ITEM_FIELDS: tuple[str, ...] = ("id", "split", "language", "source", "text")

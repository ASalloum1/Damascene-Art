"""Quota sheet: the slots each generator writes a review for.

    python -m review_emotion.benchmark.quota --split pilot|dev|test [--seed N]
        [--syrian-generator MODEL] [--dry-run] [--replace]

The sheet is constructed, not sampled: fixed counts per language (neutral, multi-label,
single-label, edge cases), with the seed used only to choose stars, product hints and edge-case
carriers and to shuffle before ids are numbered, so an id reveals nothing about its slot.
Writes ``slots.jsonl`` and one ``slots.<generator>.jsonl`` per generator to
``$REVIEW_EMOTION_DATA_DIR/benchmark/<split>/`` and prints aggregate tables only.
"""

from __future__ import annotations

import argparse
import random
from collections import Counter
from dataclasses import dataclass, field

from review_emotion import EMOTIONS
from review_emotion.benchmark import GENERATORS, LANGUAGES, SOURCES
from review_emotion.benchmark.files import (
    BenchmarkError,
    jsonl_text,
    require_dev_frozen,
    run,
    split_dir,
)

DEFAULT_SEED = 134

# Real catalogue names from backend/database/seeders/CatalogSeeder.php, as "<product> (<category>)".
# For a store rating the hint is what the rated order contained; the text rates the service.
PRODUCT_CONTEXTS: tuple[str, ...] = (
    "Mosaic Mirror (Handmade Decor)",
    "Wooden Box (Handmade Decor)",
    "Copper Tray (Traditional Gifts)",
    "Damascus Lantern (Traditional Gifts)",
    "Ceramic Vase (Home Accessories)",
    "Wall Hanging (Home Accessories)",
    "Ramadan Candle Set (Seasonal Collection)",
    "Gift Basket (Seasonal Collection)",
)

# Label combinations for multi-label slots, cycled per language. Each is a mix a real review
# plausibly carries (e.g. joy+surprise: pleasantly surprised; joy+anger: loved the piece, not the courier).
COMBOS: tuple[frozenset[str], ...] = tuple(
    frozenset(c)
    for c in (
        ("joy", "surprise"),
        ("sadness", "anger"),
        ("anger", "disgust"),
        ("sadness", "fear"),
        ("joy", "fear"),
        ("surprise", "disgust"),
        ("joy", "sadness"),
        ("fear", "anger"),
        ("surprise", "sadness"),
        ("joy", "anger"),
        ("sadness", "anger", "disgust"),
        ("fear", "surprise"),
    )
)

NEGATIVE = frozenset({"sadness", "anger", "fear", "disgust"})


@dataclass(frozen=True)
class LanguagePlan:
    slots: int
    neutral: int
    multi: int
    edges: dict[str, int] = field(default_factory=dict)


COMMON_TEST_EDGES = {"sarcasm": 8, "code_mixing": 8, "star_text_conflict": 8}
COMMON_DEV_EDGES = {"sarcasm": 1, "code_mixing": 1, "star_text_conflict": 1}

PLANS: dict[str, dict[str, LanguagePlan]] = {
    # 300 items (#94 §5): 17% neutral, 27% multi-label, at least 45 positives per emotion.
    "test": {
        "msa": LanguagePlan(100, 17, 27, COMMON_TEST_EDGES),
        "syr": LanguagePlan(100, 17, 27, {**COMMON_TEST_EDGES, "syrian_negation": 12}),
        "en": LanguagePlan(100, 17, 27, COMMON_TEST_EDGES),
    },
    # About 50 items for Jev tuning and threshold calibration, with the same shares.
    "dev": {
        "msa": LanguagePlan(16, 3, 4, COMMON_DEV_EDGES),
        "syr": LanguagePlan(16, 3, 4, {**COMMON_DEV_EDGES, "syrian_negation": 2}),
        "en": LanguagePlan(16, 3, 4, COMMON_DEV_EDGES),
    },
    # Pilot: one plan of 10 Syrian slots, given identically to each generator.
    "pilot": {
        "syr": LanguagePlan(10, 2, 3, {"syrian_negation": 2, "sarcasm": 1, "code_mixing": 1, "star_text_conflict": 1}),
    },
}


def allowed_stars(labels: frozenset[str], conflict: bool) -> tuple[int, ...]:
    """Stars that fit the intended emotions, or that contradict them under star_text_conflict."""
    positive = "joy" in labels and not labels & NEGATIVE
    negative = bool(labels) and "joy" not in labels and labels <= NEGATIVE | {"surprise"} and labels != {"surprise"}
    if conflict:
        if positive:
            return (1, 2)
        if negative:
            return (4, 5)
        raise ValueError("star_text_conflict needs a clearly positive or negative slot")
    if not labels:
        return (3, 4)
    if positive:
        return (4, 5)
    if labels == {"surprise"}:
        return (3, 4)
    if labels == {"fear"}:
        return (2, 3)
    if negative:
        return (1, 2)
    return (2, 3, 4)  # joy mixed with a negative emotion


def _eligible(edge: str, labels: frozenset[str]) -> bool:
    if edge == "star_text_conflict":
        positive = "joy" in labels and not labels & NEGATIVE
        negative = bool(labels) and "joy" not in labels and labels <= NEGATIVE | {"surprise"} and labels != {"surprise"}
        return positive or negative
    if edge == "sarcasm":
        return "joy" not in labels and bool(labels & {"sadness", "anger", "disgust"})
    return True  # syrian_negation and code_mixing fit any slot, neutral included


# Most constrained first, so every edge case finds carriers.
EDGE_ORDER = ("star_text_conflict", "sarcasm", "syrian_negation", "code_mixing")


def _profiles(plan: LanguagePlan, offset: int, rng: random.Random) -> list[dict]:
    singles = plan.slots - plan.neutral - plan.multi
    labels = (
        [frozenset()] * plan.neutral
        + [frozenset({EMOTIONS[(offset * 2 + i) % len(EMOTIONS)]}) for i in range(singles)]
        + [COMBOS[(offset * 4 + i) % len(COMBOS)] for i in range(plan.multi)]
    )
    profiles = [{"labels": lab, "edge": None} for lab in labels]
    for edge in EDGE_ORDER:
        wanted = plan.edges.get(edge, 0)
        if not wanted:
            continue
        carriers = [p for p in profiles if p["edge"] is None and _eligible(edge, p["labels"])]
        rng.shuffle(carriers)
        if len(carriers) < wanted:
            raise ValueError(f"not enough carriers for {edge}")
        for p in carriers[:wanted]:
            p["edge"] = edge
    for p in profiles:
        p["stars"] = rng.choice(allowed_stars(p["labels"], p["edge"] == "star_text_conflict"))
        p["product_context"] = rng.choice(PRODUCT_CONTEXTS)
    return profiles


def _stratum_key(profile: dict) -> tuple:
    return (profile["edge"] or "", len(profile["labels"]), tuple(sorted(profile["labels"])))


def _assign_cells(profiles: list[dict], rng: random.Random) -> None:
    """Spread similar slots over the four source x generator cells in turn."""
    cells = [(s, g) for s in SOURCES for g in GENERATORS]
    cells = [cells[0], cells[3], cells[1], cells[2]]  # alternate both the source and the generator
    start = rng.randrange(len(cells))
    ordered = sorted(profiles, key=lambda p: (_stratum_key(p), rng.random()))
    for i, p in enumerate(ordered):
        p["source"], p["generator"] = cells[(start + i) % len(cells)]


def _mirror(profiles: list[dict], rng: random.Random) -> list[dict]:
    """Give every generator the same profiles (pilot): sources alternate, then copy per generator."""
    ordered = sorted(profiles, key=lambda p: (_stratum_key(p), rng.random()))
    start = rng.randrange(len(SOURCES))
    out = []
    for i, p in enumerate(ordered):
        for generator in GENERATORS:
            out.append({**p, "source": SOURCES[(start + i) % len(SOURCES)], "generator": generator})
    return out


def build_slots(split: str, seed: int = DEFAULT_SEED, syrian_generator: str | None = None) -> list[dict]:
    if split not in PLANS:
        raise ValueError(f"unknown split {split!r}")
    if syrian_generator is not None and syrian_generator not in GENERATORS:
        raise ValueError(f"unknown generator {syrian_generator!r}")
    rng = random.Random(f"{split}:{seed}")
    slots = []
    for language, plan in PLANS[split].items():
        offset = LANGUAGES.index(language)
        profiles = _profiles(plan, offset, rng)
        if split == "pilot":
            profiles = _mirror(profiles, rng)
        else:
            _assign_cells(profiles, rng)
        rng.shuffle(profiles)
        for number, p in enumerate(profiles, start=1):
            generator = syrian_generator if (language == "syr" and syrian_generator) else p["generator"]
            slots.append(
                {
                    "id": f"{split}-{language}-{number:03d}",
                    "split": split,
                    "language": language,
                    "source": p["source"],
                    "stars": p["stars"],
                    "intended": {e: int(e in p["labels"]) for e in EMOTIONS},
                    "edge_cases": [p["edge"]] if p["edge"] else [],
                    "generator": generator,
                    "product_context": p["product_context"],
                }
            )
    return sorted(slots, key=lambda s: s["id"])


# ---------- aggregate tables ----------


def _table(title: str, header: list[str], rows: list[list]) -> str:
    widths = [max(len(str(x)) for x in col) for col in zip(header, *rows)]
    line = lambda cells: "  ".join(str(c).rjust(w) if i else str(c).ljust(w) for i, (c, w) in enumerate(zip(cells, widths)))
    return "\n".join([title, line(header), *(line(r) for r in rows), ""])


def tables(slots: list[dict]) -> str:
    languages = [lang for lang in LANGUAGES if any(s["language"] == lang for s in slots)]
    groups = {lang: [s for s in slots if s["language"] == lang] for lang in languages}
    groups["total"] = slots
    cells = Counter((s["language"], s["source"], s["generator"]) for s in slots)
    out = [f"{slots[0]['split']} quota sheet: {len(slots)} slots\n"]
    out.append(
        _table(
            "Slots per language, source and generator",
            ["language", *[f"{src}/{gen}" for src in SOURCES for gen in GENERATORS]],
            [[lang, *[cells[(lang, src, gen)] for src in SOURCES for gen in GENERATORS]] for lang in languages],
        )
    )
    out.append(
        _table(
            "Positive slots per emotion",
            ["language", *EMOTIONS],
            [[name, *[sum(s["intended"][e] for s in group) for e in EMOTIONS]] for name, group in groups.items()],
        )
    )

    def shares(group):
        n = len(group)
        neutral = sum(not any(s["intended"].values()) for s in group)
        multi = sum(sum(s["intended"].values()) >= 2 for s in group)
        return [n, f"{neutral} ({neutral / n:.0%})", f"{multi} ({multi / n:.0%})", n - neutral - multi]

    out.append(_table("Label shape", ["language", "slots", "neutral", "multi-label", "single"], [[k, *shares(g)] for k, g in groups.items()]))
    edges = ("sarcasm", "syrian_negation", "code_mixing", "star_text_conflict")
    out.append(
        _table(
            "Edge cases",
            ["language", *edges],
            [[k, *[sum(e in s["edge_cases"] for s in g) for e in edges]] for k, g in groups.items()],
        )
    )
    out.append(_table("Stars", ["language", *map(str, range(1, 6))], [[k, *[sum(s["stars"] == n for s in g) for n in range(1, 6)]] for k, g in groups.items()]))
    return "\n".join(out)


def main(argv: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(prog="python -m review_emotion.benchmark.quota", description=__doc__.split("\n")[0])
    parser.add_argument("--split", required=True, choices=tuple(PLANS))
    parser.add_argument("--seed", type=int, default=DEFAULT_SEED)
    parser.add_argument("--syrian-generator", choices=GENERATORS, help="give the whole Syrian stratum to one generator (pilot outcome)")
    parser.add_argument("--dry-run", action="store_true", help="print the tables without writing files")
    parser.add_argument(
        "--replace",
        action="store_true",
        help="rewrite an existing sheet (e.g. after the pilot picks one Syrian writer); refused once drafts or items exist",
    )
    args = parser.parse_args(argv)

    def body():
        slots = build_slots(args.split, args.seed, args.syrian_generator)
        print(tables(slots))
        if args.dry_run:
            return
        if args.split == "test":
            require_dev_frozen()
        folder = split_dir(args.split)
        files = {"slots.jsonl": jsonl_text(slots)}
        for generator in GENERATORS:
            files[f"slots.{generator}.jsonl"] = jsonl_text(s for s in slots if s["generator"] == generator)
        dependants = sorted(p.name for pattern in ("drafts.*.jsonl", "items.jsonl", "edited.jsonl") for p in folder.glob(pattern))
        for name, text in files.items():
            path = folder / name
            if path.exists() and path.read_text(encoding="utf-8") != text:
                if not args.replace:
                    raise BenchmarkError(f"{name} already exists with a different sheet; pass --replace to rewrite it")
                if dependants:
                    raise BenchmarkError(f"cannot replace the sheet: {', '.join(dependants)} already depend on it")
        folder.mkdir(parents=True, exist_ok=True)
        for name, text in files.items():
            (folder / name).write_text(text, encoding="utf-8")
        print(f"wrote slots.jsonl and per-generator views to {folder}")

    run(body)


if __name__ == "__main__":
    main()

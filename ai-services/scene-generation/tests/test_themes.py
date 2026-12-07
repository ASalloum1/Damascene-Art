"""The 7 marketing themes must work on ordinary product photos, not only chroma-key shots."""
import pytest

from app.themes import THEMES, get_theme, list_themes


def test_seven_themes_are_listed_with_both_names():
    themes = list_themes()
    assert len(themes) == 7
    assert all(theme["name_ar"] and theme["name_en"] for theme in themes)


@pytest.mark.parametrize("theme_id", sorted(THEMES))
def test_every_theme_isolates_the_product_from_any_source_background(theme_id):
    prompt = get_theme(theme_id)["prompt"].lower()

    assert "remove the chroma-key background completely" not in prompt
    # Ordinary owner photos: plain studio backdrops (solid black or white), chroma-key, or busy rooms.
    for background in ("solid black", "white", "chroma-key", "cluttered"):
        assert background in prompt, f"{theme_id} does not cover a {background} source background"
    assert "preserve the product's geometry" in prompt


@pytest.mark.parametrize("theme_id", sorted(THEMES))
def test_dark_source_backgrounds_do_not_leak_into_the_scene(theme_id):
    prompt = get_theme(theme_id)["prompt"].lower()
    assert "dark" in prompt and ("halo" in prompt or "edge" in prompt)

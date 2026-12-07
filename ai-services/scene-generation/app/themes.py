# Marketing scene themes. Each prompt = the shared source instructions + the theme's scene
# + the shared fidelity instructions. Source photos are ordinary product shots: a plain
# studio backdrop (often solid black, sometimes white or grey), a chroma-key screen, or a
# cluttered room or shop shelf. No theme assumes a chroma-key source.

SOURCE_ISOLATION = (
    "The input is a photograph of one handcrafted product on its original background, which may be "
    "a plain studio backdrop (solid black, white or grey), a chroma-key green or blue screen, or a "
    "cluttered everyday setting such as a table, shelf or shop. Isolate the product and discard that "
    "original background entirely, including any dark backdrop, its shadows, color spill and "
    "reflections; leave no halo or outline of the old background along the product's edges, and "
    "do not carry a dark backdrop into the new scene unless the scene itself calls for it."
)

PRODUCT_FIDELITY = (
    "Preserve the product's geometry, proportions, inlay pattern, mother-of-pearl sheen and surface "
    "details exactly; do not add, remove or redraw any part of it. Light the product to match the "
    "new scene and give it a natural contact shadow. Add no text, logos or watermarks."
)

_SCENES = {
    "old_damascus_wall": {
        "name_en": "Old Damascus Wall",
        "name_ar": "جدار دمشقي عتيق",
        "scene": (
            "Place the product on a dark walnut wooden surface in front of an aged limestone wall in "
            "old Damascus, with weathered texture and warm patina. Soft side light from the upper left, "
            "gentle natural shadow on the right. Composition: product centered, wall fills the upper "
            "two-thirds, surface fills the lower third. Color palette: warm beige, terracotta, walnut "
            "brown. Photorealistic editorial product photography."
        ),
    },
    "linen_and_daylight": {
        "name_en": "Linen and Daylight",
        "name_ar": "كتّان ونور النهار",
        "scene": (
            "Place the product on softly crumpled cream linen fabric, lit by gentle north-facing window "
            "daylight from the right. Minimalist composition with negative space. Color palette: cream, "
            "off-white, soft warm gray. Editorial minimalism, magazine-quality product photography."
        ),
    },
    "polished_marble": {
        "name_en": "Polished Marble",
        "name_ar": "رخام مصقول",
        "scene": (
            "Place the product on a polished white Carrara marble surface with subtle gray veining. Soft "
            "natural shadow beneath the product, diffuse overhead lighting. Background: out-of-focus "
            "white wall. Color palette: white, soft gray, subtle warmth from the product. Luxury "
            "still-life photography."
        ),
    },
    "ottoman_brass_tray": {
        "name_en": "Ottoman Brass Tray",
        "name_ar": "صينية نحاسية عثمانية",
        "scene": (
            "Place the product on a hammered brass Ottoman tray, with a brass coffee pot softly out of "
            "focus in the background. Warm tungsten side lighting. Color palette: brass gold, deep "
            "amber, warm brown. Cultural heritage product photography."
        ),
    },
    "walnut_library_shelf": {
        "name_en": "Walnut Library Shelf",
        "name_ar": "رفّ المكتبة الجوزي",
        "scene": (
            "Place the product on a walnut wooden shelf alongside softly out-of-focus leather-bound "
            "books, lit by a warm desk lamp from the left. Color palette: walnut brown, oxblood leather, "
            "warm amber lamp light. Collector aesthetic, intimate library mood."
        ),
    },
    "andalusian_tile_floor": {
        "name_en": "Andalusian Tile Floor",
        "name_ar": "بلاط أندلسي",
        "scene": (
            "Place the product on a geometric blue-and-white Andalusian zellige tile floor, with dappled "
            "courtyard sunlight from the upper right casting soft natural shadow. Color palette: cobalt "
            "blue, white, terracotta accent, warm sunlight. Mediterranean heritage photography."
        ),
    },
    "gallery_spotlight": {
        "name_en": "Gallery Spotlight",
        "name_ar": "إضاءة المعرض",
        "scene": (
            "Place the product on a deep charcoal pedestal against a charcoal-black gallery backdrop, "
            "lit by a single overhead spotlight casting a tight pool of light on the product with deep "
            "falloff into shadow. Build this backdrop as a new gallery space with a visible pedestal "
            "edge and a soft gradient, rather than keeping the source photo's flat backdrop. Color "
            "palette: deep charcoal, black, single warm highlight. Auction-catalog photography for a "
            "high-value piece."
        ),
    },
}

THEMES = {
    theme_id: {
        "name_en": theme["name_en"],
        "name_ar": theme["name_ar"],
        "prompt": f"{SOURCE_ISOLATION} {theme['scene']} {PRODUCT_FIDELITY}",
    }
    for theme_id, theme in _SCENES.items()
}


def get_theme(theme_id: str):
    return THEMES.get(theme_id)


def list_themes():
    return [
        {"id": k, "name_en": v["name_en"], "name_ar": v["name_ar"]}
        for k, v in THEMES.items()
    ]

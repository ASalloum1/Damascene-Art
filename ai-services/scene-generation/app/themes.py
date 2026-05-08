THEMES = {
    "old_damascus_wall": {
        "name_en": "Old Damascus Wall",
        "name_ar": "جدار دمشقي عتيق",
        "prompt": (
            "Place the product on a dark walnut wooden surface in front of an aged "
            "limestone wall in old Damascus, with weathered texture and warm patina. "
            "Soft side light from the upper left, gentle natural shadow on the right. "
            "Composition: product centered, wall fills the upper two-thirds, surface fills "
            "the lower third. Color palette: warm beige, terracotta, walnut brown. "
            "Remove the chroma-key background completely. Preserve the product's geometry, "
            "inlay pattern, and surface details exactly. Photorealistic editorial product photography."
        ),
    },
    "linen_and_daylight": {
        "name_en": "Linen and Daylight",
        "name_ar": "كتّان ونور النهار",
        "prompt": (
            "Place the product on softly crumpled cream linen fabric, lit by gentle north-facing "
            "window daylight from the right. Minimalist composition with negative space. "
            "Color palette: cream, off-white, soft warm gray. Remove the chroma-key background "
            "completely. Preserve the product's geometry, inlay pattern, and surface details exactly. "
            "Editorial minimalism, magazine-quality product photography."
        ),
    },
    "polished_marble": {
        "name_en": "Polished Marble",
        "name_ar": "رخام مصقول",
        "prompt": (
            "Place the product on a polished white Carrara marble surface with subtle gray veining. "
            "Soft natural shadow beneath the product, diffuse overhead lighting. Background: "
            "out-of-focus white wall. Color palette: white, soft gray, subtle warmth from the product. "
            "Remove the chroma-key background completely. Preserve the product's geometry, inlay "
            "pattern, and surface details exactly. Luxury still-life photography."
        ),
    },
    "ottoman_brass_tray": {
        "name_en": "Ottoman Brass Tray",
        "name_ar": "صينية نحاسية عثمانية",
        "prompt": (
            "Place the product on a hammered brass Ottoman tray, with a brass coffee pot "
            "softly out of focus in the background. Warm tungsten side lighting. Color palette: "
            "brass gold, deep amber, warm brown. Remove the chroma-key background completely. "
            "Preserve the product's geometry, inlay pattern, and surface details exactly. "
            "Cultural heritage product photography."
        ),
    },
    "walnut_library_shelf": {
        "name_en": "Walnut Library Shelf",
        "name_ar": "رفّ المكتبة الجوزي",
        "prompt": (
            "Place the product on a walnut wooden shelf alongside softly out-of-focus leather-bound "
            "books, lit by a warm desk lamp from the left. Color palette: walnut brown, oxblood "
            "leather, warm amber lamp light. Remove the chroma-key background completely. "
            "Preserve the product's geometry, inlay pattern, and surface details exactly. "
            "Collector aesthetic, intimate library mood."
        ),
    },
    "andalusian_tile_floor": {
        "name_en": "Andalusian Tile Floor",
        "name_ar": "بلاط أندلسي",
        "prompt": (
            "Place the product on a geometric blue-and-white Andalusian zellige tile floor, with "
            "dappled courtyard sunlight from the upper right casting soft natural shadow. "
            "Color palette: cobalt blue, white, terracotta accent, warm sunlight. Remove the "
            "chroma-key background completely. Preserve the product's geometry, inlay pattern, "
            "and surface details exactly. Mediterranean heritage photography."
        ),
    },
    "gallery_spotlight": {
        "name_en": "Gallery Spotlight",
        "name_ar": "إضاءة المعرض",
        "prompt": (
            "Place the product on a deep charcoal pedestal against a charcoal-black backdrop, "
            "lit by a single overhead spotlight casting a tight pool of light on the product "
            "with deep falloff into shadow. Color palette: deep charcoal, black, single warm "
            "highlight. Remove the chroma-key background completely. Preserve the product's "
            "geometry, inlay pattern, and surface details exactly. Auction-catalog photography "
            "for a high-value piece."
        ),
    },
}


def get_theme(theme_id: str):
    return THEMES.get(theme_id)


def list_themes():
    return [
        {"id": k, "name_en": v["name_en"], "name_ar": v["name_ar"]}
        for k, v in THEMES.items()
    ]

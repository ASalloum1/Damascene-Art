---
version: 1
slug: "src-pages-sceneeditor-sceneeditorpage-jsx-a7f29bc5"
primary_target: "frontend/customer-guest/src/pages/SceneEditor/SceneEditorPage.jsx"
related_targets: []
---

# Scene editor, variant D (#252 round 6 prototype)

Scope: the customer's «محرّر المشهد» page, variant D. Mode: Operate. Established world (the storefront's navy, gold and cream, Tajawal). Audience: a signed-in customer who wants to see a Damascene product in a place in their own home before ordering. Task: choose a product photo (upload or catalog), describe the place, generate, compare, download or take the scene into a custom order, bring back one of the last 3 scenes. Constraints: Arabic first and English, light and dark, phone; every state of the current page (generating, slow after 30 s, unavailable, limit, error, no previous generations); «وصف المشهد» keeps the one-line field look that grows, with the icon-only generate button inside.

## Direction contract

THESIS: The sentence is the tool. The customer writes the place and the product rides along as an attachment beside the words; the scene develops on a stage below. It refuses the settings column beside a preview (A), steps (B), a canvas with a side panel (C) and the merged image box with a composer under it (round 2).

OWN-WORLD: The storefront's own navy band continues from the navbar as a workbench carrying the product slot and the description field; a cream stage below holds the scene; gold only for the generate action, the selection and the developing light; Tajawal throughout; hairline gold-alpha borders as the inlay seam.

STORY: The customer reads where to start, adds a product photo, writes the place, presses the gold icon inside the field, watches the scene develop over their photo, compares it with the original, downloads it or takes it into a custom order, and reopens any of their last 3 scenes together with the words that made it.

FIRST VIEWPORT: At 1440x900, under the navbar a navy workbench band about 300px tall: back link, the title and one subtitle line at the start; below them a 152px square product slot at the start and the description field filling the rest of the row, the generate icon inside its end corner. Below the band the cream stage spans the container, its top 430px visible, the empty-state words at its centre. The primary action is the gold icon inside the field.

FORM: Field-first workbench over a stage, position 7 of 7 on my ordered list (dealt lead). seed:606773a3e6d40941. Signature move: the scene develops: while generating, a slow warm light sweeps across the product photo on the stage, and the finished scene comes up out of that light; previous scenes read as a ledger of picture plus words.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance

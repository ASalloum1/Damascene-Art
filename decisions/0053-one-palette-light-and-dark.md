# 0053. Keep one palette for the three apps, in light and dark

- **Status:** Accepted by the owner on 2026-12-22, for [Arabic and English, light and dark on every screen](https://github.com/ASalloum1/Damascene-Art/issues/201). Since 2026-12-27 the staff panels have other values ([ADR 0065](0065-the-staff-panels-look-on-base-ui.md)); the rules stay.
- **Scope:** The storefront, the Admin panel and the physical and online manager dashboards. Printed pages, PDF files and the phone scanner's camera overlay keep their own colors. The customer site left it on 2026-12-28 and has colors of its own ([ADR 0066](0066-the-new-customer-site.md)).

## Context

Each app repeated the brand colors in its own `tokens.css`, and most dark screens carried their own navy values. The same card had a different navy from one page to the next, and small gold, green and orange text fell below WCAG AA in light.

The owner compared three new palettes (navy, stone and walnut) with the current one on real screens. He preferred the current one, for the saturation of its navy, and asked for improvements to it.

## Decision

- **Colors:** the current brand colors stay. Dark uses the brand navies exactly: `#111528` page, `#1A1F3A` bars, `#252B4A` cards, `#2D3460` raised. Do not desaturate them.
- **Improvements:** darker small gold and status text in light, one navy ladder in dark, and visible field edges and focus rings.
- **Contrast:** WCAG AA everywhere: 4.5:1 for text, 3:1 for large text, field edges and focus rings. The main reading text also reaches 7:1.
- **One source:** the values live only in `frontend/shared/palette.css`. `frontend/shared/palette.test.mjs` checks the contrast of its pairs. `frontend/shared/workbenchTokens.css` names the staff workbench's colors from them. Fixed colors stay only where the mode must not change them: the phone scanner's bar and camera, a QR code's white frame, the white behind Google's logo (`--color-behind-google-logo`), shadows and the shade behind a popup.
- **Mode:** the reader's choice wins, then the device's. `frontend/shared/pagePreferences.mjs` writes the result on `<html data-color-mode>`; a short script in each app's `index.html` does it for the first paint.
- **Red:** `--color-red` and `--color-error` are text colors. A solid red button or badge uses `--color-danger-fill` with `--color-on-danger`, so its label stays light in both modes ([ADR 0049](0049-staff-popup-look.md)).
- **White cards stay white in light:** a warmer white lowers the brightness by about 2%, which nobody would notice, and a stronger change hides the card against the cream page.
- **Smallest text on staff screens:** 12px.
- **Map credit:** the line under the branch map stays visible, because the licence of the map data asks for it ([ADR 0048](0048-branch-maps-openfreemap.md)). It takes the palette's colors.

## Alternatives rejected

- **The navy, stone and walnut palettes:** calmer, but they lost the look the owner likes.
- **WCAG AAA everywhere:** the gold and status colors would become much darker in light and paler in dark. [W3C does not recommend](https://www.w3.org/WAI/WCAG22/Understanding/conformance) AAA as a general policy for entire sites.
- **A palette per app or per page:** the copies had already drifted apart.

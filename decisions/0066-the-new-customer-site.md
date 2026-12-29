# 0066. The new customer site: its own colours, errors beside the button, TypeScript

- **Status:** Prepared for the switch; it is in force once the switch is merged
- **Date:** 2026-12-28
- **Decided by:** the owner, in [#402](https://github.com/ASalloum1/Damascene-Art/issues/402) (the design, 2026-12-25), on 2026-12-27 (where an error shows) and in [#403](https://github.com/ASalloum1/Damascene-Art/issues/403) (the pictures)
- **Amends, for the customer site only:** [ADR 0034](0034-error-display-toast.md) (where an operation error shows) and [ADR 0053](0053-one-palette-light-and-dark.md) (one palette for the three apps). [ADR 0037](0037-western-digits.md) stays, with new names of files. The staff panels keep all three.

## Context

The customer site was built again from the owner's own photos of the products, beside the old one. It takes the folder `frontend/customer-guest` and the old site's code leaves. What the server, the emails, the sessions and the tests of the stack expect of the customer site did not change.

## Decision

- **Colours come from the site itself.** `src/styles/base.css` makes every colour of a page from five values (`--l`, `--h`, `--c`, `--ink-h`, `--tile`), in light and dark. A product's page, a chosen category and a card take the hue and the strength from the rim of the product's photo (`src/lib/surface.ts`). The lightness never comes from a photo, so the contrast does not depend on it. A page uses the names (`--ground`, `--raised`, `--ink`, `--soft`, `--line`, `--fill`, `--on-fill`, `--leaf`), not a colour of its own; a raw colour is for things that stay the same in both themes, such as wood, paper or shell. `tests/languages-themes.e2e.ts` opens the pages in both languages and themes, on a computer and a phone, and measures the contrast of their words. The staff sign-in page at `/staff/login` belongs to the panels and takes `frontend/shared/palette.css`.
- **An error shows beside the button that was pressed**, and stays until the next try (`src/parts/Trouble.tsx`, `role="alert"`). At checkout WhatsApp and the phone stand below it. A wrong field is still named under the field, and a part that does not load still offers «إعادة المحاولة» in its place. The passing message stays for good news and for small things without a form: the invoice by email, a heart, the profile photo, signing out, saving a picture of the room, a photo search. It still only informs and has no button beside its close X.
- **TypeScript, React, `react-router`, and plain CSS files** for the parts that share a look. There is no component library with a look of its own; Base UI gives behaviour alone. `npm run lint` and `npm run build` check the types.
- **One place for what was loaded:** `src/lib/load.ts` keeps the answers of the server by name. What belongs to a customer is asked for again on every visit, and an older answer never replaces a newer one.
- **Pictures and films:** the web-size photos, the film of the backgammon board with its still picture, and the logo stand in `public/` with their rights in `public/RIGHTS.txt`. Originals, the original logo, the photos of the demo shop, the photos of the repair service and the photo dataset stay out of the repository.
- **The emails** are a paper receipt in the site's light colours, with its logo ([ADR 0054](0054-store-emails-through-gmail.md#one-look-for-every-email)).
- **Small copies of a product photo** (`-96`, `-480` and `-960.webp` beside it) are made by the server when somebody asks for them the first time (`SmallProductPhotos`), whatever put the photo there, and leave with it. Making them at upload would need the same code at every way in, and a command for the photos that are there already. In production the web server has to pass an address under `/storage` that has no file on to Laravel.
- **Scenes and products:** a scene of the home page finds its product by name (`src/pieces/products.ts`). When the shop has no such product, that scene stays away. The test shop gets the five products from `E2ECustomerSceneProductsSeeder`.

## Alternatives rejected

- **The palette of the panels on the customer site.** The panels and the site were drawn apart: a work tool, and a shop whose pages take the colour of what they show. One palette would have cost the site its idea.
- **Errors as a passing message on the customer site too.** A customer who looks at the button misses it, and it is gone before a slow reader has read it. The owner compared drawings of both.
- **The old and the new site side by side for a while.** Two sites on one address would need two sets of tests and two carts.

## Consequences

- A review of the customer site does not report its own colours or an error beside a button.
- A new page takes its colours from the names above, and joins the list in `tests/languages-themes.e2e.ts`.
- Renaming one of the five products takes its scene off the home page. `tests/home.e2e.ts` checks that all are there in the test shop.

# 0037. The app shows Western digits 0-9 only

- **Status:** Accepted
- **Date:** 2026-12-13
- **Scope:** All three apps (customer storefront, Admin panel, store-manager dashboard), `frontend/shared`, and backend strings that reach a screen. The owner ruled on 2026-12-11.

## Context

The apps mixed two digit sets. The Admin and store-manager formatters turned every number, price, date and time into Eastern Arabic digits (٠-٩), while some approved screens (#130) already converted them back to 0-9. The storefront called `toLocaleString('ar-SY')` and `Intl` with `'ar-EG'`, which print Eastern Arabic digits and the Arabic separators `٬` and `٫`. The shared review moderation board asked for them outright with `ar-SY-u-nu-arab`. Hard-coded copy such as «٣-٥ أيام» and the PDF footers' «© ٢٠٢٦» added more.

The brand digit font ([ADR 0036](0036-brand-fonts.md)) covers only U+0030-0039, so an Eastern Arabic digit falls back to another typeface.

## Decision

- **The owner's rule:** the app shows no Eastern Arabic (U+0660-0669) or Persian (U+06F0-06F9) digits anywhere, in every interface and in both languages. Every number uses 0-9. An approved prototype or mockup that shows ٠-٩ does not override this rule; build its layout and copy with 0-9.
- **One formatter per app.** The Admin and store-manager `src/utils/formatters.js` return 0-9 from `formatNumber`, `formatCurrency`, `formatDate`, `formatTime` and `relativeTime`. `toLatinNum` is the one digit helper; it also maps any Eastern Arabic or Persian digit to 0-9. The old `toArabicNum` was renamed to it, and the page-local converters back to Latin digits were removed.
- **One Arabic locale constant per module that formats with `Intl`.** Every Arabic `Intl` or `toLocale*` call uses a tag ending in `-u-nu-latn`, which selects the Latin numbering system (MDN, `Intl.NumberFormat()` constructor, `numberingSystem` option: "can also be set through the `nu` Unicode extension key"). The storefront uses `AR_LOCALE = 'ar-EG-u-nu-latn'` from `src/utils/locale.js`. The review moderation board uses `'ar-SY-u-nu-latn'`. Each keeps the region it used before, so month names do not change: `ar-EG` writes «أبريل» and `ar-SY` writes «نيسان». A bare `'ar'` is not enough: its default numbering system depends on the engine's ICU and CLDR data.
- **Separators.** `-u-nu-latn` also switches the Arabic separators: the storefront and the review board now show `,` for thousands and `.` for decimals instead of `٬` and `٫`. The staff apps already used `en-US` grouping, so their separators do not change.
- **Copy and data use 0-9.** Hard-coded digits in copy, constants, PDFs and test fixtures were changed to 0-9, with the Arabic wording kept.
- **A guard keeps it that way.** `frontend/tests/western-digits.test.mjs` runs in every app's `npm run test:unit`. It fails on an Eastern Arabic or Persian digit in the apps' `src` and `index.html`, in `frontend/shared` (tests and fixtures excluded), and in the backend's `app`, `lang`, `resources`, `routes` and `database/seeders`. It also rejects `nu-arab`, a region-tagged Arabic locale without `-u-nu-latn`, and an `Intl` or `toLocale*` call with a bare `'ar'`. Digits that a locale-aware call produces at runtime are covered by each app's formatter unit tests, not by this scan.

## Consequences

- Text that the app does not write still reaches the screen as it arrives: chatbot replies from the language model, and free text that people type (notes, reviews, messages). The chatbot's knowledge base already uses 0-9, and the chat drawer's E2E test checks for none against a stand-in, but nothing normalises a live model reply and the prompt does not ask for 0-9. Adding that line is a prompt change for the chatbot's owner.
- A new Arabic formatter must use the app's constant or formatter. The guard catches literal tags, but not a locale tag built at runtime.

## Alternatives rejected

- **Keep Eastern Arabic digits in Arabic and 0-9 in English.** The owner ruled against it, and the brand digit font has no Eastern Arabic glyphs.
- **Fix each of about 120 call sites separately.** It would leave many conversions to drift apart. Changing the shared helpers changed every caller at once.
- **Render every page and scan its text.** That would also catch runtime output, but it needs the whole stack and every state of every page. The source guard and the formatter unit tests cost seconds.

# 0037. The app shows Western digits 0-9 only

- **Status:** Accepted
- **Date:** 2026-12-13
- **Scope:** All three apps (customer storefront, Admin panel, store-manager dashboard), `frontend/shared`, and backend strings that reach a screen. The owner ruled on 2026-12-11.

## Context

The apps mixed two digit sets. The Admin and store-manager formatters turned every number, price, date and time into Eastern Arabic digits (٠-٩), while some approved screens (#130) already converted them back to 0-9. The storefront called `toLocaleString('ar-SY')` and `Intl` with `'ar-EG'`, which print Eastern Arabic digits and the Arabic separators `٬` and `٫`. The shared review moderation board asked for them outright with `ar-SY-u-nu-arab`. Hard-coded copy such as «٣-٥ أيام» and the PDF footers' «© ٢٠٢٦» added more.

## Decision

- **The owner's rule:** the app shows no Eastern Arabic (U+0660-0669) or Persian (U+06F0-06F9) digits anywhere, in every interface and in both languages. Every number uses 0-9. An approved prototype or mockup that shows ٠-٩ does not override this rule; build its layout and copy with 0-9.
- **One formatter per app.** The Admin and store-manager `src/utils/formatters.js` return 0-9 from `formatNumber`, `formatCurrency`, `formatDate`, `formatTime` and `relativeTime`. `toLatinNum` is the one digit helper; it also maps any Eastern Arabic or Persian digit to 0-9. The old `toArabicNum` was renamed to it, and the page-local converters back to Latin digits were removed.
- **One Arabic locale constant per module that formats with `Intl`.** Every Arabic `Intl` or `toLocale*` call uses a tag ending in `-u-nu-latn`, which selects the Latin numbering system (MDN, `Intl.NumberFormat()` constructor, `numberingSystem` option: "can also be set through the `nu` Unicode extension key"). The storefront uses `AR_LOCALE = 'ar-EG-u-nu-latn'` from `src/utils/locale.js`. The review moderation board uses `'ar-SY-u-nu-latn'`. Each keeps the region it used before, so month names do not change: `ar-EG` writes «أبريل» and `ar-SY` writes «نيسان». A bare `'ar'` is not enough: its default numbering system depends on the engine's ICU and CLDR data.
- **Separators.** `-u-nu-latn` also switches the Arabic separators: the storefront and the review board now show `,` for thousands and `.` for decimals instead of `٬` and `٫`. The staff apps already used `en-US` grouping, so their separators do not change.
- **Copy and data use 0-9.** Hard-coded digits in copy, constants, PDFs and test fixtures were changed to 0-9, with the Arabic wording kept.
- **A guard keeps it that way.** `frontend/tests/western-digits.test.mjs` runs in every app's `npm run test:unit`. It fails on an Eastern Arabic or Persian digit in the apps' `src` and `index.html`, in `frontend/shared` (tests and fixtures excluded), and in the backend's `app`, `lang`, `resources`, `routes` and `database/seeders`. It also rejects `nu-arab`, a region-tagged Arabic locale without `-u-nu-latn`, and an `Intl` or `toLocale*` call with a bare `'ar'`. Digits that a locale-aware call produces at runtime are covered by each app's formatter unit tests, not by this scan.

### Staff dollar amounts (owner decision, 2026-12-16)

Admin, branch managers and online managers read the same amounts in Arabic and English. Put the dollar sign immediately before the first digit in both languages, for example `$65`, `−$65` or `+$65` for an explicitly positive movement. A suffix in Arabic made the same price look different across screens. A whole amount stays whole (`$65`); any other amount shows exactly two decimals (`$85.50`) (`formatCurrency` in `frontend/shared/staffCurrency.mjs`). Every staff screen groups thousands with a comma (`$2,000`), the treasury pages included since 2026-12-23. Preserve [text isolation](0039-user-text-direction.md): inside an Arabic sentence, wrap the amount in `<bdi dir="ltr">` so the dollar stays first. This display rule leaves stored values and numeric inputs unchanged.

### Staff dates, times and counts (owner decision, 2026-12-23)

The staff screens showed dates in seven shapes and mixed 12-hour and 24-hour clocks, sometimes for the same role. English messages printed the month first, so 5 December read as 12 May. The owner chose the 12-hour clock.

- **One shape each.** The time is `11:20 م` in Arabic and `11:20 PM` in English. The full date is `22/12/2026`, day first, in both languages. A short day is `22 كانون الأول` or `22 Dec`. The date of a record is always the full one, in a list and in a message too, because the records reach back years; the short day only names a day or a period, on a chart and in a report (2026-12-27, #404). This also applies where an approved page showed a 24-hour time.
- **The store's time zone**, not the browser's ([ADR 0040](0040-business-day.md)). `frontend/shared/staffDateTime.mjs` builds every one of these texts. The notifications list keeps its long day headings («22 كانون الأول 2026»), in the same zone. Sorting, grouping, inputs and values sent to the server keep 24-hour or ISO values.
- **A number and its noun come together** from `frontend/shared/countWords.mjs`, which knows the Arabic singular, dual and plural forms («قطعة واحدة», «قطعتان», «3 قطع», «11 قطعة»).
- **Sentences written by the server** for staff take money, counts and times from `App\Support\StaffText`, which follows the same rules.

A 24-hour clock everywhere was the alternative; the owner chose 12 hours for both languages.

### Customer dollar amounts (owner decision, 2026-12-17)

The customer storefront follows the same dollar prefix rule as the admin and manager dashboards. The owner extended it to all money text in every app and service, in Arabic and English. Place `$` immediately before the first digit, as in `$185.50`. A discount reads `−$10` with the minus sign U+2212. An explicit increase reads `+$65`. Keep Western digits and [text isolation](0039-user-text-direction.md).

Since 2026-12-23 every view of the storefront writes an amount the same way as the staff screens: `$65`, `$1,310`, `$1,310.50`. Cents show only when there are any, always as two digits, and thousands take a comma (`frontend/customer-guest/src/utils/currency.js`). Before that each view kept its own form, so one order read `$1,250` on one page and `$1,250.00` on the next. The invoice email is the exception: its columns keep two decimals (`$100.00`).

The prefix keeps the same price recognizable across screens, messages, notifications and assistant replies. It replaces the Arabic suffix and the spaced prefix. Keep numeric inputs, stored amounts and user-authored text unchanged.

## Consequences

- **The assistant's chat replies show 0-9 and dollar-first money.** The model may answer with Eastern Arabic or Persian digits, so the storefront's chat formatter (`parseMarkdown` in `frontend/customer-guest/src/components/chatbot/chatbotMarkdown.js`) maps them to 0-9 with `toLatinDigits` (`src/utils/locale.js`) before it parses the Markdown. It then rewrites each amount in the reply's prose to the customer form through `formatCurrency` (`$185.50`, `−$10`); a hyphen between two amounts stays a range (`$50-$100`), and inline code and links keep their text. `tests/chatbot-digits.test.mjs` covers both. The chatbot's prompt (`ai-services/damascene-chatbot/app/prompts.py`) asks for the same dollar-first form in both languages, and its knowledge base uses 0-9 and explains the prefix.
- **Chat replies normalise the Arabic number separators too.** The same formatter turns the Arabic thousands separator «٬» into "," and the decimal separator «٫» into ".", only between two digits, so a number in a reply matches the formatters' output. Elsewhere in the reply the characters stay as written.
- Free text that people type (notes, reviews, messages, the customer's own chat messages) still shows as typed.
- A new Arabic formatter must use the app's constant or formatter. The guard catches literal tags, but not a locale tag built at runtime.

## Alternatives rejected

- **Keep Eastern Arabic digits in Arabic and 0-9 in English.** The owner ruled against it.
- **Fix each of about 120 call sites separately.** It would leave many conversions to drift apart. Changing the shared helpers changed every caller at once.
- **Render every page and scan its text.** That would also catch runtime output, but it needs the whole stack and every state of every page. The source guard and the formatter unit tests cost seconds.

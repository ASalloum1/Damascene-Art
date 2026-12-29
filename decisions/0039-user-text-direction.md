# 0039. Align short values with the interface and paragraphs with their language

- **Status:** Accepted on 2026-12-14, revised on 2026-12-15
- **Scope:** The customer storefront, Admin panel, physical and online manager dashboards, shared UI, browser printouts and PDFs, and HTML email.

## Context

On an Arabic special request, Lina Saad appeared on the right while her email and phone sat on the left. Giving each value its own block direction lined up that contact but moved English names and emails away from their avatars in the Admin users table. The owner approved the revised alignment in the [users table](../frontend/Admin-panel/src/pages/admin/UserManagement.jsx) at `fffbde87` for all roles.

## Decision

- Keep one- and two-line values aligned with the interface, on the right in Arabic and the left in English. Use the same edge throughout a list, column or contact block, including avatars, names, email, phone, references, options, chips, card headings, subtitles and previews. Let the container inherit direction and use logical start alignment.
- In the special-request contact block, align the name, email and phone as one unit using the customer’s name to set direction. Keep email and phone isolated LTR and the heading and message button in the interface direction. This exception covers that block alone. Online-order customer details and online-return cards keep the interface edge whatever the name's script, as the owner chose on 2026-12-15.
- Wrap just the value in `<bdi>`, using `<bdi dir="ltr">` for email, phone, URLs and codes. Keep translated words and sentence punctuation outside the isolate. Use Unicode isolates for plain text where markup is unavailable. HTML email is the exception: Gmail removes `<bdi>`, so emails write the direction out ([ADR 0054](0054-store-emails-through-gmail.md#one-look-for-every-email)). Keep stored values, accessible names, sort keys and exports free of presentation markup.
- Give paragraphs of three or more lines and free-form content such as messages, reviews, descriptions, request details and notes their own block with `dir="auto"`. Classify by content, so a short message remains a message and a clipped list preview remains a preview.
- Use `dir="auto"` for free-text inputs, textareas and search. Use `dir="ltr"` for email, passwords, phone numbers, URLs, codes, SKUs and card numbers, including a revealed password.
- Use the same alignment in email, browser printouts and PDFs. In PDFs keep the column edge independent of each value's writing direction. Preserve the product name selection and fallback in [ADR 0038](0038-product-names-in-the-interface-language.md).

See [Apple’s guidance on text alignment](https://developer.apple.com/design/human-interface-guidelines/right-to-left) and the W3C guidance on [structural direction and forms](https://www.w3.org/International/questions/qa-html-dir) and [inline bidirectional text](https://www.w3.org/International/articles/inline-bidi-markup/).

### Daily log activity tables (owner amendment, 2026-12-21)

In the staff daily log’s section activity tables only, center every header and cell, including the reference button. Phone cards and dialogs keep their existing alignment. Text direction and `<bdi>` isolation stay unchanged.

Ended on 2026-12-27 by [ADR 0065](0065-the-staff-panels-look-on-base-ui.md): these tables are the shared staff table now, words at the start of their column and numbers at its end.

### Typed email, password and phone fields (owner amendment, 2026-12-23)

On every form, what somebody types in an email, password or phone field, and its placeholder, starts on the left in Arabic too: no email or password is Arabic. The eye that shows a password stands at the right end in both languages. Labels, hints and error messages stay on the interface side, and so do the emails and phone numbers that a page shows (tables, account details, order details). This ends the right-aligned email and phone of the [#250](https://github.com/ASalloum1/Damascene-Art/issues/250) sign-in and sign-up design.

### Empty free-text fields (owner amendment, 2026-12-23)

A free-text field with nothing in it follows the page, on the right in Arabic: its cursor and its placeholder too. A browser takes an empty `dir="auto"` field for left to right. What is typed then chooses the side, Arabic on the right and English on the left. On the storefront `Field` (`src/parts/Field.tsx`) does this by giving `dir="auto"` only once there is text.

## Consequences

The name, email and phone now follow the same edge in both languages. Short values can be scanned down a column, while paragraphs follow their first strong character. Leading numbers and punctuation do not choose a side. For numbers and symbols alone the surrounding direction is acceptable. Review the rendered result in context, without a dedicated CI guard.

## Alternatives rejected

- **Give every standalone value `dir="auto"` and accept mixed alignment.** This first approach split contact details from avatars and made columns ragged when rows used different scripts.
- **Force all text to the interface direction.** Multiline messages and reviews in the other language become difficult to read.
- **Force names to LTR.** Arabic names and punctuation can read incorrectly.

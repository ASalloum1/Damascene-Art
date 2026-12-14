# 0039. User text follows its own writing direction

- **Status:** Accepted
- **Date:** 2026-12-14
- **Scope:** The customer storefront, Admin panel, physical and online manager dashboards, shared UI, browser printouts and PDFs, and HTML email.

## Context

On an Arabic special request, the Admin panel put Lina Saad at the right edge of the contact block. The email and phone below it started on the left, as the owner had approved. The owner extended the fix to every place that can receive text in either language.

## Decision

- Put `dir="auto"` on the element that holds a standalone value, such as a name, address, table cell, message, review or note. Keep the surrounding page, controls and translated labels in the interface direction. Use `text-align: start` or leave the alignment unset.
- Inside a translated sentence, wrap just the value in `<bdi>` or a tight inline element with `dir="auto"`. Keep punctuation belonging to the sentence outside the wrapper. Use Unicode isolates for plain text where markup is unavailable.
- Use `dir="auto"` for free-text inputs, textareas and search. Use `dir="ltr"` for email, passwords, phone numbers, URLs, codes, SKUs and card numbers, including a revealed password.
- Apply the same rule to browser-generated documents. Resolve the direction for each PDF value before choosing its start edge. Keep the selected product name and its fallback as specified in [ADR 0038](0038-product-names-in-the-interface-language.md).

See the W3C guidance on [structural direction and forms](https://www.w3.org/International/questions/qa-html-dir) and [inline bidirectional text](https://www.w3.org/International/articles/inline-bidi-markup/).

## Consequences

The first strong character sets the direction. Leading numbers and punctuation do not choose a side. For numbers and symbols alone, the surrounding direction is acceptable. The owner accepts mixed alignment within a list or column. The displayed value, stored text, search and sorting stay unchanged. Review this convention in context, without a dedicated CI guard.

## Alternatives rejected

- **Force all user text to the interface direction.** This caused the contact block problem and would also misalign Arabic text on English pages.
- **Force names to LTR.** Arabic names would start at the wrong edge and mixed text could put punctuation in the wrong place.

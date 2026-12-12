# 0034. Operation errors show as a Toast, field errors under their field, load failures as a card

- **Status:** Accepted
- **Date:** 2026-12-12
- **Scope:** Every interface: the customer storefront, the Admin panel and the branch and online manager dashboards. The owner decided it while reviewing #243 (owner decisions 17.3 and Q52, 2026-12-11 and 2026-12-12).

## Context

The three apps showed a failed action in different places: a red line inside the confirm window, a banner above a table, a line under a form, or a Toast. #243 added several more of these. The owner first chose the Admin panel's Toast for all errors (17.3). Q52 then narrowed that: a field error and a "could not load" card stay where they are.

## Decision

- **Operation errors** show as the app's Toast. This covers a save, delete, send or change the user just made that failed. Each app has one Toast, styled after the Admin panel's, with a colour and an icon for each of the four kinds: success, error, warning and information. Components in `frontend/shared` raise it through a `notify` prop.
- **Field errors** stay under their field. The field is marked, and the line stays until the value changes.
- **Load failures** stay where the content would be, as a card with «إعادة المحاولة». The card uses the same white surface as the page's other cards (in dark mode, the dark-theme card surface).
- **Text:** every error text comes from the request tools' copy in the page's language (`frontend/shared/apiErrorMessages.mjs`), never from the server's `message`.
- **Exceptions:**
  - Registration "email already registered" shows both: a Toast for about 8 seconds with a close button and a «تسجيل الدخول» action, and a mark on the email field that stays after the Toast closes.
  - The chatbot's failed send shows a Toast with «إعادة المحاولة» each time. After three failures, a "service unavailable" notice replaces it. #255 ports this from the #252 prototype.

## Considered options

- **A Toast for every error, load failures included (17.3 as first given).** Dropped by Q52: a Toast disappears, but a page that could not load needs a lasting place to retry from.
- **Errors inside the dialog or form that raised them (#243's first round).** Dropped by 17.3: it varied from screen to screen.

## Consequences

#243 applied the rule to the error displays it added or changed. Other screens still show operation errors inline; a later sweep, if the owner orders one, follows this record.

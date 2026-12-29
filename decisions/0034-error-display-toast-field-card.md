# 0034. Operation errors show as a Toast, field errors under their field, load failures as a card

- **Status:** Accepted
- **Date:** 2026-12-12
- **Scope:** Every interface: the customer storefront, the Admin panel and the branch and online manager dashboards. The owner decided it while reviewing #243 (owner decisions 17.3 and Q52, 2026-12-11 and 2026-12-12; the Toast's contents on 2026-12-13).
- **Amended for the customer site only:** there an operation error shows beside the button that was pressed ([ADR 0066](0066-the-new-customer-site.md), owner, 2026-12-27).

## Context

The three apps showed a failed action in different places: a red line inside the confirm window, a banner above a table, a line under a form, or a Toast. #243 added several more of these. The owner first chose the Admin panel's Toast for all errors (17.3). Q52 then narrowed that: a field error and a "could not load" card stay where they are.

## Decision

- **Operation errors** show as the app's Toast. This covers a save, delete, send or change the user just made that failed. Each app has one Toast, styled after the Admin panel's, with a colour and an icon for each of the four kinds: success, error, warning and information. Components in `frontend/shared` raise it through a `notify` prop.
- **A Toast only informs** (owner, 2026-12-13). It holds an icon, the text and a close X, and never an action button: the way forward stays on the page. Its close X is a plain thin X with no box of its own, keeps a visible keyboard focus ring and an accessible name («إغلاق الإشعار» / "Close"), and looks the same on every page. The component sets its own button styles (`appearance: none`, no border, a transparent background), since the customer app has no global button reset; the customer `Modal`'s close X does the same.
- **A screen reader** hears a failure or a warning at once (`role="alert"`), and a success or a hint when it is idle (`role="status"`).
- **Field errors** stay under their field. The field is marked, and the line stays until the value changes.
- **Load failures** stay where the content would be, as a card with «إعادة المحاولة». The card uses the same white surface as the page's other cards (in dark mode, the dark-theme card surface). Since 2026-12-23 the card has one look (owner): centred in the content area, a large thin gold triangle, the title, the cause and an outlined button without an icon. Dialogs, side columns and places above content that stays use the same look with less height. The staff apps share `frontend/shared/LoadFailure.jsx`; the storefront has `LoadErrorCard.jsx`.
- **Text:** every error text comes from the request tools' copy in the page's language (`frontend/shared/apiErrorMessages.mjs`), never from the server's `message`.
- **Exceptions:**
  - A storefront stock refusal on the product page, in the cart or at checkout stays inline with a contact link. Omit stock counts, the wholesale prompt and the Toast ([ADR 0004](0004-stock-at-order-confirmation.md), owner decision D15 for #341). A policy limit still offers wholesale and contact links.
  - Registration "email already registered" is no longer an error (amended 2026-12-22 by [ADR 0055](0055-account-activation-by-email.md)): sign-up answers the same for every address, and the owner of the address learns by email that they have an account. Until then it showed a Toast for about 8 seconds and a mark on the email field.
  - Two messages of Google sign-in stay on the page, because the way forward is a link and a Toast holds none ([ADR 0057](0057-google-sign-in-through-our-own-client.md)): the site is open at another address than its own, and the account belongs to the staff portal.
  - The chatbot's failed send shows a Toast each time, and after three failures a "service unavailable" notice replaces it. #255 ports this from the #252 prototype. That prototype's Toast also carries «إعادة المحاولة», which the no-action rule above forbids; the owner settles it before #255 ports it.

## Considered options

- **A Toast for every error, load failures included (17.3 as first given).** Dropped by Q52: a Toast disappears, but a page that could not load needs a lasting place to retry from.
- **Errors inside the dialog or form that raised them (#243's first round).** Dropped by 17.3: it varied from screen to screen.
- **A Toast with an action button («تسجيل الدخول» on the registration Toast, from the #252 round 2 prototype).** Dropped by the owner on 2026-12-13: a Toast is only a notice, and the button made it look cluttered.

## Consequences

#243 applied the rule to the error displays it added or changed. Other screens still show operation errors inline; a later sweep, if the owner orders one, follows this record.

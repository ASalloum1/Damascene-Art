# PROTOTYPE: designs of the store's emails (#381)

Throwaway. The designs are the app's own views, `emails/order-invoice/{a..f}` with their frames in
`components/email/{a..f}`, and `mail.invoice_design` picks one (`INVOICE_DESIGN=e` in `.env` shows
another in the running app). A, B and C are the first round. D, E and F are the second: the site's own
look and shorter texts, with their shared parts in `components/email/{shell,brand,address}`. When the
owner has chosen, the chosen files lose their letter and become the shared layout, and the others, the
setting and this folder are deleted.

    PORT=5281 node backend/prototype/invoice-email/preview.mjs

Open `http://127.0.0.1:5281/`. `mail=short` shows the activation email. The preview needs the
owner-photo dataset (ADR 0030), which it only reads. Everything it writes goes to a temporary folder
that it removes when it stops.

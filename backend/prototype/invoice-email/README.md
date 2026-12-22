# PROTOTYPE: three designs of the invoice email (#381)

Throwaway. The designs are the app's own views, `emails/order-invoice/{a,b,c}` with their frames in
`components/email/{a,b,c}`, and `mail.invoice_design` picks one (`INVOICE_DESIGN=b` in `.env` shows
another in the running app). When the owner has chosen, the chosen files lose their letter and become
the shared layout, and the other two, the setting and this folder are deleted.

    PORT=5281 node backend/prototype/invoice-email/preview.mjs

Open `http://127.0.0.1:5281/`. It needs the owner-photo dataset (ADR 0030), which it only reads.
Everything it writes goes to a temporary folder that it removes when it stops.

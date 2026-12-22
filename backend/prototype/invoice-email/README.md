# PROTOTYPE: three designs of the invoice email (#381)

Throwaway. When the owner has chosen, the chosen folder's files move to `resources/views` and this
whole folder is deleted. The email class, its data and its words are the real ones in `app/Mail`,
`app/Support` and `lang`.

    PORT=5281 node backend/prototype/invoice-email/preview.mjs

Open `http://127.0.0.1:5281/`. It needs the owner-photo dataset (ADR 0030), which it only reads.
Everything it writes goes to a temporary folder that it removes when it stops.

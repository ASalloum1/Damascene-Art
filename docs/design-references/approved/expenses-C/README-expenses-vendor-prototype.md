# Expenses and vendor invoices: approved layout C

Layout C was selected on 2026-11-13. Alternatives A and B and the variant switcher have been removed. The page retains the dashboard sidebar and local demonstration data, which resets on reload.

## Run

```sh
cd .prototype-workspaces/expenses-vendor-invoices/frontend/store-manager-dashboard
npm run prototype:expenses
```

Open http://127.0.0.1:18561/?prototype=expenses-vendors .

The approved split workspace puts invoices alongside their details on desktop and above them on mobile. Scoped GSAP/useGSAP animations explain detail selection, dialog arrival, and save feedback, with cleanup and reduced-motion support.

Try recording an invoice, a partial payment, a note or discount, and manual close/reopen. Check treasury movements, then switch to the store manager role to see all branches and correct a payment with a reason. Requirements follow GitHub issue #55 and treasury decisions in #50.

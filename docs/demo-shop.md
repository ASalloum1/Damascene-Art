# The demo shop

A complete shop for the graduation defense ([#420](https://github.com/ASalloum1/Damascene-Art/issues/420)): the owner's products, three branches and the online store, and a year of work that ends today: twelve full months and the running one, with work in every section of the staff panels and the storefront. It lives in a SQLite file of its own, `backend/database/demo.sqlite`, beside the database you work with. The commands refuse any database they did not make.

## Commands

Run them in `backend/`.

| Command | What it does | Time |
| --- | --- | --- |
| `php artisan demo:build` | Builds the shop. Its dates end now. | one to two minutes on the laptop |
| `php artisan demo:reset` | Puts the shop back after a rehearsal, also while the app is open. It copies the finished shop back until the day its dates end on is over, and then it builds the shop again. | under a second, or a build |
| `php artisan demo:check` | Prints how much work each section has: over the year, on the last day, and still waiting for somebody. Names a missing product photo or text, a figure that does not agree, a stage that nobody can find any more, and a section without work. | two seconds |

- `--database=<file>` works on another file, so a preview can have a shop of its own.
- `--as-of="2027-01-09 09:00"` ends the shop's dates at that moment. Run the build with the next morning's time the evening before, and every reset until the end of the next day is a copy. Show such a shop after that moment: before it, some of its rows are still to come.
- The product photos stay outside this public repository. `DEMO_PHOTOS_PATH` names their folder; `backend/config/demo.php` has the default. The first build also needs ImageMagick to make them smaller.
- `DEMO_NAMES_PATH` names a private file that gives some accounts other names, for the film: `{"people": [{"email": "customer1@example.com", "first_name": "…", "last_name": "…"}]}`. Real names belong only there, never in this public repository. A build puts them wherever the invented names would stand, also in the copy that `demo:reset` puts back, and without the setting nothing changes.
- Built before a branch opens, today's work is still there: its hours are the last two before the build, so a few invoices can be earlier than the opening time.
- A build sends no email and calls no service, whatever `backend/.env` holds.

## Showing it

The photo search needs an index of its own, because the numbers of the products differ from the ones in your database.

```bash
npm run stop
export DB_DATABASE=$PWD/backend/database/demo.sqlite
export FAISS_INDEX_PATH=$HOME/.local/share/damascene-art/demo-photo-index/products.faiss
npm run dev                        # fills that index by itself, in some ten seconds after the photo search is up

# Only after a build or a reset while the app runs, in a second terminal with the same export:
cd backend && php artisan product-images:sync-visual-search --limit=200
php artisan products:sync-search   # only with the search engine
```

To go back, stop the app and start it in a terminal without the two settings. Nothing in your own database changes.

The addresses of the product photos are written during the build and begin with `APP_URL`, so build with the `APP_URL` of the app that shows the shop.

## Accounts

Every account has the password of the [local test accounts](../backend/README.md#setup).

| Account | Who | What to show |
| --- | --- | --- |
| `customer1@example.com` | ليان, a customer | A year of orders with one at every stage and one placed today, a finished return, a refused order, reviews of their own, a custom order with a price to accept, wishes and a personal discount code. The cart is empty, for the film |
| `admin@example.com` | سامر, the admin | Things to follow up on the home page (a transfer that lacks a piece, a cash count that is short), requests of the branches, custom orders and wholesale requests at every stage, reports over the whole year, the treasury with its withdrawals, deposits and spending, discount codes that run, are planned or are over |
| `online.manager@example.com` | لين, the online manager | Orders to prepare, a part a branch does not have, a parcel on its way back, return requests, reviews that wait for a decision, messages of customers |
| `manager1@example.com` | مازن, الحميدية | The strongest branch: in-store sales, a transfer on its way to it, a short cash count |
| `manager2@example.com` | رنا, الصالحية | A vendor invoice on hold, a price change that waits for the admin, a return of an online order |
| `manager3@example.com` | جورج, باب شرقي | A transfer that lacks a piece, a part-paid invoice, today's order with messages about it |

`customer2@example.com`, `customer3@example.com` and so on are the other customers. Each registers when the story first needs them, so how many there are depends on the day of the build. `customer121@example.com` is in every build, with one order of the day before, because the film shows the account in lists. Every person is invented. On a branch's day off, its work of today is with a branch that is open.

## The film

The demo film ([#410](https://github.com/ASalloum1/Damascene-Art/issues/410)) is played with `customer1@example.com` and `online.manager@example.com`. Its three mosaic boxes are alike and cost $95, $115 and $150. The online store always has them on its own shelf, so its manager can send and complete the order without waiting for a branch, and ليان has reviewed none of them. The boxes are `film_boxes` in `backend/database/demo/shop.php`, and `demo:check` names one that is used up. Run `demo:reset` before each take.

## What it leaves empty

- **Marketing scenes, and the scenes customers make of a product:** each one is a paid picture.
- **The emotions of a review** are written by hand and marked so (`analysis_model_id` is `demo`), because the analysis is a paid call.
- **A restoration of a customer's box:** it needs a photo of a damaged box and the restoration service.
- **A paired phone at the till:** it needs an open session on both devices.
- **A hidden product:** the owner approved all of them for the website.

## Changing it

- **A product:** put its photos in the photo folder and write one entry in `backend/database/demo/products.php`. Its stock and its past sales follow. The top of the file lists what an entry can say.
- **Branches, staff and the strength of each month:** `backend/database/demo/shop.php`.
- **The year around the sales:** in the same folder, `papers.php` (invoices and expenses), `transfers.php`, `supply.php` (why the warehouse says no), `mishaps.php` (what can break, by what a piece is made of), `treasury.php`, `proposals.php` (what branches ask to change or to add) and `coupons.php`.
- **Texts:** `reviews.php`, `messages.php`, `requests.php` and `customers.php`. Write `:name` for the first name of the person a text speaks to, and word a text to an account of the names file so that it fits a man and a woman.
- **Sections:** `ShopSections` in `backend/database/seeders/Demo/` counts the work of each section. Add a line there when the app gets a new one.

Run `php artisan demo:check` and build again after a change.

The build plays the year from its first day to now through the app's own services, with the clock set to each moment. So every sale has its invoice, stock movement and treasury entry, and what would come after now stays undone: that is how orders and transfers are left at every stage. The same moment and the same files always give the same shop, whichever machine builds it.

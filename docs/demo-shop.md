# The demo shop

A complete shop for the graduation defense ([#420](https://github.com/ASalloum1/Damascene-Art/issues/420)): the owner's products, three branches and the online store, and more than three months of work that ends today. It lives in a SQLite file of its own, `backend/database/demo.sqlite`, beside the database you work with. The commands refuse any database they did not make.

## Commands

Run them in `backend/`.

| Command | What it does | Time |
| --- | --- | --- |
| `php artisan demo:build` | Builds the shop. Its dates end now. | under a minute |
| `php artisan demo:reset` | Puts the shop back after a rehearsal. On the day of the build it copies the finished shop back, on another day it builds it again. | under a second, or a build |
| `php artisan demo:check` | Names a missing product photo or text, a figure that does not agree, and a stage that nobody can find any more. | a second |

- `--database=<file>` works on another file, so a preview can have a shop of its own.
- `--as-of="2027-01-09 09:00"` ends the shop's dates at that moment. Run the build with the next morning's time the evening before, and the reset of the next day is a copy.
- The product photos stay outside this public repository. `DEMO_PHOTOS_PATH` names their folder; `backend/config/demo.php` has the default. The first build also needs ImageMagick to make them smaller.
- A build sends no email and calls no service, whatever `backend/.env` holds.

## Showing it

The photo search needs an index of its own, because the numbers of the products differ from the ones in your database.

```bash
npm run stop
export DB_DATABASE=$PWD/backend/database/demo.sqlite FAISS_INDEX_PATH=$HOME/.local/share/damascene-art/demo-photo-index/products.faiss
npm run dev

# Once after a build, in a second terminal with the same export:
cd backend && php artisan product-images:sync-visual-search --limit=200
php artisan products:sync-search   # only with the search engine
```

To go back, stop the app and start it in a terminal without the two settings. Nothing in your own database changes.

The addresses of the product photos are written during the build and begin with `APP_URL`, so build with the `APP_URL` of the app that shows the shop.

## Accounts

Every account has the password of the [local test accounts](../backend/README.md#setup).

| Account | Who | What to show |
| --- | --- | --- |
| `customer1@example.com` | ليان, a customer | An order at every stage, one of them placed today, a finished return, a special request with a price to accept, wishes, a filled cart and a personal discount code |
| `admin@example.com` | سامر, the admin | Things to follow up on the home page (a transfer that lacks a piece, a cash count that is short), requests of the branches, special requests at every stage, reports over four months, the treasury |
| `online.manager@example.com` | لين, the online manager | Orders to prepare, a part a branch does not have, a parcel on its way back, return requests, reviews that wait for a decision, messages of customers |
| `manager1@example.com` | مازن, الحميدية | The strongest branch: counter sales, a transfer on its way to it, a short cash count |
| `manager2@example.com` | رنا, الصالحية | A vendor invoice on hold, a price change that waits for the admin, a return of an online order |
| `manager3@example.com` | جورج, باب شرقي | A transfer that lacks a piece, a part-paid invoice, today's order with messages about it |

`customer2@example.com` to `customer60@example.com` are the other customers. Every person is invented. On a branch's day off, its work of today is with a branch that is open.

## Changing it

- **A product:** put its photos in the photo folder and write one entry in `backend/database/demo/products.php`. Its stock and its past sales follow. The top of the file lists what an entry can say.
- **Branches, staff and the strength of each month:** `backend/database/demo/shop.php`.
- **Texts:** `reviews.php`, `messages.php`, `requests.php`, `papers.php` and `customers.php` in the same folder.

Run `php artisan demo:check` and build again after a change.

The build plays the months from the first day to now through the app's own services, with the clock set to each moment. So every sale has its invoice, stock movement and treasury entry, and what would come after now stays undone: that is how orders and transfers are left at every stage. The same day and the same files always give the same shop.

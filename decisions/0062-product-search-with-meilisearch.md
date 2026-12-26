# 0062. Meilisearch finds the products, and the shop's search works without it

- **Status:** Accepted
- **Date:** 2026-12-26
- **Decided by:** the owner, in [#418](https://github.com/ASalloum1/Damascene-Art/issues/418): a real search engine, optional, for the customer site only. How it is built was chosen while building it. The numbers 0059 to 0061 belong to #412.

## Context

The shop's search looked for the typed text inside the Arabic names, letter by letter. «الصندوق», «صينيه», «شنطة», «box» or one wrong letter found nothing: [14 of 40 real searches](../docs/qa/issue-418-product-search/README.md) gave the right products.

## Decision

**The engine names products and orders them. The database decides everything else.** The engine answers with product ids. `CustomerPortalService::searchProducts` then reads those products under the same rules as the whole shop: who may see them, sold out ([ADR 0056](0056-sold-out-products-stay-visible.md)), stock and price. A product that was hidden a moment ago stays hidden even while the engine still names it. The answer of `GET /customers/search` has the same shape as before.

**The index holds words and nothing else** (`ProductSearchDocument`): the product's Arabic and English names, its category's names, and other words for the same thing. Never the supplying branch ([ADR 0041](0041-shop-branch-visibility.md)), a price, a quantity or anything about a customer.

**One set of rules for words** (`SearchText`). Names and typed words go through the same steps, so two spellings become one word: أ إ آ ا, ة ه, ى ي, vowel signs, ٠-٩ and 0-9, «ال» in front, and plurals that only change a word's end. The engine does some of these itself, but not all: it does not join ٤٠ and 40, and «الصندوق» did not find «صندوق».

**Words customers use for the same thing** («شنطة» and «شنتة», «مزهرية» and «فازة») are one list in [`config/product_search.php`](../backend/config/product_search.php). Only words for products or materials that the shop sells belong there, and a test keeps each group from finding another kind of product.

**Without the engine the database answers,** with the same words and the same order: whole word, beginning of a word, one mistake; a name before a category. This happens in three cases:

- the engine is not installed or has no key. The app is complete without it;
- the engine does not answer within half a second. That search and all others for the next 30 seconds read the database, and the log says so once;
- the engine finds nothing. It forgives one mistake in words of five letters or more, but not in the first letter, and it wants every typed word. The database search forgives these too, and when no product has every word («بدي صندوق صدف») it shows the ones that have the most. The word that names the product leads then: the first one in Arabic, the last one in English.

**The index follows the shop by itself.** A saved or deleted product or category, and a translation that arrives, queue `SyncProductSearch` after the commit, so a save never waits for the engine. The job compares the whole shop with the whole index and sends the difference. That is why one waiting job covers any number of saves, and why nothing has to be remembered during an outage: the job stays in the queue, asks again every minute (the log says so once), and the first answer brings everything up to date. `npm run dev` also compares once when the engine starts, and a server's scheduler does it hourly. `php artisan products:sync-search --from-scratch` builds the index from zero.

**One index per database.** Its name contains a hash of the connection, so a preview or a test never writes into the shop's index.

**How it runs.** Version 1.60.2 of the Community Edition (MIT), one file outside the repository. `npm run search:install` downloads it and installs it only if its SHA-256 is the pinned one. It listens on 127.0.0.1 only, sends no analytics, does not start without a key, and may use 256 MB and two threads for indexing: left alone it takes up to two thirds of the memory. The key goes to it through the environment, not the command line, which other programs can read.

## Settings that are not obvious

- **Both languages are named** (`localizedAttributes`). The engine guesses a language for each text, and takes some short Arabic names for another one: «صينية» found none of the trays.
- **`attributeRank` before `proximity`.** Otherwise a category whose words stand next to each other («صناديق الصدف») comes before a product's own name.
- **No mistakes in words of four letters,** «ال» not counted. With them, «علكة» finds «علبة». The price is that «عمبر» does not find «عنبر», nor «نحاص» «نحاس».

## Cost

Measured on the laptop beside the three AI services: 78 MB of memory (89 MB at most), under 1 MB of disk for the index beside the 356 MB program, and 1.3 ms for the engine's answer. The whole search takes about 11 ms with the engine and 23 ms without it, with 210 products. [All numbers](../docs/qa/issue-418-product-search/README.md#on-the-laptop-beside-the-three-ai-services).

With a shop of this size the database search is fast enough alone. It reads every visible product for each search, so its time grows with the shop. The engine's hardly does.

## Alternatives

- **Laravel Scout** in front of Meilisearch. It sends each saved product by itself, so a change during an outage is lost when its job gives up. A renamed or hidden category needs its own code, and there is no answer when the engine is down. The app needs a handful of HTTP calls, which Laravel's own client makes.
- **SQLite's full-text search (FTS5).** It matches words and beginnings of words, so the rules for Arabic and for mistakes would still be ours, and it would have to be replaced when the shop moves to PostgreSQL.
- **The database search alone.** It passes the same 40 searches. The owner wants an engine that is made for this and stays fast as the shop grows; the database search is what makes it optional.
- **Another engine, or a paid service.** Typesense and Elasticsearch were not tried, because Meilisearch met every search of the table with little memory. A paid service would make the demo depend on the network.

## Consequences

- A new product shows in the whole shop at once and in a search a few seconds later, when the worker has run. Without a queue worker the index waits, like emails and translations.
- A new column that decides what customers see, or a new name, belongs in the list in `FoundByProductSearch`, and a write past the models has to call `SyncProductSearch::whenConfigured()`.
- A new version of the engine gets its own data folder and is filled from zero. Change the version and the checksum in `tools/dev/search-engine.mjs`, then run `npm run test:search`.
- GitHub's checks run without the engine, against a stand-in. `npm run test:search` runs the same shop through the real one on the laptop.
- The engine's master key serves both reading and writing, because only Laravel on the same machine talks to it. A server where the engine runs elsewhere should give Laravel its own key.

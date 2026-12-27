# 0038. A product shows its name in the interface language, with a queued translation as the fallback

- **Status:** Accepted
- **Date:** 2026-12-13, amended by the owner on 2026-12-21 (staff product dialogs, #341) and 2026-12-22 and 2026-12-23 (QR labels, #375) and 2026-12-26 (English description, #420)
- **Scope:** Ticket #264 of spec #245 (custom orders and wholesale requests). The owner set the naming rule on #264 on 2026-12-13 ([decision](https://github.com/ASalloum1/Damascene-Art/issues/264#issuecomment-7669127305), [amendment](https://github.com/ASalloum1/Damascene-Art/issues/264#issuecomment-7669240409)). The owner left the translation mechanism to the implementation.

## Context

A product had one name, `products.name`, which staff write in Arabic. The English interface showed that Arabic name. The owner approved showing the name in the interface language in the request flow: the product list of the custom-order and wholesale forms, the review step, and the admin's board and request page. «طلباتي» lists only how many products a request has, so it shows no product name.

Before the fields were settled, the owner and the coordinator looked at how large stores name products: Google Merchant Center, Amazon, Zid and IKEA.

## Decision

- **The naming rule.** It applies to real products, and the product form shows it to staff as hints:
  - **Order:** the product type, then the material or how it is made, then «دمشقي» when needed, then a comma and what sets it apart. Example: «صينية نحاس محفورة، دائرية 40 سم» / "Engraved Copper Tray, Round, 40 cm".
  - **Length:** 3 to 7 words, at most 70 characters. Features and uses belong in the description.
  - **Numbers and units:** digits 0-9 and metric units in both languages ("40 سم", "40 cm"). No inches, and no unit conversion when translating.
  - **Craft terms:** a term with a known English name is translated: موزاييك is Mosaic, مطعّم بالصدف is Mother-of-Pearl Inlaid, بروكار is Brocade. A term without one is written in Latin letters with an explaining word: "Aghabani Embroidered Tablecloth".
  - **Not in a name:** the price, promotional words, the store's name, capital letters for emphasis, symbols, or the word «قطع». Write «طقم من 3 شموع».
- **The fields.**
  - The Arabic name (`name`) is required, and staff write it.
  - The English name (`name_en`) is optional, at most 70 characters, in Latin letters with digits 0-9 and a name's punctuation.
  - Admin and the online manager can enter it when adding a new product or editing a catalog card. Admin can also supply it on `POST /api/admin/products`.
  - A branch manager proposes the Arabic name. Either approver may supply the English name when approval creates a new product. Linking, adding stock or reviewing edits to an existing product cannot change its English name.
  - Both staff catalogs return the manual value separately so editing never promotes a queued translation to a staff name.
  - The 70-character limit is enforced on the English name only. The Arabic name keeps its 255-character limit, so existing names stay valid.
- **Customers get the name to show, not the fields.** Product JSON carries `english_name`: the staff's English name, else the translation of the current Arabic name, else null. `name_en` and the stored translation stay hidden. A request line's product carries the same `english_name`. The English interface shows `english_name` and falls back to `name`.
- **A product can have an English description too (`details_en`, the owner, 2026-12-26).** The people who may write the English name may write it, on the same forms and decisions. Nothing translates it, so staff and customers get the same field, and the English interface shows the Arabic description when it is empty. Only the backend has it so far: the staff forms and the storefront still have to be given the field.
- **The chatbot service translates, on the queue.**
  - Saving a product whose name contains Arabic letters and has no English name queues `TranslateProductName`, after the save commits. The job runs again when the Arabic name or the English name changes.
  - The service's URL and the shared key must both be set (`CHATBOT_URL`, `CHATBOT_API_KEY`); otherwise nothing is queued.
  - The job sends the Arabic name to the chatbot service's `POST /translate/product-name`, with the shared `CHATBOT_API_KEY`. The service holds the model key (`LLM_API_KEY`) and model (`LLM_MODEL`), and sends the naming rule as the prompt.
  - The job waits 90 s for the service, longer than the service's provider timeout with its one retry.
  - The route runs the model call in the service's thread pool, so `/chat` does not wait for it.
  - A model call can take longer than the 2 s that the owner's rule in #227 allows a request. The product save therefore never waits for it and answers as before; only the queue calls the model.
- **What is kept.**
  - The service refuses an answer of more than one line, such as "Here is the name:" followed by the name.
  - Laravel keeps an answer only if it is at most 70 characters, in Latin letters, with digits 0-9 (ADR 0037) and a name's punctuation.
  - The answer goes into `name_en_auto`, with the Arabic name it translated in `name_en_auto_source`. It is written only while the product still has that Arabic name and no staff English name.
  - A translation of an older name is never shown, and renaming a product clears it.
- **A failure shows the saved name.** When the service is down, unconfigured or refuses the request, the job logs a warning and keeps nothing. It is retried in two ways:
  - `php artisan products:translate-names` queues every Arabic name that is still untranslated. The scheduler runs it hourly while the service is configured, so it also queues the existing products after a deploy.
  - The next change to either name queues it again, even while an older translation is running.
- **An answer that is not a name is not asked again.** The model translates at temperature 0, so asking again would cost another call for the same answer. `name_en_auto_failed_source` records the Arabic name, and the product is skipped until its name changes.
- **No translation for names without Arabic letters.** The demo catalog's names are already English («Mosaic Mirror»). The owner keeps them as they are, because the demo products will be deleted later.
- **A queue worker is required.** `npm run dev` runs one, but no scheduler: run `php artisan products:translate-names` by hand there, or `php artisan schedule:work`. Without `CHATBOT_URL`, nothing is queued. The E2E stacks run no worker, so their English interface shows the saved name of a product with no English name.

## Consequences

- A line whose product was deleted keeps only the Arabic name it was sent with (`product_name`), so the English interface shows that Arabic name.
- The request flow and the shop grid (`/shop`, #336) show `english_name` in English and fall back to `name` when it is missing.
- The staff page «توليد المشهد التسويقي» (spec #337) shows `english_name` too, in its catalog window and preview. The admin product list (`GET /api/admin/products`) and the online manager's product list (`GET /api/online-manager/products`) carry it for that page.
- The English QR label prints the product's and the category's English names for every staff role, and the saved Arabic name where there is none (#375). The three staff product lists, the branch manager's (`GET /api/store-manager/products`) included, carry `english_name` and `category_english_name` for it. The Arabic label prints the Arabic names. The window before printing shows the name its label prints (the owner, 2026-12-23).
- The people responsible for publishing a card can set both names in the same decision. Branch requests continue to omit the English name.

## Alternatives rejected

- **Laravel calls the model provider directly.** Laravel would need its own copy of the Gemini key. That copy is one more secret to set by hand and for `npm run doctor` to check. The chatbot service already holds the key and an OpenAI-compatible client.
- **Translate during the save, or when a page asks for the name.** Either request would wait for the model, against #227.
- **One English column for both the staff name and the translation.** The edit window would then show a machine translation as if staff wrote it. A rename would also leave a stale translation that nothing could tell apart.
- **Rename the demo catalog to the rule.** The owner first decided to rename it, then withdrew that decision because the demo products will be deleted.

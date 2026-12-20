# Staff orders

[Approved screens and decisions](https://github.com/ASalloum1/Damascene-Art/issues/272#issuecomment-7747698953) · [port source at d247742b](https://github.com/ASalloum1/Damascene-Art/tree/d247742b/frontend/shared/staff-orders) · [scope of #249](https://github.com/ASalloum1/Damascene-Art/issues/249#issuecomment-7714952414)

| Surface | Desk variant | Orders role | Page data |
| --- | --- | --- | --- |
| Admin, all orders | B | admin | orders, plus `kit.getOrder(id, { signal })` resolving to `{ order }` |
| Admin warehouse and branch fulfilment | D | task | tasks, one per allocation |
| Online orders | G | online | orders with items and allocations |
| Branch and online returns | D | no Orders child | Return pages consume `useDesk()` directly |

## Page contract

- `Desk({ query, change, kit, tabs, variant, children })` runs under the app's auth preferences provider. Pass the shell's navigation options and filter callback. A null value clears a query key. Set the variant from the page and active tab, never from a URL parameter. Optional tabs are arrays of `[id, Arabic, English]`. Supply the app's HubTabs CSS module as `kit.tabs` when using tabs.
- `kit` provides the app's `Button`, `money(amount)`, `date(timestamp)`, `showToast({ type, message })`, catalog `products`, and the admin detail loader above. `useDesk()` exposes these plus the catalog map, `t(ar, en)`, `english`, `theme`, `dark`, query, change, variant, activeTab, setTabCount, lightbox, openPhoto and closePhoto.
- `Resource({ loading, error, retry, children })` renders live load state or children. `State({ loading, error, retry, empty })` also accepts an empty message. `Dialog({ title, label, close, className, headerEnd, backLabel, children })` takes a text label when the title is JSX. Show one dialog at a time.
- `Orders({ records, role, request, refresh, notify, titleInHeader })` receives the full list and a refresh callback. Set titleInHeader for both manager lists. The admin list alone defaults to today. Pass `notify` for operation failures on both task lists and online orders. `request(action, ...args)` resolves on success and rejects on failure. Task actions are handoffFulfillmentTask, reportFulfillmentShortage and sendFulfillmentMessage. Online actions are receiveOrderAllocation, replaceOrderAllocation, sendFulfillmentMessage, shipOrder and cancelOrder. Use the store API argument order. The admin adapter maps the task names to its warehouse methods.
- Both admin order responses need `wrapping_fee` including explicit zero. Online already supplies it. The displayed amount excludes shipping and uses `item_total` or `subtotal - discount`, plus that fee. Missing fees leave the amount unavailable. Task rows need the order's saved `unit_price` for their quantity. Never infer it from today's catalog.
- Both returns pages must import `orders.css` and `refusals.css` alongside the app's `receipt.css` even on direct entry. The latter shared file retains only D returns styles. The `refused` CSS tone is also used for damaged items and rejected return requests. Courier parcels, delivery outcomes and refusal counts belong to #297.

## Child components

- B uses `DateFilter({ query, onFilter, defaultMode })` for day, month and range changes. D uses `Queue({ rows, role, selected, select, close, details })`. G uses `VariantG({ rows, selected, select, close, details, sort, sortBy })`. Both take a selected row, a row selection callback, a close callback and a detail renderer. G sorts by amount or date.
- `OrderDetails({ row, role, run, pending, openCustomer })` renders B, D and G details. `Customer({ order, open })` opens the profile from B or G. `PieceRoute({ piece })` and `PieceActions({ piece, order, run, pending })` take a task or allocation. Supply the parent order only for online actions. `run(action, ...args)` resolves to a success boolean.
- `ProductLine({ item, children })` and `ProductPhoto({ item })` use product_name or name, product_id and image or product_image. Photos can fall back to the catalog. Supply quantity, unit_price and/or line_total (admin price is a line total). Children replace the quantity caption. For returns, supply any price to display on the item.
- Online returns use `BranchReceivablesButton` from `../DailyWorkbench.jsx`. Pass language, theme, icons including **ChevronDown**, Send and X, and receivables mapped from online settlements. Map branch id/name to store_id/store_name and keep receivable_amount, available_amount, in_transit_amount and under_review_amount. `onSendSettlement(branchStoreId, amount)` must reuse the operation key on retry, notify on failure and reject to keep the popup open.

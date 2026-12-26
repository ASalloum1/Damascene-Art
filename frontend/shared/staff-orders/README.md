# Staff orders

[Approved screens and decisions](https://github.com/ASalloum1/Damascene-Art/issues/272#issuecomment-7747698953) · [port source at d247742b](https://github.com/ASalloum1/Damascene-Art/tree/d247742b/frontend/shared/staff-orders) · [scope of #249](https://github.com/ASalloum1/Damascene-Art/issues/249#issuecomment-7714952414)

| Surface | Desk variant | Orders role | Page data |
| --- | --- | --- | --- |
| Admin, all orders | B | admin | orders, plus `kit.getOrder(id, { signal })` resolving to `{ order }` with its `journey` |
| Admin warehouse and branch fulfilment | D | task | tasks, one per allocation |
| Online orders | G | online | orders with items and allocations, and `journey` on the opened one |
| Branch and online returns | D | no Orders child | Return pages consume `useDesk()` directly |

## Page contract

- `Desk({ query, change, kit, tabs, variant, children })` runs under the app's auth preferences provider. Pass the shell's navigation options and filter callback. A null value clears a query key. Set the variant from the page and active tab, never from a URL parameter. Optional tabs are arrays of `[id, Arabic, English]`.
- `kit` provides the app's `Button`, `money(amount)`, `date(timestamp)`, `showToast({ type, message })`, catalog `products`, and the admin detail loader above. `useDesk()` exposes these plus the catalog map, `t(ar, en)`, `english`, `theme`, `dark`, query, change, variant, activeTab, setTabCount, lightbox, openPhoto and closePhoto.
- `Resource({ loading, error, retry, children })` renders live load state or children. `State({ loading, error, retry, empty })` also accepts an empty message. `Dialog({ title, label, close, className, headerEnd, backLabel, children })` takes a text label when the title is JSX. Show one dialog at a time.
- `Orders({ records, role, request, refresh, notify, titleInHeader })` receives the full list and a refresh callback. Set titleInHeader for both manager lists. The admin list alone defaults to today; typed text searches every day until a period is chosen (#404). Pass `notify` for operation failures on both task lists and online orders. `request(action, ...args)` resolves on success and rejects on failure. Task actions are handoffFulfillmentTask, reportFulfillmentShortage and sendFulfillmentMessage. Online actions are receiveOrderAllocation, replaceOrderAllocation, sendFulfillmentMessage, shipOrder(orderId, price), cancelOrder, deliverOrder(orderId) and refuseOrder(orderId, { reason, destination_store_id, note }). Use the store API argument order. The admin task adapter maps the task names to its warehouse methods. The admin all-orders adapter (`OrdersManagement.jsx`) maps deliverOrder to `updateOrderStatus(id, 'completed')` and rejects any other action.
- Both admin order responses need `wrapping_fee` including explicit zero. Online already supplies it. The displayed amount excludes shipping and uses `item_total` or `subtotal - discount`, plus that fee. Missing fees leave the amount unavailable. Task rows need the order's saved `unit_price` for their quantity. Never infer it from today's catalog.
- Both returns pages must import `orders.css` and `refusals.css` alongside the app's `receipt.css` even on direct entry. The latter shared file retains only D returns styles. The `refused` CSS tone is also used for damaged items and rejected return requests. Courier parcels and refusal counts belong to #297 (#302, #303) and go into `Refusals.jsx`.

## An opened order (#404)

- It stands beside its list in `OrderSheet` (a `Dialog` with `sheet`), full screen on a phone. The list keeps its filter and its place, `?open=` keeps the order, Back closes it, ‹ › and the keys K and J go to its neighbours. `?variant=window` shows it as before #404 (B in a window, G in place of the list) while the owner compares the two; `useDesk().windowed` tells which. It is not the desk's own `variant`.
- `Turn` says whose turn it is, from `turnOf(t, order, role)`. `Journey` draws the server's `journey` steps (`App\Support\OrderJourney`) and what is still to come, from `journeySteps`. A step without a date or a person says only what is known; never invent one.
- A list reads an order in preparation by its pieces: `stateOf(row)`, the same under every filter. `foundFor(row, filter)` names what a filter found the row for when that is another state, and the row says it beside its own. The admin's items carry `pieces` (read only), the online manager's `allocations` (with actions).
- Tasks stand in the order they are worked (`inTurn`): the waiting ones first, the oldest on top. A task stays open after its hand-over; «التالي» takes the place and the focus of the pressed button.

## Child components

- B uses `DateFilter({ query, onFilter, defaultMode })` for day, month and range changes. D uses `Queue({ rows, all, selected, select, close, details })`; its detail renderer also gets the next waiting task. G uses `VariantG({ rows, selected, select, sort, sortBy })` and sorts by amount or date. The cells that B and G share are in `OrderCells.jsx`.
- `OrderDetails({ row, role, run, pending, openCustomer, next })` renders B, D and G details. `Customer({ order, open })` opens the profile from B or G. `PieceRoute({ piece })` and `PieceActions({ piece, order, run, pending })` take a task or allocation. Supply the parent order only for online actions. `run(action, ...args)` resolves to a success boolean.
- `Delivery({ order, run, pending })` (`Refusals.jsx`, #297) ends a shipped parcel: «تم التسليم» when `order.can_deliver`, «رفض عند الاستلام» when `order.can_refuse` (online only), and a read-only result once `delivered_at` or `refusal` is set. `?open=refuse` selects the first shipped order and opens the refusal form. `Reason({ parcel })` draws a refusal's reason, destination and note. B mounts `Delivery` below the order; G mounts it in the aside before the shipping block. The admin window refetches its order when the list row's status, `updated_at`, refusal receipt or returned ordinals change.
- `ProductLine({ item, children })` and `ProductPhoto({ item })` use product_name or name, product_id and image or product_image. Photos can fall back to the catalog. Supply quantity, unit_price and/or line_total (admin price is a line total). Children replace the quantity caption. For returns, supply any price to display on the item.
- Online returns use `BranchReceivablesButton` from `../WorkbenchPopups.jsx`. Pass language, theme and receivables mapped from online settlements. Map branch id/name to store_id/store_name and keep receivable_amount, available_amount, in_transit_amount and under_review_amount. `onSendSettlement(branchStoreId, amount)` must reuse the operation key on retry, notify on failure and reject to keep the popup open.

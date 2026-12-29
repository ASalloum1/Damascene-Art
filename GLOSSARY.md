# Damascene Art

## Catalog

**Category**

A named group of related **Products** for the whole catalog, such as copperware: every branch and the online store share it, and a **Product** belongs to at most one. A category is shown or hidden; a hidden one hides itself and its **Products** from customers, not from branch sales. The Arabic interface calls it التصنيف.
_Avoid_: الصنف (the old name of a **Product**), branch category

**Category status**

Whether customers see a **Category**: shown or hidden. A hidden category and its **Products** leave the online store until it is shown again; saved wishlists, cart lines and online stock choices stay for its return, and branches still sell its **Products**. Deleting a hidden category leaves its **Products** hidden from customers, wherever they move. The Arabic interface calls the states ظاهر and مخفي; the API and the database say active and inactive.
_Avoid_: Active, inactive, disabled, archived, مفعّل and موقف (they stay the words for users, branches and coupons)

**Uncategorized**

The **Products** that belong to no **Category**. It is not a **Category**: staff cannot rename, delete or reorder it, no **Category** may take its name, and customers never see it as one, only its **Products** among all products. The Arabic interface calls it غير مصنف.
_Avoid_: Default category, Other

**Product**

One sellable design with its own name and specifications, such as a 28 cm round copper tray in the copperware **Category**. Three matching trays are three units of the same product. The Arabic interface calls it المنتج.
_Avoid_: الصنف

**English name**

The name a **Product** shows in the English interface: the one staff wrote, or else a translation of its Arabic name. Without either, the English interface shows the Arabic name. Admin or the online manager can enter it when creating or editing a card, including when approving a new branch product. The Arabic interface calls it الاسم بالإنجليزية.
_Avoid_: Translated name

**Similar products**

Up to four other in-stock **Products** shown on a product page: first those whose photos look most like this one, then others from the same **Category** (a **Product** in none skips this step), then others close in price. The Arabic interface calls them منتجات مشابهة.
_Avoid_: Related products, recommendations

## Ordering

**Customer**

A person who browses or buys, on the site or in a branch. The Arabic interface, emails and the assistant say العميل.
_Avoid_: الزبون

**Cart**

A customer's selection of products and quantities for a potential order. Items in a cart remain available to other customers. It has one line for each **Product**: adding a product again raises its quantity.

**Recipient** (المستلم)

The person an online order goes to, named on the order with their phone and address. Often the **Customer**, but not always: a gift goes to somebody else, and the customer's account stays as it was.

**Max quantity per order** (أقصى كمية بالطلب)

The most units of a **Product** allowed in one online order, counting all its **Cart** lines together. Only admins and online managers can set a lower product limit than the global one, and in-store (POS) sales have no per-order limit.

**Effective maximum**

The **Max quantity per order** a customer can select for an in-stock product. It falls to 1 when exactly one unit is available online. At the maximum or after a limit refusal, the customer can contact the store for larger quantities.

**Stock refusal**

The requested quantity exceeds **Available online stock**. The customer can reduce the quantity or contact the store. A refusal reveals no stock count and offers no wholesale request.

**Order confirmation**

The point at which the customer secures all the requested quantities together and those quantities leave available stock.

**Order invoice**

The email a customer gets after confirming an online order: what they bought and at what price, the **Order total**, where it goes and how it is paid. It repeats what was accepted at **Order confirmation**, in the language the customer used then, so a second copy says the same. Custom orders, wholesale requests and in-store sales have none. The Arabic interface calls it فاتورة الطلب.
_Avoid_: Receipt, vendor invoice, confirmation email

**Agreed shipping price**

The amount in US dollars the online manager agrees with the courier when shipping an online order. The customer pays the courier separately from the price of the products. On a **Refused delivery**, the customer owes only the courier charge if there is no defect and owes nothing if there is a defect.

**Order total**

The price of an online order's products after any coupon, as accepted at checkout. For orders placed under the shipping policy it excludes shipping; older orders also include the fees saved with them.
_Avoid_: Grand total

**Grand total**

The **Order total** plus the **Agreed shipping price**, shown to the customer once the order ships as the amount handed over on delivery. A **Refused delivery** has no combined amount to hand over. The store never collects or stores the grand total.
_Avoid_: Order total, amount due

**Available stock**

The quantity that can still be sold or held for a confirmed outgoing shipment. For location-managed stock, this is physical stock minus reserved stock. A transfer awaiting shipment does not reduce available stock.

**Transfer planning capacity**

The available stock at a location minus quantities on outgoing transfers awaiting shipment. It prevents planning the same stock for multiple transfers, but it is not a reservation: sales may consume that stock until shipment confirmation rechecks availability and reserves it.

**Cancellation**

The reversal of a confirmed order before shipment. The online store manager handles this reversal for online orders. The location holding the goods determines where they become available. A shipped order the customer refuses at the door is a **Refused delivery**, not a cancellation.

**Refused delivery** («مرفوض عند الاستلام»)

A shipped online order whose customer refuses the whole parcel at the door, for a defect or for no defect. The parcel goes back to the **Online store** or a branch, which receives it and inspects each unit. It is not a sale, a **Cancellation** or a **Customer return**, and it is not a **Received order**.
_Avoid_: Cancelled after shipping, returned at the door, failed delivery

**Customer return**

The handover of items received from an online order. Any store can receive and inspect them, regardless of which store supplied the order.

**Return inspection**

The store's assessment of received items from a shipped order. The sellable quantity is the number of received items fit to offer for sale again.

**Return request**

An optional customer-submitted intent to return selected purchased units. It records reasons and follow-up but does not receive stock or move money.

**Return visit**

A branch's record of the units the customer physically presents for inspection. Its draft has no stock or cash effect; confirmation records accepted units and actual payout.

**Return promise**

A follow-up for one purchased unit the customer will bring later. Its condition is unknown until a branch receives and inspects it. It remains eligible for receipt at any branch and creates no current stock or payout.

**Refundable unit value**

The saved portion of the order's net merchandise amount allocated to one purchased unit. It preserves coupon effects and does not change with catalog prices.

**Coupon**

A code that takes a fixed amount or a percentage off an online order or a walk-in sale. Staff can switch it off without deleting it.

**Coupon audience**

Who may use a **Coupon**. A public code (عام) can include walk-in sales. A private code (خاص) belongs to one named customer.

**VIP coupon**

A **Coupon** whose audience is one named customer. Nobody else can use its code. The interface calls it كوبون VIP or خاص.
_Avoid_: Special coupon

## Custom and wholesale requests

**Branch submission**

A **Custom order** or **Wholesale request** a branch manager submits on behalf of a walk-in customer. The admin alone decides and executes it. The submitting branch follows the decision and the admin's note about who has contacted the customer (planned intake flow, ADR 0035).

**Custom order**

A signed-in customer's request for **Products** made to their wishes: catalog products or ones they describe under «أخرى», with quantities, an approximate budget and an optional reference photo, which can be a **Wish picture**. The interface calls it طلب مخصص.
_Avoid_: Special order, طلب خاص

**Wish picture** (صورة المنتج كما تريده)

An approximate picture of one catalog product as the customer wishes it, such as with a name on it, made by AI from the product's own photo and the customer's words. It goes with a **Custom order** as its reference photo. The words of the request are what counts, never the picture: a name on it can be misspelled, and it promises neither that the product can be made nor its price.
_Avoid_: Design, preview, تصميم

**Wholesale request** (طلب جملة)

A signed-in customer's request for quantities of **Products** on behalf of a business or organisation, with its details and delivery information. Individuals ordering for themselves are excluded.
_Avoid_: Bulk order

**Restoration request** (طلب ترميم)

A signed-in customer's request that the store restore their own broken box. It comes from a **Restoration**, with or without a **Proposed restoration**, or from a photo with the **Damaged area** painted on it or described in words. It has no products and no budget. It is handled as a **Custom order** and counted with them, and it keeps its own copies of the pictures.
_Avoid_: **Restoration** (the customer's own attempt on the page), طلب مخصص for one of these

**Follow-up stage**

Where a **Custom order** or **Wholesale request** stands before the admin decides: جديد، قيد المعالجة، تم الرد (a general answer, such as about sizes)، بانتظار التسعير (the team owes a **Quote**)، بانتظار موافقة العميل (the **Quote** was sent). It moves by itself with what the admin and the customer do, never by hand. The customer sees every follow-up stage as وصلنا طلبك.
_Avoid_: بانتظار موافقة العميل على السعر (the old, longer name)

**Whose turn**

The question the requests board answers, in three columns: بانتظارنا (new, or the store is talking and pricing), بانتظار العميل (a **Quote** waits for the customer's answer) and قيد التنفيذ (an **Accepted request** being made, shipped and delivered). The interface calls it «لمن الدور الآن؟».
_Avoid_: Stage column, pipeline

**Quote**

The price the admin sends the customer in the request's messages before acceptance. The customer agrees to it in the conversation; it becomes the **Agreed price** only when the admin accepts the request. The interface calls the action «أرسل السعر للعميل».
_Avoid_: **Agreed price** (set only at acceptance), offer

**Agreed price**

The price in US dollars the admin and the customer settled on for a **Custom order** or **Wholesale request**. The admin cannot accept a request without one.
_Avoid_: Budget (the customer's approximate figure when sending)

**Accepted request**

A **Custom order** or **Wholesale request** the admin accepted at its **Agreed price**. It stays that request, never a **Cart**, and the admin takes it through the execution stages قيد التجهيز، تم الشحن، تم التسليم, one at a time. It has no **Customer return** after delivery.

**Rejected request**

A **Custom order** or **Wholesale request** the store declined to make, with an optional reason. The interface calls it مرفوض.

**Closed request**

A **Custom order** or **Wholesale request** that ended before acceptance because the inquiry ran its course or the customer chose not to go on, with an optional note. The interface calls it مغلق.
_Avoid_: Rejected request (the store did not decline it)

**Cancelled request**

An **Accepted request** the admin stopped before delivery. It keeps its **Agreed price**. The interface calls it ملغي.
_Avoid_: **Cancellation** (an online order's reversal by the online manager)

**Collected amount**

The US dollars the store actually received for an **Accepted request**, which the admin records on delivery (تم التسليم); its date is the delivery date. It starts as the **Agreed price** and may differ from it, and it is not yet a **Treasury movement**. The interface calls it المبلغ المحصّل, and the log's row قُبض المبلغ.
_Avoid_: Payment, **Agreed price** (the price settled before acceptance)

**Awaiting collection**

The **Agreed prices** of every **Accepted request** not yet delivered and not cancelled, as of today: one figure that belongs to no week or month. The interface calls it بانتظار القبض.
_Avoid_: Outstanding balance, receivables

## Mosaic restoration

**Restoration** (محاولة ترميم)

One attempt to show a customer how their own damaged mosaic box could look when it is restored: their photo, the **Damaged area**, and a **Proposed restoration** if one came out. It belongs to the customer alone, who can delete it; the store sees its pictures only when the customer sends them in a **Restoration request**. It is not an order, and nobody has touched the box.
_Avoid_: طلب ترميم, Restoration request (that is what a customer sends to the store)

**Damaged area** (مكان الكسر)

The place on the photo that the customer painted as broken or missing. It is kept beside the photo and never drawn into it.
_Avoid_: Mask (the file), crack, hole

**Proposed restoration** (التصوّر المقترح)

The picture of the box with its pattern continued over the **Damaged area**. It is a proposal: the restored box can look different, so a customer never reads it as a finished result or a promise.
_Avoid_: Result, النتيجة, الصورة بعد الترميم

**Waiting line** (الدور)

The order in which the **Restorations** of all customers are prepared: one at a time, the earliest first. A picture that gets its corners, or is repeated, goes to the end.
_Avoid_: Queue (the application's background jobs), طابور

## Reviews

**Product review**

A customer's stars and optional text about one **Product**, allowed only after they received an order containing it. Each customer has one per product; sending it again edits it and returns it to moderation (ADR 0031). The Arabic interface calls it تقييم المنتج.

**Store rating**

A customer's stars and optional line about the store's service for one received order. Public store ratings appear in the **Home testimonials**.
_Avoid_: General review, تقييم عام

**Received order**

An order that was delivered, including one later returned. A **Refused delivery** was never received. Only a received order allows a **Product review** or a **Store rating**, and only a delivered one a **Return request**.

**Hidden review**

A review staff withheld for one of the listed reasons: abuse, personal data, off-topic, spam or fake. Its text is kept unchanged. The interface calls it مخفي.
_Avoid_: Rejected review (the stored status is `rejected`)

**Auto-published review**

A review that nobody hid within 7 days of its submission, so it became public without a staff decision.

**Public reply**

The store's answer to a review, public along with the review. A customer's later edit does not remove it. A hidden review takes none; one written before the review was hidden stays, seen by staff only, who may remove it but not change it until the review is published again. In Arabic: الرد العلني.
_Avoid_: Reply, unqualified (staff can also email the customer a private reply, which is not public)

**Moderation log**

The history of what happened to one review: each hide, publish, automatic publication after 7 days, return to moderation, customer edit and public reply added, changed or removed, with who did it, when and why. In Arabic: سجل الإشراف.
_Avoid_: Audit trail

**Home testimonials**

The home page section «آراء عملائنا» ("What our customers say") that shows the newest public **Store ratings** with text, whatever their stars. It is the only public place for store ratings.
_Avoid_: أصداء الرضا (the section's former title), featured reviews

## Inventory

**Central warehouse**

The admin-managed location that holds goods for distribution to stores and can receive goods back from stores.

**Store stock**

The quantities of each product held by a particular store. A store manager manages their own store's stock.

**Physical stock**

The quantity still recorded at a location before subtracting outgoing transfer holds. A confirmed shipment remains physical stock at its source until the recipient confirms the counted receipt.

**Reserved stock**

The portion of physical stock held for confirmed outgoing transfers, and for pieces of an order that the place reported missing. It cannot be sold or reserved again while the transfer is in transit or its shortage is under verification.

**Shared product card**

The product's common name, image, description, price, and category information, independent of stock at any one location.

**Product code**

The human-readable product identifier, DA- followed by the product number padded to at least three digits (DA-005). The product's QR code carries the same number as QR-DA-005; both name the same product.

**Product request**

A location-specific request to add incoming stock, propose a shared product card, or change an existing card. A pending request changes neither shared product information nor location stock until a reviewer decides it.

**طلب تعبئة** (Restock request)

A branch or **Online manager** asks the **Stores Manager** to supply one or more catalog **Products** to their own store. Any catalog product is eligible, even if the store has never held it.

**Stock transfer**

A movement of a specified product quantity from one named location to another. The sender confirms shipment, then the recipient records the actual count. A partial count leaves the remainder reserved for follow-up. When fewer pieces of a customer's order arrive at the online store than were handed over, the missing ones are followed up as a stock transfer too, and so are those that a branch or the warehouse cannot find for an order, though they were never sent.

**تراجع عن التسليم** (Undo of a hand-over)

A branch or the warehouse takes back its confirmation that an order's pieces went to the online store. Possible until the online store has confirmed the receipt.
_Avoid_: إلغاء التسليم, which sounds like cancelling the order

**Online store**

The named store that holds its own stock, offers eligible stock from other locations, and assembles and ships online orders.

**Online manager**

The staff role assigned to the Online store (مدير متجر إلكتروني). It manages which locations and product/location pairs can supply online sales, but cannot manage a physical store or grant warehouse stock.

**Online sales source**

A physical store or the central warehouse whose stock the online store may offer when the source is enabled and the product is visible from that source.

**Product source choice**

The saved visibility setting for one product at one online sales source. Disabling a source globally does not remove these product-specific choices.

**Warehouse allowance**

The quantity of a warehouse product the admin currently offers for online sale. Also called the warehouse grant. Units already sold online no longer count, also those that the warehouse then cannot find, until they are back in its stock. It never exceeds the stock available in the warehouse. It does not move or reserve stock: it is a quantity that may be offered online while the goods can still be sold or transferred elsewhere, and online availability falls with warehouse stock. The online manager sees the allowance, never the warehouse's physical stock.

**Available online stock**

The online store's own stock plus the stock of enabled, product-visible sources. Warehouse stock contributes only up to the allowance remaining for online sale. Customers learn whether a product and their requested quantity are available. The balance stays private except for the single-unit **Effective maximum**.

**Currently unavailable** (غير متوفر حالياً)

A product customers can see whose **Available online stock** is zero: its category is shown and it is not hidden online. The shop lists it only on request and never with a price. Its page offers a custom order for one like it.
_Avoid_: Hidden product, deleted product

**Damaged inventory**

The shared count of damaged goods across stores, excluded from available stock until repaired, inspected and released by the receiving manager.

**Damaged unit amount**

The price recorded for one damaged piece. A returned piece carries its gross purchase price. A piece damaged in a store carries its selling price when staff recorded the damage.

## Catalog imagery

**Product image gallery**

The ordered set of images presented for one shared product card, with one image designated as primary.

**Primary product image**

The gallery image used as the product card's default image and shown first in the customer gallery.

## Treasury

**Business day**

The calendar day in Damascus, from midnight up to the next midnight, shared by every branch, the online store and management. A sale at 00:30 belongs to the new day. A new order number includes the business day when the order was placed. An existing order keeps its saved number.

**Treasury movement**

A signed cash record tied to one treasury account and the event that received or paid it. Receipts increase that account's recorded cash; payments reduce it.

**Treasury balance**

An account's net recorded cash after its treasury movements.

**Management treasury**

The central Admin-owned cash account, separate from Store records. Its recorded cash comes from received store cash and direct cash deposits, less management spending and cash funded to stores.

**Treasury withdrawal**

A transfer of received cash from a physical store treasury or the online store's cash-on-delivery balance to the management treasury. The source debit and management receipt are paired signed movements; a cash count remains a separate audit record and does not reconcile a difference.

**Management treasury spending**

Cash paid directly from the management treasury for salaries, owner withdrawals, administration expenses, or another stated purpose.

**Management treasury deposit**

Cash received directly into the management treasury with a note describing the deposit.

**Site cash funding**

A transfer of cash from the management treasury to a physical store or the online store's cash-on-delivery treasury. The management debit and store credit are paired movements. The Arabic UI names the movement "تغذية من خزينة الإدارة" and the Admin action "تغذية متجر" (owner decision on spec #132, amending #99).
_Avoid_: Store treasury funding, float transfer, تحويل عهدة, تمويل

**Treasury cash count**

An actor's timestamped observation of the cash physically counted at a site, saved beside the calculated treasury balance for comparison. A count is an audit record and does not change the treasury balance; only a **Treasury variance adjustment** closes its difference. The count starts empty: the calculated balance is shown beside it, never filled in as the count. A count that found the till right stays right when money moves after it: it is «مطابق وقت العدّ» (Matched when counted), and what moved since stands beside it. A count that was short or over keeps its difference, «فرق».

**Latest cash count**

The most recent **Treasury cash count** at a site. Only it can be closed by a **Treasury variance adjustment**, and it stays eligible after that adjustment is reversed until a newer count replaces it.
_Avoid_: Current count, valid count

**Treasury variance adjustment**

A reasoned, Admin-recorded change to a site's treasury balance that closes the difference between the **Latest cash count** and the calculated balance. A count has at most one adjustment in effect. The Arabic UI names the movement "تسوية فرق جرد" and the Admin action "تسوية الفرق".
_Avoid_: Variance settlement, count correction

**Treasury movement reversal**

A reasoned record that cancels one posted treasury operation by posting the opposite of each of its movements. The original stays in history marked as reversed, and an operation can be reversed only once.
_Avoid_: Deletion, void, undo

**Branch return receivable**

The total actual cash paid by branches for confirmed online returns, before branch settlements. Confirmed return payouts are the source accruals; zero-payout receipts add none.

**In-store sale**

A confirmed sale made at a physical store, where the agreed invoice total is collected there and the sold quantities leave that store's available stock.

**In-store sale return**
The selling branch’s inspection of individual pieces from an **In-store sale** through the end of the third **Business day** after the sale day, recording the decision and cash refunded for each piece. The Arabic interface calls it إرجاع بيع الفرع.

## Store accounting

**السجل اليومي** (Daily log)

A record of a location’s activity on one business day, with sales and returns together and separate groups for operating expenses, transfers between locations, stock intake, and custom and wholesale requests. Supplying an online order does not make it an in-store sale at the supplying branch.

On receipt, a **Refused delivery** appears as «طرد مرفوض» alongside sales and returns at the receiving location, with no sale or refund amount. The receiver records how much the location paid the courier, including zero. A positive payment counts once as a transport expense linked to the order. The parcel shows the latest corrected amount. A correction to zero voids the expense and reverses the debit. A new payment corrected from zero counts on the correction day.

**Vendor**

A merchant that supplies goods to one or more stores.
_Avoid_: Supplier, merchant

**Vendor invoice**

A record of goods received from a vendor and the amount owed by the store that received them.
_Avoid_: Purchase order, bill

**Vendor payment**

Cash a store pays to a vendor against a vendor invoice. One invoice may have multiple payments. A payment may exceed the amount still owed, as a tip for example, only with a written reason.

**Invoice discount**

A stated reduction to the amount owed on a vendor invoice, never larger than what is still owed. It changes the outstanding amount without recording a cash payment.

**Store expense**

Cash a store pays for operating purchases that are not recorded against a vendor invoice.

## Review analysis

**Emotion analysis**

The automatic reading of which emotions the text of a **Product review** or a **Store rating** expresses, from a list the server keeps: today joy, sadness, anger, fear, disgust and surprise. A text with none of them is neutral, and one text may express several. Only the Admin and the **Online manager** see it; customers and store managers never do. The Arabic interface calls it تحليل المشاعر.
_Avoid_: Sentiment analysis (it names positive or negative polarity, which this is not)

**Review that needs follow-up**

A review whose **Emotion analysis** found an emotion that calls for a team member to contact the customer: today anger, disgust or sadness, whatever its stars. The interface calls it تحتاج متابعة.
_Avoid_: Negative review, low rating (stars do not decide it)

**Pending analysis**

A review with text that is saved and readable but has no **Emotion analysis** result yet, because the analyser has not answered. It never changes the review's moderation status. The interface calls it بانتظار التحليل.
_Avoid_: Unanalysed review, failed analysis

**Rating without text**

A **Product review** or **Store rating** with stars and no text. It has nothing to analyse, and no emotion is read from its stars. The interface calls it تقييم بلا نص.
_Avoid_: Empty review

## In-store sales

**Paired phone**

An employee phone authorized to scan product labels and enter or remove a coupon code on a branch invoice. Only the manager can confirm the sale. It keeps its pairing while offline. The manager can change its short label independently of the automatically reported device name.

**Connected phone**

A **Paired phone** that has recently reported its presence. The POS badge counts connected phones even while the laptop is temporarily unable to accept scans.

## Branches

**Branch**

A physical store that customers can visit and buy from in person. The **Online store** and the **Central warehouse** are stores but not branches. The Arabic interface calls it الفرع.
_Avoid_: shop, outlet, showroom

**Disabled branch**

A **Branch** temporarily closed to sales, new stock transfers, stand-alone **Store expenses** and new **Product requests**. Its **Store manager** keeps their account and can finish work already under way.

**Opening hours**

The time a **Branch** opens and the time it closes, the same on every day it works, plus its weekly days off, on the Damascus clock. A branch is open now when today is not a day off and the current Damascus time falls between the two. The Arabic interface calls them ساعات الدوام.
_Avoid_: working hours, business hours (the **Business day** is a different idea)

## Customer accounts

**Account activation**

The step that opens a new customer account: the customer opens the link sent to their email, which proves the address is theirs. Choosing a new password through an emailed link proves it too. Until then the account cannot sign in. Google proves it for the addresses it manages itself, such as Gmail: pressing «الدخول عبر Google» activates such an account at once. Staff accounts and customers an Admin creates need no activation. The Arabic interface calls it تفعيل الحساب.
_Avoid_: Email verification, confirmation, توثيق الحساب

**Waiting email**

The new email a customer saved for their account and has not confirmed yet. The account keeps its current email, for sign-in and for every message, until the customer opens the link sent to the waiting one. The Arabic interface says البريد الجديد, بانتظار التأكيد.
_Avoid_: Unverified email, temporary email

**Linked Google account**

The one Google account that opens a customer's account through «الدخول عبر Google». Signing in with it links it, and the site knows it again by the number that Google gives it, not by its email. Google vouches for an email that it manages itself, such as a Gmail address. For any other one the customer proves once that the account is theirs, with the activation link or the account's password, and after a new password once more. The Arabic interface says حساب Google المربوط.
_Avoid_: Google user, social login, connected account

## Staff roles

**Store manager**

The staff role eligible to manage one physical branch at a time (مدير متجر). A store manager can have no branch, and a disabled account can remain a branch's assigned manager.

**Stores Manager**

The Admin role: the staff member who runs every store, the warehouse and the management treasury. The Arabic interface calls it مدير المتاجر (owner decision on #243).
_Avoid_: مسؤول النظام, system administrator

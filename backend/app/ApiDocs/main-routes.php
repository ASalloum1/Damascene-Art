<?php

/*
 * The main routes, in the order in which one order, one sale and their returns pass through them, and
 * what each of them does. Their example answers are in main-route-examples.json: MainRoutesTest walks
 * the same way through the server and writes them.
 */

return [
    // Signing in and choosing
    'POST api/customers/login' => 'Opens the customer’s session on this browser. An account that has not opened its emailed link, or a staff account, is refused here.',
    'GET api/customers/me' => 'Says who is signed in, so the site can restore the session after a reload.',
    'GET api/customers/products' => 'The products that can be bought now, with their category and pictures. Searching, filtering and the sold-out products are in `GET /api/customers/search`.',
    'POST api/customers/products/details' => 'One product for its own page. `max_quantity` is how many one order may take now.',

    // Cart and checkout
    'POST api/customers/product-carts' => 'Puts a product in the cart, and opens a cart when there is none. A cart that nobody changes for some days expires.',
    'POST api/customers/carts/apply-coupon' => 'Puts a coupon on the cart and prices the cart again.',
    'GET api/customers/carts/in-progres' => 'The open cart with today’s prices. When a price changed, `price_review_required` is true and checkout needs the `price_review_token` of the cart the customer saw.',
    'POST api/customers/checkout/quote' => 'Prices the cart for one of the customer’s addresses before the order is placed.',
    'POST api/customers/checkout' => 'Turns the cart into an order. It keeps a copy of each product as it was sold, and sets the quantities aside in the stores that will supply them.',
    'GET api/customers/orders/{cart}' => 'One order of the signed in customer: its products as they were sold, its delivery and how far it has come.',

    // Preparing the order
    'POST api/staff/login' => 'Opens a staff session, separate from a customer’s on the same browser. `type` says which panel it is for.',
    'GET api/staff/me' => 'Says which member of staff is signed in.',
    'GET api/store-manager/order-fulfillment-tasks' => 'What this branch still has to hand over for online orders. The branch does not see who the customer is.',
    'POST api/store-manager/order-fulfillment-tasks/{allocation}/handoff' => 'The branch says that it handed the product over to the online store. The online manager still has to confirm the receipt, and until then `undo-handoff` takes it back.',
    'POST api/online-manager/orders/{order}/allocations/{allocation}/receive' => 'The online manager counted the pieces that a store sent, and gives `quantity` when fewer arrived. The first receipt moves a new order to `processing`.',
    'POST api/online-manager/orders/{order}/ship' => 'Sends the order once every product has been received, with the shipping price agreed with the courier.',
    'POST api/online-manager/orders/{order}/deliver' => 'Records that the customer has the order. The time to return it starts now.',

    // Point of sale
    'POST api/store-manager/pos/draft/lease' => 'Opens the branch’s sale in one browser tab and keeps it open for a few seconds at a time; `lease_expires_at` says until when. Another tab is refused meanwhile.',
    'PUT api/store-manager/pos/draft/line' => 'Sets how many of a product are in the sale; zero takes it out. `revision` protects against an edit on an old copy.',
    'POST api/store-manager/pos/draft/review' => 'Freezes the sale, so the manager confirms exactly what is on the screen.',
    'POST api/store-manager/pos/draft/sale' => 'Confirms the sale: takes the products out of stock and records the cash in the branch’s treasury. The same `confirmation_key` again gives the same sale and never a second one.',

    // Returns at a branch
    'GET api/store-manager/pos/return-sales' => 'The branch’s invoices that can still be returned. With `invoice`, one of them with each piece and the share of the price it was sold for.',
    'POST api/store-manager/pos/returns' => 'Saves what the branch decided for each piece of an invoice. Nothing moves yet, neither products nor cash.',
    'POST api/store-manager/pos/returns/{id}/confirm' => 'Confirms the saved return: puts the accepted pieces back and pays the customer from the branch’s treasury. Again on a confirmed return gives the recorded result.',
    'POST api/customers/orders/{cart}/return-requests' => 'The customer says which pieces of a delivered order they want to return and why. It is only a request: a branch inspects the pieces.',
    'GET api/store-manager/return-orders' => 'Finds an online order by its number for a return at the branch: what was sold, what can still come back and for how much. It does not show who the customer is.',
    'POST api/store-manager/return-visits' => 'Saves the branch’s decision for each piece of an online order. Nothing moves yet, neither products nor cash.',
    'POST api/store-manager/return-visits/{visit}/confirm' => 'Confirms the inspection: puts the accepted pieces in stock or among the damaged ones, and pays the refund and any shipping due from the branch’s treasury.',

    // Reports
    'GET api/admin/daily-log' => 'Everything that happened on one business day in one list: sales, returns, expenses and requests, with the movements of stock.',
    'GET api/admin/treasury' => 'The cash of each site on one day: what it opened with, what came in and went out, and what should be there.',
    'GET api/admin/reports/financial' => 'Sales by channel, refunds, expenses and what the branches and the online store owe each other, for a period of business days.',
];

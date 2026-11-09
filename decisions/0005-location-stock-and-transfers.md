# 0005. Track stock by location and confirm physical receipt of transfers

The central warehouse and each store hold independent quantities. The admin oversees the warehouse and has access to all stores. Each store manager manages the stock at their own store. Warehouse replenishment, store-to-store transfers and transfers back to the warehouse all identify a sender, a destination, and a quantity for each product.

The sender's confirmation creates a pending transfer and reserves the listed quantities. They remain in the sender's stock count but are unavailable for sale or another transfer. The destination receives a notification identifying the transfer and listing the products and quantities. After delivery and a physical count, the receiving store manager (or the admin for a warehouse delivery) confirms receipt. Completing the transfer deducts the reserved quantities from the sender and adds them to the destination together.

Customers can physically return purchased items to any store for both single-store and multi-store orders. The receiving manager checks the product identity and description and decides whether to accept the return. After inspection, the sellable quantities go into the receiving store's stock, even for items originally supplied by a different store. This keeps available stock at the location where the goods can actually be sold.

# 0008. Review shared product changes separately from location stock

Store managers submit incoming goods as a pending product request containing the requester, target location, quantity, and any proposed shared-card details. A reviewer can approve the proposal, link it to an existing shared card, or reject it with a reason; until that decision, neither the catalog nor the location balance changes. The first reviewer to resolve a request wins, and its stock effect is applied once. Admins and Online Managers may also record direct additions, with each role restricted to its authorized locations.

Keep product-card information shared across locations and record quantities in per-location balances; do not create branch-owned copies of catalog cards or use the legacy global product amount for new intake. New proposals may remain uncategorized because intake has no category assignment and existing categories are store-scoped; retain current category metadata and browsing rather than introducing a cross-location category redesign. This preserves one customer-facing card and avoids assigning an arbitrary branch's taxonomy or overwriting approved card details when duplicate items are linked.

The category part of this decision is superseded by [ADR 0043](0043-catalog-wide-categories-stock-location.md): categories are catalog-wide and a product's location comes from its stock.

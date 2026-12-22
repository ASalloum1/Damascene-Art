// Rows for the approved "stock impact by location" table (#86).
const KIND_ORDER = { branch: 0, online: 1, warehouse: 2, warehouse_grant: 2 };

const ordered = (rows) => [...rows].sort((a, b) => (KIND_ORDER[a.kind] ?? 0) - (KIND_ORDER[b.kind] ?? 0) || a.id - b.id);

/** Admin: every location with its physical balance of one product (0 for a new card). */
export function adminLocationRows({ locations = [], balances = [] }, productId) {
  const quantities = new Map(balances
    .filter((balance) => balance.product_id === productId)
    .map((balance) => [balance.store_id, balance.quantity]));
  return ordered(locations.map((location) => ({
    id: location.id,
    name: location.name,
    kind: location.system_key === 'central-warehouse' ? 'warehouse'
      : location.system_key === 'online-store' ? 'online' : 'branch',
    quantity: quantities.get(location.id) ?? 0,
    // A stock row places the product at the location, even at 0 (ADR 0043).
    stocked: quantities.has(location.id),
  })));
}

/** Online manager: rows from /online-manager/location-stock, where the warehouse row is the grant. */
export const onlineLocationRows = ({ locations = [] }) => ordered(locations.map(({ store_id: id, name, kind, quantity }) => ({ id, name, kind, quantity })));

/** Before/after per location when `added` pieces land at `storeId`. */
export function impactRows(rows, storeId, added) {
  return rows.map((row) => ({ ...row, before: row.quantity, after: row.quantity + (row.id === storeId ? added : 0) }));
}

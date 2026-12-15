// #194 only. Never port this module into #249. This module is imported only by
// the development ?variant= routes. Nothing here writes to a staff API or storage.
import { useSyncExternalStore } from 'react';

export const destinations = ['online', 'Damascene Art Downtown', 'Damascene Art Coast'];
const units = ['Mosaic Mirror', 'Mosaic Mirror', 'Copper Tray'];
const seed = [
  { id: 'branch', order_number: 'DA-1042', destination: destinations[1], reason: 'defect', units },
  { id: 'online', order_number: 'DA-1043', destination: 'online', reason: 'clear', units },
  {
    id: 'received',
    order_number: 'DA-1036',
    destination: 'online',
    reason: 'defect',
    units: ['Damascus Lantern'],
    inspection: [{ condition: 'damaged' }],
  },
];

const email = 'customer1@example.com';
export const customerPreview = email;
export const refusedOrder = {
  id: seed[0].id,
  order_number: seed[0].order_number,
  status: 'refused',
  customer: 'Rama Ali',
  email,
  date: '2026-12-14T10:00:00+03:00',
  payment_method: 'cash_on_delivery',
  shipping: {
    recipient_name: 'Rama Ali',
    city: 'Damascus',
    street: 'Bab Touma Street',
    country: 'Syria',
    shipping_fee: 35,
  },
  amount: 275,
  subtotal: 240,
  products_count: 2,
  items_count: 3,
  items: [
    { product_name: units[0], quantity: 2, price: 180 },
    { product_name: units[2], quantity: 1, price: 60 },
  ],
};

const listeners = new Set();
let snapshot = { parcels: seed, outcomes: {}, counts: { [email]: 2 } };
function subscribe(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
function publish(changes) {
  snapshot = { ...snapshot, ...changes };
  listeners.forEach((listener) => listener());
}
export function useRefusals() {
  return useSyncExternalStore(subscribe, () => snapshot);
}

export function recordOutcome(order, result) {
  if (order.status !== 'shipped' || snapshot.outcomes[order.id]) return;
  const outcomes = { ...snapshot.outcomes, [order.id]: { ...result, date: new Date().toISOString() } };
  if (result.status === 'completed') return publish({ outcomes });
  const key = order.customer.email;
  const parcel = {
    ...result,
    order_number: order.order_number,
    id: String(order.id),
    units: order.items.flatMap((item) => Array(item.quantity).fill(item.product_name)),
  };
  publish({
    outcomes,
    parcels: [parcel, ...snapshot.parcels],
    counts: { ...snapshot.counts, [key]: (snapshot.counts[key] ?? 0) + Number(result.reason === 'clear') },
  });
}

export function recordInspection(id, inspection) {
  publish({
    parcels: snapshot.parcels.map((parcel) =>
      parcel.id === id && !parcel.inspection ? { ...parcel, inspection } : parcel,
    ),
  });
}

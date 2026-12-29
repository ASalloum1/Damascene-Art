import type { Lang } from '../lib/lang';
import { orderFacts, type Stage } from '../orders/orderFacts';
import { CURRENT, type Order } from '../orders/orders';
import { requestFacts } from '../requests/requestFacts';
import type { CustomerRequest } from '../requests/sentRequests';
import type { Shown } from './Pieces';

/** An order or a request, with only what the list says about it. */
export type Item = {
  key: string; number: string; to: string;
  /** What a request is called; an order has no name of its own. */
  kind: string | null;
  going: boolean; stages: Stage[]; status: { key: string; text: string };
  /** The day the row says, and what happened on it: only a delivered one says when it arrived (#297). */
  day: string; when: 'delivered' | 'ordered' | 'sent';
  pieces: Shown[]; units: number; amount: number | null;
  /** What the courier takes apart from the amount (ADR 0046). `abroad`: it is the agreed shipping cost, and no courier collects it. */
  courier: number | null; abroad: boolean;
};

export const ofOrder = (order: Order, lang: Lang): Item => {
  const facts = orderFacts(order, lang);
  return { key: `o${facts.id}`, number: facts.number, to: `/orders/${facts.id}`, kind: null, going: facts.current, stages: facts.stages, status: facts.status, day: facts.over.day, when: facts.over.delivered ? 'delivered' : 'ordered', units: facts.units, amount: facts.amounts.total, courier: facts.amounts.courier, abroad: facts.abroad,
    pieces: facts.products.map((one) => ({ key: one.id, name: one.name, picture: one.picture })) };
};
export const ofRequest = (request: CustomerRequest, lang: Lang): Item => {
  const facts = requestFacts(request, lang), arrived = facts.status.key === 'completed' ? facts.stages.at(-1)?.day : null;
  return { key: `r${facts.id}`, number: `#${facts.id}`, to: `/orders?request=${facts.id}`, kind: facts.kindText, going: CURRENT.has(facts.status.key as 'new') || facts.status.key === 'pending', stages: facts.stages, status: facts.status, day: arrived ?? facts.sentOn, when: arrived ? 'delivered' : 'sent', units: facts.repair ? 0 : facts.products.reduce((sum, one) => sum + one.quantity, 0), amount: facts.agreedPrice, courier: null, abroad: false,
    pieces: facts.products.map((one) => ({ key: one.position, name: one.name ?? facts.kindText, picture: one.picture ?? facts.repair?.photo ?? (facts.products.length === 1 ? facts.photo : null), wish: one.wish })) };
};
/** The products of a request by name, as far as they have one. A repair is always of the customer's own box. */
export const namesOf = (of: Item) => (of.kind ? of.pieces.map((one) => one.name).filter((name) => name !== of.kind) : []);

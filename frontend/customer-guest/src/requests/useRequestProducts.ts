import { useState, type MouseEvent, type RefCallback, type RefObject } from 'react';
import type { Piece } from '../lib/api';
import { useLang } from '../lib/lang';
import { MAX_LINES, MAX_QUANTITY, minPerProduct, nearlyFull, newLine, quantityTyped, totalOf, type RequestKind, type RequestLine, type Troubles } from './lines';
import { productNameOf, troubleText } from './names';

/** The controls that take the focus, by the line's key and what they are for. */
export type Places = RefObject<Map<string, HTMLElement>>;
export const focusPlace = (places: Places, key: string, what: 'product' | 'wish') => places.current.get(`${key}.${what}`)?.focus();

/** One product of the request that is being written. */
export type RequestProduct = {
  /** Stays the same while the request is written. */
  id: string;
  /** Its place in the request, from 1. */
  number: number;
  /** '' until the customer chooses; 'other' for one they describe. */
  choice: '' | 'product' | 'other'; product: Piece | null;
  /** Null until something is chosen. */
  name: string | null;
  /** A sold-out product that the address asks for is on its way. */
  arriving: boolean;
  /** For the control that opens the choice of a product: the focus returns to it. */
  control: RefCallback<HTMLElement>; choose: (event: MouseEvent) => void;
  /** "Other" without opening the choice. Writing a wish before anything is chosen says the same. */
  describe: () => void;
  /** Digits as typed. `least` is 1, or 2 in a wholesale request. */
  quantity: string; least: number; typeQuantity: (text: string) => void;
  canLess: boolean; less: () => void; more: () => void;
  /** What the customer wants of it. Required for one they describe, whose field takes the focus once "other" is chosen (`wishField`). */
  wish: string; wishRequired: boolean; wishNearlyFull: boolean; typeWish: (text: string) => void; wishField: RefCallback<HTMLElement>;
  /** The only product of a request cannot be taken off. */
  canRemove: boolean; remove: () => void;
  problems: { product?: string; quantity?: string; wish?: string };
};
export type RequestProducts = {
  all: RequestProduct[];
  /** All quantities together. */
  total: number;
  /** Up to 20 products. */
  canAdd: boolean; add: () => void;
  /** The product that was just taken off, when something was said about it, and the way to have it back. */
  removed: { number: number; restore: () => void } | null;
  /** The product that is being chosen now, and which products the others are. `pick(null)` is "other": the customer describes it. */
  /** `named`: the window that «منتج باسمك» opened. */
  choosing: { line: RequestLine; named: boolean; taken: Map<number, number>; pick: (product: Piece | null) => void; cancel: () => void } | null;
};

type Asked = {
  kind: RequestKind; lines: RequestLine[]; troubles: Troubles; places: Places;
  /** Also takes the names of the troubles that the change settles. */
  onLines: (change: (lines: RequestLine[]) => RequestLine[], ...settled: string[]) => void;
  /** The line whose choice is open from the start. One that is not among `lines` joins them only when something is chosen for it. */
  opened: RequestLine | null; onOpenedClosed: (chosen: boolean) => void;
};
/** The products of a request, each with its own quantity and wish. */
export function useRequestProducts({ kind, lines, troubles, places, onLines, opened, onOpenedClosed }: Asked): RequestProducts & { settle: () => void } {
  const { lang } = useLang();
  const [choosing, setChoosing] = useState(opened?.key ?? null), [unpressed, setUnpressed] = useState(opened), [removed, setRemoved] = useState<{ line: RequestLine; index: number } | null>(null);
  const current = lines.find((line) => line.key === choosing) ?? (unpressed?.key === choosing ? unpressed : null), least = minPerProduct(kind);
  const register = (name: string): RefCallback<HTMLElement> => (element) => {
    if (!element) return;
    const kept = places.current;
    kept.set(name, element);
    return () => { kept.delete(name); };
  };
  const change = (key: string, fields: Partial<RequestLine>, ...settled: string[]) => onLines((now) => (unpressed?.key === key && !now.some((line) => line.key === key) ? [...now, { ...unpressed, ...fields }] : now.map((line) => (line.key === key ? { ...line, ...fields } : line))), ...settled.map((field) => `${key}.${field}`));
  const close = (chosenFor?: string) => {
    setChoosing(null);
    if (!unpressed) return;
    setUnpressed(null);
    onOpenedClosed(chosenFor !== undefined);
    // No control was pressed for this one, so none gets the focus back by itself.
    if (chosenFor) requestAnimationFrame(() => focusPlace(places, chosenFor, 'product'));
  };

  const pick = (key: string, product: Piece | null) => {
    if (product) change(key, { choice: 'product', product }, 'product', 'description');
    else change(key, { choice: 'other', product: null }, 'product');
    close(key);
    // "Other" makes the description required: it is the next thing to fill in, once the choice is closed.
    if (!product) requestAnimationFrame(() => focusPlace(places, key, 'wish'));
  };

  const all = lines.map((line, index): RequestProduct => {
    const { key } = line, now = Number(line.quantity) || 0;
    const quantity = (text: string) => change(key, { quantity: text }, 'quantity');
    const step = (by: number) => quantity(String(Math.min(MAX_QUANTITY, Math.max(least, now + by))));
    const problem = (field: string) => troubleText(troubles[`${key}.${field}`], kind, lang);
    return {
      id: key, number: index + 1, choice: line.choice, product: line.product, name: line.choice ? productNameOf(line, lang) : null, arriving: !line.choice && line.asked?.status === 'loading',
      control: register(`${key}.product`),
      // The second press of a double click on a kind of request lands here.
      choose: (event) => { if (event.detail <= 1) setChoosing(key); },
      describe: () => pick(key, null),
      quantity: line.quantity, least, typeQuantity: (text) => quantity(quantityTyped(text)), canLess: now > least, less: () => step(-1), more: () => step(1),
      wish: line.description, wishRequired: line.choice === 'other', wishNearlyFull: nearlyFull(line.description), typeWish: (text) => (line.choice || line.asked?.status === 'loading' || !text.trim() ? change(key, { description: text }, 'description') : change(key, { description: text, choice: 'other' }, 'description', 'product')), wishField: register(`${key}.wish`),
      canRemove: lines.length > 1,
      remove: () => {
        // The pressed button leaves with its product: the product before it goes on.
        focusPlace(places, lines[index === 0 ? 1 : index - 1].key, 'product');
        onLines((kept) => kept.filter((one) => one.key !== key), `${key}.product`, `${key}.quantity`, `${key}.description`);
        setRemoved(line.choice || line.description.trim() ? { line, index } : null);
      },
      problems: { product: problem('product'), quantity: problem('quantity'), wish: problem('description') },
    };
  });
  const restore = () => {
    if (!removed) return;
    onLines((now) => (now.length >= MAX_LINES || now.some((line) => line.product && line.product.id === removed.line.product?.id) ? now : [...now.slice(0, removed.index), removed.line, ...now.slice(removed.index)]));
    setRemoved(null);
    requestAnimationFrame(() => focusPlace(places, removed.line.key, 'product'));
  };
  return {
    all, total: totalOf(lines), canAdd: lines.length < MAX_LINES,
    add: () => { const line = newLine(kind); onLines((now) => (now.length >= MAX_LINES ? now : [...now, line])); },
    removed: removed && { number: removed.index + 1, restore },
    choosing: current ? {
      line: current, named: unpressed !== null, pick: (product) => pick(current.key, product), cancel: () => close(),
      taken: new Map(lines.flatMap((line, index) => (line.product && line !== current ? [[line.product.id, index + 1] as const] : []))),
    } : null,
    /** Another step is shown. */
    settle: () => { setChoosing(null); setUnpressed(null); setRemoved(null); },
  };
}

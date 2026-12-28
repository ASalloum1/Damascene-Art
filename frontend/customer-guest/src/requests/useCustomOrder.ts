import { focusFirstInvalid } from '@shared/focusFirstInvalid.mjs';
import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type MouseEvent, type RefCallback, type RefObject, type SyntheticEvent } from 'react';
import { useLocation } from 'react-router';
import { ApiError, shop } from '../lib/api';
import { refusedField } from '../lib/answer';
import { useLang, type Lang } from '../lib/lang';
import { choosesProduct } from '../lib/places';
import { useSession } from '../lib/session';
import { useTitle } from '../lib/title';
import type { Made } from '../picture/types';
import { markUsed } from '../room/scenes';
import { askedLines, checkStep, emptyForm, fieldTyped, lastStep, MAX_LINES, newLine, sendRequest, troubleOf, type RequestForm, type RequestKind, type RequestLine, type SentRequest, type Troubles } from './lines';
import { troubleText, wishInWords } from './names';
import { forgetScene, pictureFile, sceneHandedOver, wishHandedOver, type Scene } from './scene';
import { useOrderPicture, type PictureAsking } from './useOrderPicture';
import { focusPlace, useRequestProducts, type RequestProducts } from './useRequestProducts';
import { useStepHistory } from './useStepHistory';
import { REQUEST_COPY } from './words/request';

/**
 * Each kind has its own form, so changing the kind and back keeps what was typed in both.
 * `lost`: the kinds whose photo a reload took away, until another one is chosen. `photoFrom`: the photo of the custom order is
 * a picture of the product in the customer's room (`inRoom` is its number), or as they wish it. That one is `picture`, which a
 * reload does not lose. `from`: the address with the products that this order began with.
 */
type Draft = { kind: RequestKind | ''; custom: RequestForm; wholesale: RequestForm; photoFrom: 'room' | 'wish' | null; inRoom?: number; picture: Made | null; from?: string; lost?: RequestKind[] };
const emptyDraft = (): Draft => ({ kind: '', custom: emptyForm('custom'), wholesale: emptyForm('wholesale'), photoFrom: null, picture: null });
/** What each customer typed and did not send, until this tab is closed: another page and back does not lose it. */
const drafts = new Map<number, Draft>();
const KEPT = 'damascene.custom-order.v1.';
/** A reload does not lose the words either: a phone can drop the page while the customer chooses a photo. Only the photo is gone then. */
function keep(customer: number, draft: Draft) {
  drafts.set(customer, draft);
  const lost = (['custom', 'wholesale'] as const).filter((kind) => (draft[kind].photo && !(kind === 'custom' && draft.picture)) || draft.lost?.includes(kind));
  try { sessionStorage.setItem(`${KEPT}${customer}`, JSON.stringify({ ...draft, lost, photoFrom: null, custom: { ...draft.custom, photo: null }, wholesale: { ...draft.wholesale, photo: null } })); } catch { /* without storage only a reload loses it */ }
}
function forget(customer: number) {
  drafts.delete(customer);
  try { sessionStorage.removeItem(`${KEPT}${customer}`); } catch { /* nothing was kept there */ }
}
function keptOf(customer: number): Draft | null {
  const here = drafts.get(customer);
  if (here) return here;
  try {
    const kept = JSON.parse(sessionStorage.getItem(`${KEPT}${customer}`) ?? 'null') as Draft | null;
    if (!kept) return null;
    const form = (kind: RequestKind): RequestForm => ({ ...emptyForm(kind), ...kept[kind], lines: kept[kind].lines.map((line) => ({ ...line, key: newLine(kind).key })) });
    return { kind: kept.kind, custom: form('custom'), wholesale: form('wholesale'), photoFrom: null, picture: kept.picture ?? null, from: kept.from, lost: kept.lost };
  } catch { return null; }
}

/** The product of a line, also while it is on its way. */
const productOf = (line: RequestLine) => (line.choice ? line.product?.id : line.asked?.id);
const holds = ({ custom }: Draft, product: number) => custom.lines.some((line) => productOf(line) === product);
const withoutPhoto = (draft: Draft): Draft => ({ ...draft, photoFrom: null, custom: { ...draft.custom, photo: null } });

/** Beside what the router keeps on the entry of the history: the window that this address opens was closed, so a reload does not open it again. */
const CLOSED = 'formClosed';
/**
 * The line that «منتج باسمك» chooses a product for. Nothing that was written is given up: an order that was begun gets one
 * more product. Null when it is full.
 */
function lineToChoose({ custom: { lines, photo }, picture }: Draft): RequestLine | null {
  const empty = lines.find((line) => !line.choice && !line.asked && !line.description.trim());
  if (empty) return empty;
  if (lines.length === 1 && lines[0].choice === 'product' && !lines[0].description.trim() && !picture && !photo) return lines[0];
  return lines.length < MAX_LINES ? newLine('custom') : null;
}

type Beginning = { draft: Draft; scene: Scene | null; step: number; opened?: RequestLine | null };
function begin(customer: number, search: string, lang: Lang): Beginning {
  const query = new URLSearchParams(search), type = query.get('type'), wholesale = type === 'wholesale';
  const kept = keptOf(customer) ?? emptyDraft();
  const asked = wholesale ? [] : askedLines(query), only = asked.length === 1 ? asked[0].asked!.id : null, wish = wishHandedOver(), room = sceneHandedOver();
  if (wish && wish.product === only) {
    const words = wishInWords(wish.asked, lang);
    return { draft: { ...kept, kind: 'custom', custom: { ...emptyForm('custom'), lines: [{ ...asked[0], description: words }] }, photoFrom: null, picture: { ...wish, asked: { text: '', hand: null, craft: null, wish: words } }, from: search, lost: kept.lost?.filter((one) => one !== 'custom') }, scene: null, step: 1 };
  }
  if (choosesProduct(search)) return { draft: { ...kept, kind: 'custom' }, scene: null, step: 1, opened: (history.state as Record<string, unknown> | null)?.[CLOSED] ? null : lineToChoose(kept) };
  if (!asked.length) return { draft: { ...kept, kind: wholesale ? 'wholesale' : type === 'custom' ? 'custom' : kept.kind }, scene: null, step: wholesale || type === 'custom' ? 1 : 0 };
  // A picture of a room goes with an order of the product it shows, and with no other.
  const scene = room && room.product === only ? room : null;
  // The same address again, after a reload or from the product's page: what was written for these products is still wanted. An earlier picture of the room gives way to this one, and a photo of the customer's own does not.
  if (kept.from === search && asked.every((line) => holds(kept, line.asked!.id))) return { draft: { ...(scene && kept.photoFrom === 'room' ? withoutPhoto(kept) : kept), kind: 'custom' }, scene, step: 1 };
  return { draft: { ...kept, kind: 'custom', custom: { ...emptyForm('custom'), lines: asked }, photoFrom: null, picture: null, from: search, lost: kept.lost?.filter((one) => one !== 'custom') }, scene, step: 1 };
}

/** A picture leaves the order with its product, and is not its photo any more. */
function withoutOldPicture(draft: Draft): Draft {
  if (draft.picture && !holds(draft, draft.picture.product)) return { ...(draft.photoFrom === 'wish' ? withoutPhoto(draft) : draft), picture: null };
  return draft.photoFrom === 'room' && !holds(draft, draft.inRoom!) ? withoutPhoto(draft) : draft;
}

/**
 * Who asks, and for what. An address with another search, a wish that the assistant hands over, or another press on «منتج
 * باسمك» is another request, so mount `useCustomOrder` anew for it:
 *   const { customer, search, key } = useRequestAddress();
 *   return customer !== null && <Request key={key} customer={customer} search={search} />;
 */
export function useRequestAddress(): { customer: number | null; search: string; key: string } {
  const { search, state, key } = useLocation(), wish = (state as { wish?: number } | null)?.wish;
  return { customer: useSession().user?.id ?? null, search, key: `${search}:${wish ?? ''}:${choosesProduct(search) ? key : ''}` };
}

export type CustomOrdering = {
  /** The request that was just sent: from then on there is no form, only this. `startAgain` opens an empty one. */
  sent: SentRequest | null; startAgain: () => void;
  /**
   * 0 the kind of request, 1 its products, 2 the budget and the photo, 3 everything said, to check and send. An
   * organization says who it is and where to deliver before the budget, so its review is step 4. Each step is an entry
   * of the browser's history.
   */
  step: number;
  /** The review, and the step with the budget before it. */
  last: number;
  /** What each of them is called, for the chosen kind, and the name or the question of the step that is open. */
  stepNames: string[]; stepTitle: string;
  /** To an earlier step, or one on. To go on with a check, submit the form. */
  goTo: (step: number) => void;
  /** '' until the customer chooses. */
  kind: RequestKind | ''; wholesale: boolean;
  /** For the <button> of a kind. A press goes on to the products, also on the kind that is chosen already; an arrow key moves the focus to the other one. */
  kindButton: (kind: RequestKind) => { type: 'button'; ref: RefCallback<HTMLButtonElement>; 'aria-pressed': boolean; onClick: () => void; onKeyDown: (event: KeyboardEvent) => void };
  /** Something was written for this kind already: the button goes on with it. */
  begun: (kind: RequestKind) => boolean;
  /** Everything typed for this kind. */
  form: RequestForm;
  products: RequestProducts;
  /** Sold-out products that the address asks for and that did not come. Without `askAgain` they are no longer in the shop. */
  missing: { count: number; askAgain: (() => void) | null } | null;
  /** Keeps what was typed or chosen, and takes away what was said to be wrong with it. */
  set: <F extends keyof RequestForm>(field: F, value: RequestForm[F]) => void;
  setCustomization: (value: string, on: boolean) => void;
  /** What is wrong with a field, once the customer has tried to go on. */
  problem: (field: keyof RequestForm) => string | undefined;
  /** One sentence for the whole step, or why the request was not sent, beside the button until the next try. */
  trouble: string | null;
  /** The photo is a picture that was made for the customer: of the product in their room, or as they wish it. */
  photoFrom: 'room' | 'wish' | null;
  /** The picture of the product as the customer wishes it, for a custom order with one product of the shop. */
  picture: PictureAsking | null;
  /** The one that goes with the request, also before its file is here, and whether the customer has changed their words since. */
  attached: { address: string; older: boolean } | null;
  /** One is being made, and becomes the photo. */
  pictureComing: boolean;
  /** A reload took the photo away: it must be chosen again. */
  photoLost: boolean;
  /** While it is sent, nothing may be changed. */
  busy: boolean;
  /** For the <form> that holds the step and the buttons. Its submit button goes on, or sends at the last step. */
  formProps: { ref: RefObject<HTMLFormElement | null>; noValidate: true; onSubmit: (event: SyntheticEvent) => void; onClickCapture: (event: MouseEvent) => void };
  /** For the heading of the open step, and of what is said after sending, with `tabIndex={-1}`: it takes the focus each time. */
  title: RefObject<HTMLHeadingElement | null>;
};

/** What the steps need, without the two that hold refs. */
export type Ordering = Omit<CustomOrdering, 'formProps' | 'title'>;

/** What is said beside the button when the request was not sent. */
const NOT_SENT = { refused: 'reviewFields', photo: 'photoError', picture: 'pictureGone', failed: 'sendError' } as const;

/** Writing a custom order or a wholesale request: `?type=wholesale`, `?product=42,7&quantity=3,1` for products that are sold out, or `?type=custom&choose=product` with the choice of a product open. */
export function useCustomOrder(customer: number, search: string): CustomOrdering {
  const { lang } = useLang();
  const words = REQUEST_COPY[lang];
  const [start] = useState(() => begin(customer, search, lang));
  const [draft, setDraft] = useState(start.draft);
  const [step, setStep] = useState(start.step);
  const [troubles, setTroubles] = useState<Troubles>({});
  const [sending, setSending] = useState<'no' | 'busy' | keyof typeof NOT_SENT>('no');
  const [sent, setSent] = useState<SentRequest | null>(null);
  const form = useRef<HTMLFormElement>(null), title = useRef<HTMLHeadingElement>(null), clicks = useRef(0);
  const places = useRef(new Map<string, HTMLElement>()), kinds = useRef<Partial<Record<RequestKind, HTMLButtonElement>>>({});
  const { kind } = draft, wholesale = kind === 'wholesale', values = wholesale ? draft.wholesale : draft.custom, last = lastStep(kind);
  useTitle(wholesale ? words.wholesaleTitle : words.customTitle);
  useEffect(() => { if (!sent) keep(customer, draft); }, [customer, draft, sent]);
  useEffect(forgetScene, []);
  useEffect(() => { if (sent) title.current?.focus({ preventScroll: true }); }, [sent]);

  const setForm = useCallback((of: RequestKind, change: (form: RequestForm) => RequestForm) => setDraft((now) => withoutOldPicture({ ...now, [of]: change(now[of]) })), []);
  const settle = useCallback((fields: string[]) => setTroubles((now) => (fields.some((field) => now[field]) ? Object.fromEntries(Object.entries(now).filter(([field]) => !fields.includes(field))) : now)), []);
  // A change also takes away the sentence about the whole step, until the step is checked again.
  const [checked, setChecked] = useState(false);
  const setLines = (change: (lines: RequestLine[]) => RequestLine[], ...settled: string[]) => { setForm(kind || 'custom', (now) => ({ ...now, lines: change(now.lines) })); settle(settled); setChecked(false); };
  const { settle: settleProducts, ...products } = useRequestProducts({
    kind: kind || 'custom', lines: values.lines, troubles, places, onLines: setLines,
    opened: start.opened ?? null,
    onOpenedClosed: (chosen) => {
      window.history.replaceState({ ...window.history.state, [CLOSED]: true }, '');
      if (!chosen) requestAnimationFrame(() => title.current?.focus({ preventScroll: true }));
    },
  });

  // The scene's picture becomes the photo, unless the order has another one by then, or not its product any more.
  useEffect(() => {
    if (!start.scene) return;
    const leaving = new AbortController();
    const { address, product } = start.scene;
    pictureFile(address, leaving.signal, 'scene-reference').then((file) => {
      if (file && !leaving.signal.aborted) setDraft((now) => (now.custom.photo || now.picture || !holds(now, product) ? now : { ...now, custom: { ...now.custom, photo: file }, photoFrom: 'room', inRoom: product }));
    }, (error: unknown) => { if (!leaving.signal.aborted) console.error('CustomOrder: the picture of the scene did not arrive', error); });
    return () => leaving.abort();
  }, [start]);

  // The picture of a wish becomes the photo too, also in the place of another one: the customer has just asked for it.
  const attach = (picture: Made, photo: File) => setDraft((now) => (now.picture?.id === picture.id ? { ...now, custom: { ...now.custom, photo }, photoFrom: 'wish' } : now));
  const wish = useOrderPicture({
    custom: kind === 'custom', lines: draft.custom.lines, picture: draft.picture, attached: draft.custom.photo !== null, step, attach,
    take: (picture) => setDraft((now) => ({ ...now, custom: { ...now.custom, photo: null }, photoFrom: null, picture, lost: now.lost?.filter((one) => one !== 'custom') })),
    refuse: (line, trouble) => { setTroubles((now) => ({ ...now, [`${line}.description`]: trouble })); focusPlace(places, line, 'wish'); },
  });

  const load = useCallback((lines: RequestLine[], left?: AbortSignal) => lines.forEach(({ key, asked }) => {
    if (!asked) return;
    // By now the customer may have chosen something on this line, or taken it off, or chosen this product on another line: a product has one line.
    const update = (fields: Partial<RequestLine>) => setForm('custom', (now) => ({
      ...now, lines: fields.product && now.lines.some((line) => line.key !== key && line.product?.id === fields.product!.id)
        ? now.lines.filter((line) => line.key !== key || line.choice) : now.lines.map((line) => (line.key === key && !line.choice ? { ...line, ...fields } : line)),
    }));
    shop.piece(asked.id).then((product) => { if (!left?.aborted) { update({ choice: 'product', product }); settle([`${key}.product`]); } }, (error: unknown) => {
      if (left?.aborted) return;
      const status = error instanceof ApiError ? error.status : 0;
      console.error('CustomOrder.load: a sold-out product did not arrive', { product: asked.id, status });
      update({ asked: { ...asked, status: status === 404 || status === 422 ? 'gone' : 'failed' } }); // a hidden product, or one that no longer exists
    });
  }), [setForm, settle]);
  useEffect(() => {
    const leaving = new AbortController();
    load(start.draft.custom.lines.filter((line) => !line.choice && line.asked?.status === 'loading'), leaving.signal);
    return () => leaving.abort();
  }, [start, load]);
  const absent = draft.custom.lines.filter((line) => !line.choice && line.asked && line.asked.status !== 'loading'), again = absent.filter((line) => line.asked!.status === 'failed');
  const askAgain = () => {
    focusPlace(places, again[0].key, 'product'); // the pressed button goes away
    setLines((lines) => lines.map((line) => (line.asked?.status === 'failed' ? { ...line, asked: { ...line.asked, status: 'loading' } } : line)));
    load(again);
  };

  const show = (next: number) => {
    setStep(next); setSending('no'); setTroubles({}); setChecked(false); settleProducts(); // what a step still misses is said on that step only
    requestAnimationFrame(() => { scrollTo({ top: 0, behavior: 'instant' }); title.current?.focus({ preventScroll: true }); });
  };
  const refuse = (found: Troubles) => { setTroubles(found); setChecked(true); focusFirstInvalid(form); };
  const history = useStepHistory(step, (to) => {
    if (sent) return to;
    if (sending === 'busy') return step;
    // Forward asks for what "Next" asks for, so no step is passed over unfinished.
    for (let at = step; at < to; at += 1) {
      if (!kind) return step;
      const found = checkStep(values, kind, at);
      if (troubleOf(found)) { if (at !== step) show(at); refuse(found); return at; }
    }
    show(to);
    return to;
  });
  const goTo = (next: number) => {
    if (next < step) { history.back(step - next, next, () => show(next)); return; }
    history.push(next);
    show(next);
  };

  const send = async (of: RequestKind) => {
    setSending('busy');
    const picture = of === 'custom' ? draft.picture : null;
    try {
      const photo = picture && !values.photo ? await pictureFile(picture.address, undefined, 'picture') : values.photo;
      if (picture && !photo) { setDraft((now) => ({ ...now, picture: null })); setSending('picture'); return; }
      const request = await sendRequest({ ...values, photo }, of);
      if (picture) markUsed(picture);
      if (of === 'custom') wish.done();
      forget(customer);
      setSent(request);
      history.restart(0, () => requestAnimationFrame(() => scrollTo({ top: 0, behavior: 'instant' }))); // Back leaves the page from here instead of opening the sent form again
    } catch (error) {
      const status = error instanceof ApiError ? error.status : 0, photo = refusedField(error, ['photo']) !== null;
      console.error('CustomOrder.send: the request was not sent', { kind: of, status });
      setSending(photo ? 'photo' : status === 422 ? 'refused' : 'failed');
    }
  };
  const submit = (event: SyntheticEvent) => {
    event.preventDefault();
    const second = clicks.current > 1; // the send button takes the place of "Next": the second press of a double click must not send
    clicks.current = 0;
    if (!kind || step === 0 || sending === 'busy') return;
    if (step === last) { if (!second) void send(kind); return; }
    const found = checkStep(values, kind, step);
    if (troubleOf(found)) refuse(found);
    else goTo(step + 1);
  };
  const startAgain = () => {
    setDraft(emptyDraft());
    setSent(null); setStep(0); setSending('no'); setTroubles({});
    history.restart(0);
    requestAnimationFrame(() => title.current?.focus());
  };

  const set: CustomOrdering['set'] = (field, value) => {
    if (!kind) return;
    setForm(kind, (now) => ({ ...now, [field]: fieldTyped(field, value) }));
    if (field === 'photo') setDraft((now) => ({ ...now, ...(kind === 'custom' && { photoFrom: null, picture: null }), lost: now.lost?.filter((one) => one !== kind) }));
    settle([field, ...(field === 'customizations' ? ['notes'] : [])]); setChecked(false);
  };
  const stepNames = wholesale ? [words.stepKind, words.stepWholesaleItems, words.stepWholesaleDetails, words.stepWholesaleBudget, words.stepReview] : [words.stepKind, words.stepCustomProduct, words.stepCustomBudget, words.stepReview];
  const found = checked ? troubleOf(troubles) : sending === 'no' || sending === 'busy' ? null : NOT_SENT[sending];
  return {
    sent, startAgain, step, last, stepNames, begun: (one) => draft[one].lines.some((line) => line.choice || line.description.trim()), stepTitle: step === 0 ? words.kindQuestion : stepNames[step], goTo, kind, wholesale, form: values, products,
    kindButton: (one) => ({
      type: 'button', 'aria-pressed': kind === one, onClick: () => { setDraft((now) => ({ ...now, kind: one })); goTo(1); },
      ref: (element) => { if (element) kinds.current[one] = element; },
      onKeyDown: (event) => { if (!event.key.startsWith('Arrow')) return; event.preventDefault(); kinds.current[one === 'custom' ? 'wholesale' : 'custom']?.focus(); },
    }),
    missing: step === 1 && kind === 'custom' && absent.length ? { count: absent.length, askAgain: again.length ? askAgain : null } : null,
    set, setCustomization: (value, on) => set('customizations', on ? [...values.customizations, value] : values.customizations.filter((one) => one !== value)),
    problem: (field) => {
      const trouble = troubles[field], how: Partial<Record<keyof RequestForm, string>> = words.requiredIn;
      return trouble === 'required' ? how[field] ?? words.required : troubleText(trouble, kind || 'custom', lang);
    }, trouble: found && words[found], photoFrom: wholesale ? null : draft.photoFrom,
    picture: wish.asking, pictureComing: wish.coming, attached: !wholesale && draft.picture ? { address: draft.picture.address, older: draft.custom.lines.some((line) => line.product?.id === draft.picture!.product && line.description.trim() !== draft.picture!.asked.wish) } : null,
    photoLost: !values.photo && Boolean(kind && draft.lost?.includes(kind)), busy: sending === 'busy',
    formProps: { ref: form, noValidate: true, onSubmit: submit, onClickCapture: (event) => { clicks.current = event.detail; } }, title,
  };
}

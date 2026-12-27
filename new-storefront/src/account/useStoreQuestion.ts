import { useEffect, useLayoutEffect, useRef, useState, type FocusEvent, type KeyboardEvent, type RefObject, type SyntheticEvent } from 'react';
import { useLocation } from 'react-router';
import { useAssistantOpen } from '../assistant/open';
import { ApiError, refusedField } from '../lib/answer';
import { useLang } from '../lib/lang';
import { useSession } from '../lib/session';
import { forgetDraft, keepDraft, keptDraft } from './draft';
import type { FieldProps } from './fields';
import { reviewStatus, starsText } from './reviewFacts';
import { askedFrom, asksOn, closeThanks, putOff, sendRating, shortNumber, useRatingWindow, wasReceived } from './storeRating';
import { useStarChoice } from './useStarChoice';
import { STORE_TAG, STORE_QUESTION as WORDS } from './words/rate';

/**
 * The order whose service the site asks about now, or null. The site has one such question, above every page. `hidden`:
 * out of sight and out of reach, with what was typed in it, while the assistant is open (`talking`) or the session is checked.
 */
export function useStoreQuestion() {
  const { status } = useSession();
  const { pathname } = useLocation();
  const asked = useRatingWindow(), talking = useAssistantOpen();
  return !asked || !asksOn(pathname, asked.opened) ? null : { ...asked, talking, hidden: talking || status !== 'ready' };
}
export type StoreQuestion = NonNullable<ReturnType<typeof useStoreQuestion>>;

const fill = (text: string, order: string) => text.replace('{store}', '\u2066Damascene Art\u2069').replace('{order}', `\u2066${order}\u2069`);

/**
 * What it says, in a component with `key={question.order.id}`. It rates the store's service, not the products. One that
 * opens by itself takes no focus from the page; one that a button opened takes it, and gives it back to that button.
 */
export function useStoreAnswer({ order, opened, rated }: StoreQuestion) {
  const { t, lang } = useLang();
  const box = useRef<HTMLElement>(null), closeControl = useRef<HTMLButtonElement>(null);
  const review = rated ? null : order.store_review ?? null, received = wasReceived(order);
  const state = rated ? 'thanks' as const : review ? 'already' as const : received ? 'asking' as const : 'notReceived' as const;
  useEffect(() => {
    const asker = opened ? askedFrom() : null;
    if (!asker) return;
    box.current?.focus();
    return () => { if (asker.isConnected && (document.activeElement === document.body || !document.activeElement)) asker.focus(); };
  }, [opened]);
  return {
    /** `asking`: `useStoreRatingForm` is the form. `thanks`: just sent, for a status. */
    state,
    /** The ref of the element around it (`tabIndex={-1}`), and its name for a reader. */
    box, name: t(...WORDS.name),
    /** One sentence for each state. */
    text: state === 'thanks' ? t(...WORDS.thanks) : fill(t(...WORDS[state === 'asking' ? 'question' : state]), order.order_number),
    /** The rating that was given before, in `already`. */
    rating: review && { stars: review.rating, starsText: starsText(review.rating, lang), ...reviewStatus(review.status, lang) },
    /** `later`: the site asks about this order no more by itself; the order's page still can. The ref has the focus once there is nothing to send any more. */
    closeControl, close: () => (rated ? closeThanks(order.id) : putOff(order.id, opened)), closeLabel: t(...WORDS[state === 'asking' ? 'later' : 'close']),
    sendGone: () => closeControl.current?.focus({ preventScroll: true }),
  };
}

type Draft = { stars: number; text: string };
const draftOf = (order: number) => `store-rating.${order}`;

/** What the tag says instead of the window's longer sentences, and the order's number as it fits there. `whole` is for a reader. */
export function useTagWords({ order_number: whole }: StoreQuestion['order']) {
  const { t } = useLang();
  return { question: t(...STORE_TAG.question), scope: t(...STORE_TAG.scope), note: t(...STORE_TAG.note), order: { word: t(...STORE_TAG.order), short: shortNumber(whole), whole } };
}

/**
 * The keyboard in a box that opened by itself. Escape closes it only from inside, and the focus goes back to where it came from, or to the
 * page. While it is `hidden` nothing in it can have the focus: whoever was writing goes on afterwards, as after coming back to this tab.
 */
export function useOwnKeys(box: RefObject<HTMLElement | null>, close: () => void, hidden: boolean) {
  const from = useRef<EventTarget | null>(null);
  useLayoutEffect(() => {
    const at = document.activeElement;
    if (!hidden || !(at instanceof HTMLElement) || !box.current?.contains(at)) return;
    return () => { if (at.isConnected && (document.activeElement === document.body || document.activeElement === at)) requestAnimationFrame(() => at.focus({ preventScroll: true })); };
  }, [box, hidden]);
  const leave = () => {
    const inside = box.current?.contains(document.activeElement), back = from.current;
    close();
    if (!inside) return;
    if (back instanceof HTMLElement && back.isConnected) back.focus({ preventScroll: true });
    if (document.activeElement !== back) document.getElementById('main')?.focus({ preventScroll: true });
  };
  return {
    leave,
    around: {
      onFocus: (event: FocusEvent<HTMLElement>) => { if (!event.currentTarget.contains(event.relatedTarget)) from.current = event.relatedTarget; },
      onKeyDown: (event: KeyboardEvent) => { if (event.key !== 'Escape' || event.defaultPrevented) return; event.preventDefault(); leave(); },
    },
  };
}

/**
 * Whether the tag waits on the home page: the buttons of the first scene stand where it floats, so it comes once that scene has left the
 * window and goes again with it. Not while the focus is in the tag, a star is chosen or it says thanks: somebody is answering.
 */
export function useWaitsForScene({ order, rated }: StoreQuestion) {
  const home = useLocation().pathname === '/';
  const [left, setLeft] = useState(false), [inside, setInside] = useState(false);
  useEffect(() => {
    if (!home) return;
    const watch = new IntersectionObserver(([entry]) => setLeft(!entry.isIntersecting));
    // An element that is on no page counts as out of sight: without the scene the tag does not wait.
    watch.observe(document.querySelector('.hero') ?? document.createElement('i'));
    return () => { watch.disconnect(); setLeft(false); };
  }, [home]);
  const answering = inside || rated !== null || Boolean(keptDraft<Draft>(draftOf(order.id))?.stars);
  return { waits: home && !left && !answering, watchFocus: { onFocusCapture: () => setInside(true), onBlurCapture: (event: FocusEvent<HTMLElement>) => { if (!event.currentTarget.contains(event.relatedTarget)) setInside(false); } } };
}

type Seen = { offsetTop: number; height: number; scale: number };
/** How far a box rises so that a phone's keyboard does not lie over it. `bottom`: its lower edge without that. On a page made larger with two fingers the rest is out of sight, not under a keyboard. */
export const riseOver = (bottom: number, { offsetTop, height, scale }: Seen) => (scale > 1.01 ? 0 : Math.max(0, Math.round(bottom - offsetTop - height)));

/**
 * The place of a box at the bottom of the window. `--tag-room` on the page is its height, for the room under the footer. While somebody
 * writes in it, `--rise` lifts it over the keyboard and `--seen` is the height that the keyboard leaves; for a field of the page it stays below.
 */
export function useBottomPlace(box: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const here = box.current, page = document.documentElement.style, seen = window.visualViewport;
    if (!here) return;
    let rise = 0;
    const watch = new ResizeObserver(() => page.setProperty('--tag-room', `${here.offsetHeight}px`));
    const place = () => {
      const next = seen && here.contains(document.activeElement) ? riseOver(here.getBoundingClientRect().bottom + rise + 8, seen) : 0;
      if (next === rise) return;
      rise = next;
      here.toggleAttribute('data-risen', rise > 0);
      here.style.setProperty('--rise', `${rise}px`);
      if (rise) here.style.setProperty('--seen', `${seen!.height}px`); else here.style.removeProperty('--seen');
    };
    watch.observe(here);
    here.addEventListener('focusin', place);
    here.addEventListener('focusout', place);
    seen?.addEventListener('resize', place);
    seen?.addEventListener('scroll', place);
    return () => {
      watch.disconnect();
      page.removeProperty('--tag-room');
      here.removeEventListener('focusin', place);
      here.removeEventListener('focusout', place);
      seen?.removeEventListener('resize', place);
      seen?.removeEventListener('scroll', place);
    };
  }, [box]);
}

/** The stars, a few words, and sending them. What was chosen stays after «ليس الآن», another page or a reload. `sendGone`: the button that sends goes away with the focus on it. */
export function useStoreRatingForm({ order, most }: StoreQuestion, sendGone: () => void) {
  const { t } = useLang();
  const name = draftOf(order.id);
  const [{ stars, text }, setDraft] = useState(() => keptDraft<Draft>(name) ?? { stars: 0, text: '' });
  const [busy, setBusy] = useState(false);
  const [trouble, setTrouble] = useState<'fields' | 'closed' | 'failed' | null>(null);
  useEffect(() => { if (stars || text) keepDraft(name, { stars, text }); }, [name, stars, text]);
  const choice = useStarChoice({ value: stars, name: 'store-rating', onChange: (next) => { if (!busy) setDraft((now) => ({ ...now, stars: next })); } });
  const send = async (event: SyntheticEvent) => {
    event.preventDefault();
    if (!stars || busy || trouble === 'closed') return;
    setBusy(true); setTrouble(null);
    try {
      await sendRating(order.id, stars, text.trim());
      forgetDraft(name);
      sendGone();
    } catch (error) {
      const status = error instanceof ApiError ? error.status : 0;
      if (status !== 422 && status !== 401) console.error('useStoreRatingForm.send: the store rating was not sent', { order: order.id, status });
      const now = status !== 422 ? 'failed' : refusedField(error, ['text']) ? 'fields' : 'closed';
      if (now === 'closed') sendGone();
      setTrouble(now);
      setBusy(false);
    }
  };
  const field: FieldProps & { maxLength?: number } = {
    name: 'note', label: t(...WORDS.note), optional: true, placeholder: t(...WORDS.noteExample), value: text, maxLength: most,
    onChange: (event) => { const { value } = event.target; setDraft((now) => ({ ...now, text: value })); }, autoComplete: 'off', required: false, readOnly: busy,
  };
  return {
    scope: t(...WORDS.scope), choice,
    /** Null until a star is chosen: only then there is something to say and to send. */
    note: stars ? field : null,
    /** False before a star, and for an order that takes no rating any more. */
    send, canSend: stars > 0 && trouble !== 'closed', busy, sendLabel: t(...WORDS[busy ? 'sending' : trouble ? 'again' : 'send']),
    /** For an alert. */
    problem: trouble && t(...WORDS[trouble]),
  };
}

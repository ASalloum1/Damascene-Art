import { useEffect, useRef, useState, type SyntheticEvent } from 'react';
import { useLocation } from 'react-router';
import { useAssistantOpen } from '../assistant/open';
import { ApiError, refusedField } from '../lib/answer';
import { useLang } from '../lib/lang';
import { useSession } from '../lib/session';
import { forgetDraft, keepDraft, keptDraft } from './draft';
import type { FieldProps } from './fields';
import { reviewStatus, starsText } from './reviewFacts';
import { askedFrom, closeThanks, putOff, sendRating, useRatingWindow, wasReceived } from './storeRating';
import { useStarChoice } from './useStarChoice';
import { STORE_QUESTION as WORDS } from './words/rate';

// It never interrupts an order in progress or a form, and stays off product pages, which ask for a review themselves.
const AWAY = /^\/(cart|checkout|confirmation|products\/|custom-order|scene-editor|contact|addresses|login|register|check-email|activate|forgot-password|reset-password|confirm-email)/;

/**
 * The order whose service the site asks about now, or null. The site has one such question, above every page. `hidden`:
 * out of sight and out of reach, with what was typed in it, while the assistant is open or the session is checked.
 */
export function useStoreQuestion() {
  const { status } = useSession();
  const { pathname } = useLocation();
  const asked = useRatingWindow(), talking = useAssistantOpen();
  return !asked || AWAY.test(pathname) ? null : { ...asked, hidden: talking || status !== 'ready' };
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
    /** `later`: the site asks about this order no more by itself; the order's page still can. The ref has the focus after sending. */
    closeControl, close: () => (rated ? closeThanks(order.id) : putOff(order.id, opened)), closeLabel: t(...WORDS[state === 'asking' ? 'later' : 'close']),
    sent: () => closeControl.current?.focus(),
  };
}

type Draft = { stars: number; text: string };
/** The stars, a few words, and sending them. What was chosen stays after «ليس الآن», another page or a reload. */
export function useStoreRatingForm({ order, most }: StoreQuestion, sent: () => void) {
  const { t } = useLang();
  const name = `store-rating.${order.id}`;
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
      sent();
    } catch (error) {
      const status = error instanceof ApiError ? error.status : 0;
      if (status !== 422 && status !== 401) console.error('useStoreRatingForm.send: the store rating was not sent', { order: order.id, status });
      setTrouble(status !== 422 ? 'failed' : refusedField(error, ['text']) ? 'fields' : 'closed');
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

import { keepDraft, keptDraft } from '../account/draft';
import type { Prepared } from '../assistant/chat';
import { originOf } from './origin';
import type { Draft } from './useNewMessage';

/** The customer changed nothing of what the assistant wrote: not a word, not the order that it is about, and no photo came to it. */
const isUntouched = (kept: Draft) => Boolean(kept.prepared) && kept.chosen === undefined && !kept.photo && (['subject', 'message', 'about', 'record'] as const).every((field) => kept[field] === kept.prepared![field]);

/**
 * Puts a message that the assistant prepared into the form of the contact page, and gives the address of that form. The
 * customer reads it there, changes it and sends it. What they had typed there already stays above it; an earlier message of
 * the assistant that they left as it was makes room for this one.
 */
export function prepareMessage({ subject, message, order, product }: Prepared): string {
  const origin = originOf({ order, product }), name = `message.${origin}`, kept = keptDraft<Draft>(name), typed = kept && !isUntouched(kept) ? kept : null;
  const ready = { subject, message, about: order ? 'order' as const : '' as const, record: order ? String(order) : '' };
  keepDraft(name, typed ? {
    ...typed, subject: typed.subject || subject,
    message: typed.message.includes(message) ? typed.message : [typed.message, message].filter(Boolean).join('\n\n'),
  } satisfies Draft : { ...ready, photo: null, prepared: ready } satisfies Draft);
  return `/contact?${[origin, 'new'].filter(Boolean).join('&')}`;
}

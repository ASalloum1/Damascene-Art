import { keepDraft, keptDraft } from '../account/draft';
import { originOf } from './origin';
import type { Draft } from './useNewMessage';

/**
 * Puts a message that the assistant prepared into the form of the contact page, and gives the address of that form. The
 * customer reads it there, changes it and sends it. What they had typed there already stays above it; an earlier message of
 * the assistant that they left as it was makes room for this one.
 */
export function prepareMessage({ subject, message, order }: { subject: string; message: string; order: number | null }): string {
  const origin = originOf({ order }), name = `message.${origin}`, kept = keptDraft<Draft>(name);
  const typed = kept?.prepared === kept?.message && kept?.chosen === undefined ? null : kept;
  keepDraft(name, typed ? {
    ...typed, subject: typed.subject || subject,
    message: typed.message.includes(message) ? typed.message : [typed.message, message].filter(Boolean).join('\n\n'),
  } satisfies Draft : { subject, message, about: order ? 'order' : '', record: order ? String(order) : '', photo: null, prepared: message } satisfies Draft);
  return `/contact?${[origin, 'new'].filter(Boolean).join('&')}`;
}

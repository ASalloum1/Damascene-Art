import { apiErrorMessage } from '@shared/apiErrorMessages.mjs';
import type { Lang } from './lang';

/** An answer of the server that is not a success. `message` is the server's own text and stays in the logs. `wait`: the seconds until a limit lets the next request through. */
export class ApiError extends Error {
  constructor(readonly status: number, readonly code: string | null, message: string, readonly body: Record<string, unknown>, readonly wait: number | null = null) { super(message); }
}

type Words = Record<string | number, [ar: string, en: string]>;
/** What a page can say better than the general words: by the server's code, by a refused field, or by the HTTP status. */
export type ErrorWords = { byCode?: Words; byField?: Words; byStatus?: Words; fallback?: [ar: string, en: string] };

const inLang = (words: Words | undefined, lang: Lang) => words && Object.fromEntries(Object.entries(words).map(([key, pair]) => [key, pair[lang === 'ar' ? 0 : 1]]));

/**
 * What to show for a failed request, in the customer's language. Keep the error in state and word it while rendering,
 * so it follows a change of language. A request that never reached the server is a TypeError (Fetch standard).
 */
export function errorText(error: unknown, lang: Lang, words: ErrorWords = {}): string {
  const failure = error instanceof ApiError ? { status: error.status, body: error.body } : { status: error instanceof TypeError ? 0 : undefined };
  return apiErrorMessage(failure, {
    lang, byCode: inLang(words.byCode, lang), byField: inLang(words.byField, lang), byStatus: inLang(words.byStatus, lang) as Record<number | '5xx', string> | undefined, fallback: words.fallback?.[lang === 'ar' ? 0 : 1],
  });
}

/** The field a request was refused for, among `fields`, or null. The first one the server names. */
export function refusedField<T extends string>(error: unknown, fields: readonly T[]): T | null {
  const errors = error instanceof ApiError && error.status === 422 ? error.body.errors : null;
  if (!errors || typeof errors !== 'object') return null;
  return (Object.keys(errors).find((field) => (fields as readonly string[]).includes(field)) as T | undefined) ?? null;
}

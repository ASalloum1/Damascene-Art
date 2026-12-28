import { focusFirstInvalid } from '@shared/focusFirstInvalid.mjs';
import { toLatinDigits } from '@shared/toLatinDigits.mjs';
import { useEffect, useRef, useState, type SyntheticEvent } from 'react';
import { ApiError, errorText, type ErrorWords } from '../lib/answer';
import { useLang } from '../lib/lang';
import { useToast } from '../lib/toast';
import { forgetDraft, keepDraft, keptDraft } from './draft';
import type { FieldProps } from './fields';
import { cancelEmailChange, checkProfile, PROFILE_FIELDS, saveProfile, sendEmailLink, troublesFrom, type Profile, type ProfileField, type ProfileForm, type Troubles, type useAccount } from './profile';
import { useFocusNext } from './useFocusNext';
import { ACCOUNT_COPY } from './words/account';

/** What is changed at one time: the name, or one of the others. */
export const DETAIL_PARTS = { name: ['first_name', 'last_name'], email: ['email'], phone: ['phone'], address: ['address'] } as const satisfies Record<string, readonly ProfileField[]>;
export type DetailPart = keyof typeof DETAIL_PARTS;
const PARTS = Object.keys(DETAIL_PARTS) as DetailPart[];
const draftOf = (part: DetailPart) => `details.${part}`;
const LTR = new Set<ProfileField>(['email', 'phone']);
const EMAIL_ERRORS: ErrorWords = { byStatus: { 429: [ACCOUNT_COPY.ar.emailChange.tooMany, ACCOUNT_COPY.en.emailChange.tooMany] } };

/** The personal details: read first, and changed one part at a time when the customer asks for it. `useDetailsForm` is the form of that part. */
export function useDetails({ data, failed, error, retry }: ReturnType<typeof useAccount>) {
  const { lang } = useLang();
  const words = ACCOUNT_COPY[lang];
  // What was typed before the customer left the page is there again when they come back.
  const [open, setOpen] = useState<{ part: DetailPart; asked: boolean } | null>(() => { const part = PARTS.find((one) => keptDraft(draftOf(one))); return part ? { part, asked: false } : null; });
  const [saved, setSaved] = useState<'saved' | 'savedEmailWaiting' | null>(null);
  const { place, focus } = useFocusNext<DetailPart>();
  const person = data?.profile ?? null, waits = person?.pending_email ?? null;
  // Once the new email is confirmed, elsewhere too, nothing waits any more.
  const said = saved === 'savedEmailWaiting' && !waits ? null : saved;
  const close = () => { if (open) focus(open.part); setOpen(null); };
  return {
    state: person ? 'ready' as const : failed ? 'failed' as const : 'loading' as const,
    problem: !person && failed ? errorText(error, lang) : null, retry, person,
    /** What the account says now. `value` is null where nothing was given: phone and address may be empty. */
    facts: PROFILE_FIELDS.map((field) => ({ field, name: words.fields[field], value: person?.[field] || null, ltr: LTR.has(field) })),
    /** The part that is being changed, or null. Another one can be opened meanwhile: what was typed in the first is kept. */
    editing: person && (open?.part ?? null), edit: (part: DetailPart) => { setSaved(null); setOpen({ part, asked: true }); },
    /** The ref of the control that starts the change of a part. It gets the focus back when the form closes. */
    editControl: place,
    /** For a polite status that is always on the page: that it was saved, and whether a new email waits. '' when there is nothing to say. */
    said: said ? words.status[said] : '',
    /** The new email whose link nobody opened yet, for `useWaitingEmail`. */
    waitingEmail: waits,
    /** For `useDetailsForm` and `useWaitingEmail`. */
    way: { focusFirst: open?.asked ?? false, close, done: (emailWaits: boolean) => { setSaved(emailWaits ? 'savedEmailWaiting' : 'saved'); close(); }, waitOver: () => focus('email'), quiet: () => setSaved(null) },
  };
}
export type DetailsWay = ReturnType<typeof useDetails>['way'];

const KIND: Record<ProfileField, Pick<FieldProps, 'autoComplete' | 'type' | 'required'>> = {
  first_name: { autoComplete: 'given-name', required: true }, last_name: { autoComplete: 'family-name', required: true },
  email: { autoComplete: 'email', type: 'email', required: true }, phone: { autoComplete: 'tel', type: 'tel', required: false }, address: { autoComplete: 'street-address', required: false },
};

/** Changing one part of the details: only its fields are checked and sent. Mounted with `key={part}` while `details.editing` names it. */
export function useDetailsForm(person: Profile, part: DetailPart, way: DetailsWay) {
  const { lang } = useLang();
  const words = ACCOUNT_COPY[lang];
  // Only what was typed. A field nobody touched follows the account, so an email confirmed in another tab shows here too.
  const fields: readonly ProfileField[] = DETAIL_PARTS[part], draft = draftOf(part);
  const [typed, setTyped] = useState<Partial<ProfileForm>>(() => keptDraft(draft) ?? {});
  const [troubles, setTroubles] = useState<Troubles<ProfileField>>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [kept, setKept] = useState(() => Object.keys(typed).length > 0);
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => { if (Object.keys(typed).length) keepDraft(draft, typed); else forgetDraft(draft); }, [draft, typed]);

  const value = (field: ProfileField) => typed[field] ?? person[field] ?? '';
  const change = (field: ProfileField, next: string) => {
    if (busy) return;
    setTyped((now) => { const all = { ...now, [field]: next }; if (next === (person[field] ?? '')) delete all[field]; return all; });
    setTroubles((now) => ({ ...now, [field]: undefined }));
  };
  const hint = person.pending_email ? `${words.emailChange.hintWaiting} \u2066${person.pending_email}\u2069` : words.emailChange.hint;
  const errorOf = (field: ProfileField) => {
    const trouble = troubles[field];
    return trouble && (trouble === 'required' && field in words.requiredIn ? words.requiredIn[field as keyof typeof words.requiredIn] : words.fieldErrors[trouble]);
  };
  const save = async (event: SyntheticEvent) => {
    event.preventDefault();
    if (busy) return;
    const whole = Object.fromEntries(PROFILE_FIELDS.map((field) => [field, value(field)])) as ProfileForm;
    const checked = checkProfile(whole), found = Object.fromEntries(fields.flatMap((field) => (checked[field] ? [[field, checked[field]]] : []))) as typeof checked;
    setTroubles(found); setFailure(null);
    if (Object.keys(found).length) { focusFirstInvalid(form); return; }
    const next: Partial<ProfileForm> = Object.fromEntries(fields.map((field) => [field, whole[field].trim()])), newEmail = next.email !== undefined && next.email !== person.email;
    if (next.email !== undefined && !newEmail) { forgetDraft(draft); way.close(); return; } // sent again, it would ask for a new link
    setBusy(true);
    try {
      const { pending_email } = await saveProfile(next);
      forgetDraft(draft);
      way.done(newEmail && Boolean(pending_email));
    } catch (error) {
      setBusy(false);
      const refused = troublesFrom<ProfileField>(error);
      if (refused && fields.some((field) => refused[field])) { setTroubles(refused); focusFirstInvalid(form); return; }
      if (!(error instanceof ApiError && error.status === 401)) console.error('useDetailsForm.save: the profile was not saved', error);
      setFailure(errorText(error, lang, newEmail ? EMAIL_ERRORS : {}));
    }
  };
  return {
    /** For the <form>, with `noValidate`. */
    form, save, busy, fields,
    field: (field: ProfileField): FieldProps => ({
      ...KIND[field], optional: !KIND[field].required, name: field, label: words.fields[field], hint: field === 'email' ? hint : undefined, error: errorOf(field),
      value: value(field), onChange: (event) => change(field, LTR.has(field) ? toLatinDigits(event.target.value) : event.target.value), readOnly: busy, autoFocus: way.focusFirst && field === fields[0],
    }),
    /** One sentence about the whole form, beside what each field says. */
    trouble: Object.values(troubles).some(Boolean) ? words.status.checkFields : null,
    /** Why it was not saved, beside the button until the next try. */
    failure,
    /** The form opened with what was typed on an earlier visit. */
    kept,
    /** Throws away what was typed. */
    cancel: () => { if (busy) return; forgetDraft(draft); setKept(false); way.close(); },
  };
}

/** The new email until its link is opened. The page never says whether that address has an account already (ADR 0055). */
export function useWaitingEmail(email: string, way: DetailsWay) {
  const { lang } = useLang();
  const words = ACCOUNT_COPY[lang].emailChange;
  const say = useToast();
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const run = async (work: () => Promise<Profile>, cancels: boolean) => {
    if (busy) return;
    setBusy(true); setFailure(null); way.quiet();
    try {
      const { pending_email } = await work();
      // Confirmed meanwhile: the page shows that, and no new link is on its way.
      if (cancels || pending_email) say({ kind: cancels ? 'done' : 'info', text: cancels ? words.cancelled : words.resent });
      if (!pending_email) way.waitOver();
    } catch (error) {
      console.error('useWaitingEmail.run: the request failed', error);
      setFailure(errorText(error, lang, EMAIL_ERRORS));
    }
    setBusy(false);
  };
  /** Both answer with a toast, or with `failure` beside them until the next try. While `busy` they do nothing: mark them `aria-disabled`, not `disabled`, so that the focus stays. */
  return { busy, failure, sendAgain: () => void run(() => sendEmailLink(email), false), cancelChange: () => void run(cancelEmailChange, true) };
}

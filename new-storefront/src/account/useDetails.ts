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

const DRAFT = 'details';
const LTR = new Set<ProfileField>(['email', 'phone']);
const EMAIL_ERRORS: ErrorWords = { byStatus: { 429: [ACCOUNT_COPY.ar.emailChange.tooMany, ACCOUNT_COPY.en.emailChange.tooMany] } };

/** The personal details: read first, changed when the customer asks for it. `useDetailsForm` is the form. */
export function useDetails({ data, failed, error, retry }: ReturnType<typeof useAccount>) {
  const { lang } = useLang();
  const words = ACCOUNT_COPY[lang];
  // What was typed before the customer left the page is there again when they come back.
  const [editing, setEditing] = useState<'no' | 'asked' | 'kept'>(() => (keptDraft(DRAFT) ? 'kept' : 'no'));
  const [saved, setSaved] = useState<'saved' | 'savedEmailWaiting' | null>(null);
  const { place, focus } = useFocusNext<'edit'>();
  const person = data?.profile ?? null, waits = person?.pending_email ?? null;
  // Once the new email is confirmed, elsewhere too, nothing waits any more.
  const said = saved === 'savedEmailWaiting' && !waits ? null : saved;
  const close = () => { focus('edit'); setEditing('no'); };
  return {
    state: person ? 'ready' as const : failed ? 'failed' as const : 'loading' as const,
    problem: !person && failed ? errorText(error, lang) : null, retry, person,
    /** What the account says now. `value` is null where nothing was given: phone and address may be empty. */
    facts: PROFILE_FIELDS.map((field) => ({ field, name: words.fields[field], value: person?.[field] || null, ltr: LTR.has(field) })),
    editing: person !== null && editing !== 'no', edit: () => { setSaved(null); setEditing('asked'); },
    /** The ref of the control that starts the change. It gets the focus back when the form closes. */
    editControl: place('edit'),
    /** For a polite status that is always on the page: that it was saved, and whether a new email waits. '' when there is nothing to say. */
    said: said ? words.status[said] : '',
    /** The new email whose link nobody opened yet, for `useWaitingEmail`. */
    waitingEmail: waits,
    /** For `useDetailsForm` and `useWaitingEmail`. */
    way: { focusFirst: editing === 'asked', close, done: (emailWaits: boolean) => { setSaved(emailWaits ? 'savedEmailWaiting' : 'saved'); close(); }, waitOver: () => focus('edit'), quiet: () => setSaved(null) },
  };
}
export type DetailsWay = ReturnType<typeof useDetails>['way'];

const KIND: Record<ProfileField, Pick<FieldProps, 'autoComplete' | 'type' | 'required'>> = {
  first_name: { autoComplete: 'given-name', required: true }, last_name: { autoComplete: 'family-name', required: true },
  email: { autoComplete: 'email', type: 'email', required: true }, phone: { autoComplete: 'tel', type: 'tel', required: false }, address: { autoComplete: 'street-address', required: false },
};

/** Changing the details. Mounted while `details.editing` is true. */
export function useDetailsForm(person: Profile, way: DetailsWay) {
  const { lang } = useLang();
  const words = ACCOUNT_COPY[lang];
  const say = useToast();
  // Only what was typed. A field nobody touched follows the account, so an email confirmed in another tab shows here too.
  const [typed, setTyped] = useState<Partial<ProfileForm>>(() => keptDraft(DRAFT) ?? {});
  const [troubles, setTroubles] = useState<Troubles<ProfileField>>({});
  const [busy, setBusy] = useState(false);
  const [kept, setKept] = useState(() => Object.keys(typed).length > 0);
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => { if (Object.keys(typed).length) keepDraft(DRAFT, typed); else forgetDraft(DRAFT); }, [typed]);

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
    const found = checkProfile(whole);
    setTroubles(found);
    if (Object.keys(found).length) { focusFirstInvalid(form); return; }
    const { email, ...rest } = Object.fromEntries(PROFILE_FIELDS.map((field) => [field, whole[field].trim()])) as ProfileForm;
    const newEmail = email !== person.email;
    setBusy(true);
    try {
      const { pending_email } = await saveProfile(newEmail ? { ...rest, email } : rest);
      forgetDraft(DRAFT);
      way.done(newEmail && Boolean(pending_email));
    } catch (error) {
      setBusy(false);
      const refused = troublesFrom<ProfileField>(error);
      if (refused) { setTroubles(refused); focusFirstInvalid(form); return; }
      if (!(error instanceof ApiError && error.status === 401)) console.error('useDetailsForm.save: the profile was not saved', error);
      say({ kind: 'error', text: errorText(error, lang, newEmail ? EMAIL_ERRORS : {}) });
    }
  };
  return {
    /** For the <form>, with `noValidate`. */
    form, save, busy,
    field: (field: ProfileField): FieldProps => ({
      ...KIND[field], optional: !KIND[field].required, name: field, label: words.fields[field], hint: field === 'email' ? hint : undefined, error: errorOf(field),
      value: value(field), onChange: (event) => change(field, LTR.has(field) ? toLatinDigits(event.target.value) : event.target.value), readOnly: busy, autoFocus: way.focusFirst && field === PROFILE_FIELDS[0],
    }),
    /** One sentence about the whole form, beside what each field says. */
    trouble: Object.values(troubles).some(Boolean) ? words.status.checkFields : null,
    /** The form opened with what was typed on an earlier visit. */
    kept,
    /** Throws away what was typed. */
    cancel: () => { if (busy) return; forgetDraft(DRAFT); setKept(false); way.close(); },
  };
}

/** The new email until its link is opened. The page never says whether that address has an account already (ADR 0055). */
export function useWaitingEmail(email: string, way: DetailsWay) {
  const { lang } = useLang();
  const words = ACCOUNT_COPY[lang].emailChange;
  const say = useToast();
  const [busy, setBusy] = useState(false);
  const run = async (work: () => Promise<Profile>, cancels: boolean) => {
    if (busy) return;
    setBusy(true); way.quiet();
    try {
      const { pending_email } = await work();
      // Confirmed meanwhile: the page shows that, and no new link is on its way.
      if (cancels || pending_email) say({ kind: cancels ? 'done' : 'info', text: cancels ? words.cancelled : words.resent });
      if (!pending_email) way.waitOver();
    } catch (error) {
      console.error('useWaitingEmail.run: the request failed', error);
      say({ kind: 'error', text: errorText(error, lang, EMAIL_ERRORS) });
    }
    setBusy(false);
  };
  /** Both answer with a toast. While `busy` they do nothing: mark them `aria-disabled`, not `disabled`, so that the focus stays. */
  return { busy, sendAgain: () => void run(() => sendEmailLink(email), false), cancelChange: () => void run(cancelEmailChange, true) };
}

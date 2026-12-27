import { focusFirstInvalid } from '@shared/focusFirstInvalid.mjs';
import { useRef, useState, type SyntheticEvent } from 'react';
import { ApiError, errorText } from '../lib/answer';
import { clearCustomer, notifyCustomerChange } from '../lib/customer';
import { useLang } from '../lib/lang';
import { disconnectRealtime } from '../lib/realtime';
import { useSession } from '../lib/session';
import { useToast } from '../lib/toast';
import { PASSWORD_COPY } from '../sign-in/words/password';
import type { FieldProps } from './fields';
import { changePassword, checkPassword, sendPasswordLink, troublesFrom, type PasswordForm, type Troubles } from './profile';
import { useFocusNext } from './useFocusNext';
import { ACCOUNT_COPY } from './words/account';

export const PASSWORD_FIELDS = ['current_password', 'password', 'password_confirmation'] as const;
export type PasswordField = (typeof PASSWORD_FIELDS)[number];
const EMPTY: PasswordForm = { current_password: '', password: '', password_confirmation: '' };

/** False for a customer who came with Google and has no password yet: `useFirstPassword`. Otherwise `usePasswordChange`. */
export const useHasPassword = () => useSession().user?.has_password !== false;

/** Whether the form for a new password is open. */
export function usePasswordChange() {
  const [open, setOpen] = useState(false);
  const { place, focus } = useFocusNext<'open'>();
  return {
    open, start: () => setOpen(true), close: () => { setOpen(false); focus('open'); },
    /** The ref of the control that opens the form. It gets the focus back when the form closes. */
    openControl: place('open'),
  };
}

/** Mounted while the form is open: what was typed goes when it closes. A saved password ends every session of the account, this one too, and opens the sign-in page. */
export function usePasswordForm() {
  const { lang } = useLang();
  const words = ACCOUNT_COPY[lang];
  const say = useToast();
  const [typed, setTyped] = useState(EMPTY);
  const [troubles, setTroubles] = useState<Troubles<PasswordField>>({});
  const [refused, setRefused] = useState(false); // by the server, so the password has not changed
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const show = (found: typeof troubles, byServer: boolean) => { setTroubles(found); setRefused(byServer); focusFirstInvalid(form); };
  const change = (field: PasswordField, value: string) => { if (busy) return; setTyped((now) => ({ ...now, [field]: value })); setTroubles((now) => ({ ...now, [field]: undefined })); };
  const save = async (event: SyntheticEvent) => {
    event.preventDefault();
    if (busy) return;
    setFailure(null);
    const found = checkPassword(typed);
    if (Object.keys(found).length) { show(found, false); return; }
    setBusy(true);
    try {
      await changePassword(typed);
      say({ kind: 'done', text: words.status.changed, lasts: 8000 });
      disconnectRealtime();
      clearCustomer(); // which opens the sign-in page
      notifyCustomerChange();
    } catch (error) {
      setBusy(false);
      const wrong = troublesFrom<PasswordField>(error);
      if (wrong) { show(wrong, true); return; }
      console.error('usePasswordForm.save: the password did not change', { status: error instanceof ApiError ? error.status : 0 });
      setFailure(errorText(error, lang));
    }
  };
  return {
    /** For the <form>, with `noValidate`. */
    form, save, busy,
    field: (field: PasswordField): FieldProps => ({
      name: field, type: 'password', autoComplete: field === 'current_password' ? 'current-password' : 'new-password', label: words.fields[field], hint: field === 'password' ? words.passwordHint : undefined,
      error: troubles[field] && words.fieldErrors[troubles[field]], value: typed[field], onChange: (event) => change(field, event.target.value), required: true, readOnly: busy, autoFocus: field === 'current_password',
    }),
    /** One sentence about the whole form: what to check, that the password is still the old one, or why it was not saved. */
    trouble: Object.values(troubles).some(Boolean) ? (refused ? words.status.notChanged : words.status.checkFields) : failure,
  };
}

/** The first password is chosen behind an emailed link, which proves that the inbox is theirs (ADR 0057). */
export function useFirstPassword() {
  const { lang } = useLang();
  const words = PASSWORD_COPY[lang].first;
  const { user } = useSession();
  const say = useToast();
  const [sent, setSent] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const email = user?.email ?? null, sentTo = sent === email ? sent : null; // the link stops working when the account gets another email
  const send = async () => {
    if (busy) return;
    setBusy(true); setFailure(null);
    try {
      await sendPasswordLink();
      if (sentTo) say({ kind: 'done', text: words.sentAgain }); // what the page says would look the same as before
      setSent(email);
    } catch (error) {
      console.error('useFirstPassword.send: the link was not sent', { status: error instanceof ApiError ? error.status : 0 });
      setFailure(errorText(error, lang, { byStatus: { 429: [PASSWORD_COPY.ar.first.tooMany, PASSWORD_COPY.en.first.tooMany] } }));
    }
    setBusy(false);
  };
  return {
    /** The email that the link went to, or null: not asked for yet. Say it in a polite status that is always on the page. */
    sentTo,
    /** Why no link was sent, beside the button until the next try. */
    failure,
    /** While `busy` it does nothing: mark the control `aria-disabled`, not `disabled`. */
    send: () => void send(), busy, words,
  };
}

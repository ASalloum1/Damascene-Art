import { useState, type ChangeEvent, type SyntheticEvent } from 'react';
import { ApiError } from '../lib/api';

export type AccountField = 'first_name' | 'last_name' | 'email' | 'phone' | 'password' | 'password_confirmation';
/** What is wrong with a field, worded by fieldWords() in AccountField.tsx. */
export type FieldTrouble = 'required' | 'email' | 'emailTooLong' | 'short' | 'mismatch' | 'tooLong' | 'invalid';
type Values = Partial<Record<AccountField, string>>;
type Troubles = Partial<Record<AccountField, FieldTrouble>>;

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const SHORTEST_PASSWORD = 8;

/** The refused fields of a 422. The server's rule codes stay the same when its language changes. */
function fromServer(codes: Record<string, string>, fields: readonly AccountField[]) {
  const troubles: Troubles = {};
  for (const [name, code] of Object.entries(codes)) {
    const field = fields.find((one) => one === name);
    if (!field) continue;
    if (field === 'email' && code === 'invalid') troubles.email = 'email';
    else if (code === 'too_long') troubles[field] = field === 'email' ? 'emailTooLong' : 'tooLong';
    else if (code === 'too_short') troubles[field] = 'short';
    else if (code === 'mismatch') troubles.password_confirmation = 'mismatch';
    else troubles[field] = code === 'required' ? code : 'invalid';
  }
  return troubles;
}

function check(values: Values) {
  const troubles: Troubles = {};
  for (const [field, value] of Object.entries(values)) if (!value.trim()) troubles[field as AccountField] = 'required';
  if (values.email !== undefined && !troubles.email && !EMAIL.test(values.email.trim())) troubles.email = 'email';
  if (values.password !== undefined && !troubles.password && values.password.length < SHORTEST_PASSWORD) troubles.password = 'short';
  if (!troubles.password_confirmation && values.password_confirmation !== values.password) troubles.password_confirmation = 'mismatch';
  return troubles;
}

type Options = {
  send: (values: Values) => Promise<unknown>; onSaved: (values: Values) => void | Promise<void>;
  /** Gives true for an answer that is no error of the form. */
  onRefused?: (error: ApiError) => boolean;
};
/** A form that signs a customer up or takes a new password, by the server's own rules. `failure` is 'fields' when a field says what is wrong. */
export function useAccountForm(fields: readonly AccountField[], { send, onSaved, onRefused }: Options) {
  const [values, setValues] = useState<Values>(() => Object.fromEntries(fields.map((field) => [field, ''])));
  const [troubles, setTroubles] = useState<Troubles>({});
  const [failure, setFailure] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);

  /** First what is missing, then the first other trouble, in the order of the form. */
  const show = (form: HTMLFormElement, found: Troubles) => {
    setTroubles(found);
    const order = fields.filter((field) => found[field]), first = order.find((field) => found[field] === 'required') ?? order[0];
    if (first) requestAnimationFrame(() => (form.elements.namedItem(first) as HTMLElement | null)?.focus());
    return Boolean(first);
  };
  const change = (field: AccountField) => (event: ChangeEvent<HTMLInputElement>) => {
    const { value } = event.target;
    setValues((now) => ({ ...now, [field]: value }));
    setTroubles((now) => ({ ...now, [field]: undefined }));
  };
  const submit = async (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    setFailure(null);
    if (show(form, check(values))) { setFailure('fields'); return; }
    setBusy(true);
    try {
      await send(values);
      await onSaved(values);
    } catch (error) {
      const refused = error instanceof ApiError ? error : null;
      if (refused?.status === 422 && show(form, fromServer((refused.body.error_codes ?? {}) as Record<string, string>, fields))) setFailure('fields');
      else if (!refused || !onRefused?.(refused)) { console.error('useAccountForm.submit: the form was not saved', { status: refused?.status ?? 0 }); setFailure(error); }
    }
    setBusy(false);
  };
  return { values, troubles, failure, busy, change, submit };
}

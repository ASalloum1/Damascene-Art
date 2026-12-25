import { useEffect } from 'react';
import { useNavigate } from 'react-router';
import { errorText } from '../lib/answer';
import { api } from '../lib/api';
import { customerSession, onCustomerSession } from '../lib/customer';
import { useLang } from '../lib/lang';
import { useWayBack, type WayBack } from '../lib/places';
import { useTitle } from '../lib/title';
import { useAccountForm, type AccountField, type AccountForm, type Values } from './useAccountForm';
import { AUTH_COPY } from './words/auth';

const FIELDS = ['first_name', 'last_name', 'email', 'phone', 'password', 'password_confirmation'] as const satisfies readonly AccountField[];

/** What was typed, without the passwords, for somebody who goes to another page and back or corrects a wrong address. In memory only, until somebody signs in here. */
let typed: Values = {};
onCustomerSession(() => { if (customerSession().user) typed = {}; });

export type Registering = {
  form: AccountForm;
  /** Why the account was not made, or that some fields are wrong. */
  problem: string | null;
  /** The page to come back to: give it as `state` to the link to sign-in. */
  way: WayBack;
};
/** Making an account. The server answers the same for an address that already has one, so the next page is the same too (ADR 0055). Sets the browser's title. */
export function useRegister(): Registering {
  const { lang } = useLang(), words = AUTH_COPY[lang].register;
  const { state: way } = useWayBack(), go = useNavigate();
  useTitle(words.title);
  const form = useAccountForm(FIELDS, {
    start: typed,
    send: ({ password, password_confirmation, ...rest }) => {
      const person = Object.fromEntries(Object.entries(rest).map(([field, value]) => [field, value.trim()]));
      return api('/customers/register', { method: 'POST', guest: true, body: { name: `${person.first_name} ${person.last_name}`, ...person, password, password_confirmation } });
    },
    onSaved: (values) => void go('/check-email', { state: { ...way, email: values.email!.trim() } }),
  });
  const { first_name, last_name, email, phone } = form.values;
  useEffect(() => { typed = { first_name, last_name, email, phone }; }, [first_name, last_name, email, phone]);
  const say = (name: 'rate_limited' | 'failed'): [string, string] => [AUTH_COPY.ar.register.errors[name], AUTH_COPY.en.register.errors[name]];
  return { form, way, problem: form.failure === null ? null : form.failure === 'fields' ? words.errors.fields : errorText(form.failure, lang, { byStatus: { 429: say('rate_limited') }, fallback: say('failed') }) };
}

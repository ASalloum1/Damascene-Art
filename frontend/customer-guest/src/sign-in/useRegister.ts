import { useEffect, useRef, useState, type RefObject, type SyntheticEvent } from 'react';
import { useNavigate } from 'react-router';
import { errorText } from '../lib/answer';
import { api } from '../lib/api';
import { customerSession, onCustomerSession } from '../lib/customer';
import { useLang } from '../lib/lang';
import { keepWay, useWayBack, type WayBack } from '../lib/places';
import { useTitle } from '../lib/title';
import { useStepHistory } from '../requests/useStepHistory';
import { useAccountForm, type AccountField, type AccountForm, type Values } from './useAccountForm';
import { AUTH_COPY } from './words/auth';

const FIELDS = ['first_name', 'last_name', 'email', 'phone', 'password', 'password_confirmation'] as const satisfies readonly AccountField[];
/** At most five fields at a time: first who the customer is, then the password. */
export const REGISTER_STEPS = [FIELDS.slice(0, 4), FIELDS.slice(4)] as const;

/** What was typed, without the passwords, for somebody who goes to another page and back or corrects a wrong address. In memory only, until somebody signs in here. */
let typed: Values = {};
onCustomerSession(() => { if (customerSession().user) typed = {}; });

export type Registering = {
  form: AccountForm;
  /** The open step of REGISTER_STEPS. Back in the browser goes from the second to the first, and what was typed stays. */
  step: 0 | 1;
  /** For the `<form>`: goes on to the password, or sends. */
  submit: (event: SyntheticEvent<HTMLFormElement>) => void;
  /** Back to the first step. */
  back: () => void;
  /** For the heading, with `tabIndex={-1}`: it takes the focus when the step changes. */
  head: RefObject<HTMLHeadingElement | null>;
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
  const [step, setStep] = useState<0 | 1>(0), head = useRef<HTMLHeadingElement>(null);
  const form = useAccountForm(FIELDS, {
    start: typed,
    send: ({ password, password_confirmation, ...rest }) => {
      const person = Object.fromEntries(Object.entries(rest).map(([field, value]) => [field, value.trim()]));
      return api('/customers/register', { method: 'POST', guest: true, body: { name: `${person.first_name} ${person.last_name}`, ...person, password, password_confirmation } });
    },
    onWrong: (field) => { if (step === 1 && REGISTER_STEPS[0].includes(field)) history.back(1, 0, () => setStep(0)); },
    onSaved: (values) => { keepWay(way); void go('/check-email', { state: { ...way, email: values.email!.trim() } }); },
  });
  const { first_name, last_name, email, phone } = form.values;
  useEffect(() => { typed = { first_name, last_name, email, phone }; }, [first_name, last_name, email, phone]);
  const show = (next: 0 | 1) => { setStep(next); requestAnimationFrame(() => head.current?.focus()); };
  const history = useStepHistory(0, (to) => { const next = to === 1 && form.values.email ? 1 : 0; show(next); return next; });
  const submit = (event: SyntheticEvent<HTMLFormElement>) => {
    if (step === 1) { void form.submit(event); return; }
    event.preventDefault();
    if (!form.ready(event.currentTarget, REGISTER_STEPS[0])) return;
    history.push(1);
    show(1);
  };
  const back = () => history.back(1, 0, () => show(0));
  const say = (name: 'rate_limited' | 'failed'): [string, string] => [AUTH_COPY.ar.register.errors[name], AUTH_COPY.en.register.errors[name]];
  return { form, step, submit, back, head, way, problem: form.failure === null ? null : form.failure === 'fields' ? words.errors.fields : errorText(form.failure, lang, { byStatus: { 429: say('rate_limited') }, fallback: say('failed') }) };
}

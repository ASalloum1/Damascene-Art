import { useLang } from '../lib/lang';
import { Field } from '../parts/Field';
import type { AccountField as Name, useAccountForm } from './useAccountForm';
import { AUTH_COPY } from './words/auth';

const KIND: Record<Name, { label: 'firstName' | 'lastName' | 'email' | 'phone' | 'password' | 'confirm'; type?: string; autoComplete: string }> = {
  first_name: { label: 'firstName', autoComplete: 'given-name' }, last_name: { label: 'lastName', autoComplete: 'family-name' },
  email: { label: 'email', type: 'email', autoComplete: 'email' }, phone: { label: 'phone', type: 'tel', autoComplete: 'tel' },
  password: { label: 'password', type: 'password', autoComplete: 'new-password' }, password_confirmation: { label: 'confirm', type: 'password', autoComplete: 'new-password' },
};

/** One field of register or of a new password: its name, its rules and what is wrong with it. */
export function AccountField({ of, name }: { of: ReturnType<typeof useAccountForm>; name: Name }) {
  const { lang } = useLang();
  const words = AUTH_COPY[lang].register, { label, ...kind } = KIND[name], trouble = of.troubles[name];
  return (
    <Field {...kind} name={name} label={words[label]} hint={name === 'password' ? words.passwordHint : undefined} error={trouble && words.field[trouble]}
      placeholder={name === 'email' ? 'email@example.com' : name === 'phone' ? '0987654321' : undefined}
      value={of.values[name]} onChange={of.change(name)} disabled={of.busy} required />
  );
}

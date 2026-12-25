import { useLang } from '../lib/lang';
import { Field } from '../parts/Field';
import { accountField, type AccountField as Name, type AccountForm } from './useAccountForm';

/** One field of register or of a new password: its name, its rules and what is wrong with it. */
export function AccountField({ of, name }: { of: AccountForm; name: Name }) {
  return <Field {...accountField(of, name, useLang().lang)} />;
}

import { Link } from 'react-router';
import { useLang } from '../lib/lang';
import { Field } from '../parts/Field';
import { Trouble } from '../sign-in/Trouble';
import { accountField } from '../sign-in/useAccountForm';
import { useAddressToken } from '../sign-in/useEmailedLink';
import { useNewPassword } from '../sign-in/useNewPassword';
import { PASSWORD_COPY } from '../sign-in/words/password';
import { Enter } from './Enter';

function NewPassword({ token }: { token: string }) {
  const { lang } = useLang(), { reset, over: gone } = PASSWORD_COPY[lang];
  const { over, form, problem, head } = useNewPassword(token);
  if (over) return <Enter key="page" head={head} title={gone.title} lines={[gone.line]}><Link className="solid" to="/forgot-password">{gone.askAgain}</Link></Enter>;
  return (
    <Enter key="page" head={head} title={reset.title} near={0.68} lines={[reset.line]}>
      <form onSubmit={(event) => void form.submit(event)} noValidate>
        <Field {...accountField(form, 'password', lang)} />
        <Field {...accountField(form, 'password_confirmation', lang)} />
        <Trouble>{problem}</Trouble>
        <button className="solid" aria-disabled={form.busy || undefined}>{form.busy ? reset.saving : reset.save}</button>
      </form>
    </Enter>
  );
}
export function ResetPassword() {
  const token = useAddressToken();
  return <NewPassword key={token} token={token} />;
}

import { Link } from 'react-router';
import { useLang } from '../lib/lang';
import { AccountField } from './AccountField';
import { AuthPage } from './AuthPage';
import { Trouble } from './Trouble';
import { useAddressToken } from './useEmailedLink';
import { useNewPassword } from './useNewPassword';
import { PASSWORD_COPY } from './words/password';

export function ResetPassword() {
  const token = useAddressToken();
  return <NewPassword key={token} token={token} />;
}

function NewPassword({ token }: { token: string }) {
  const { reset, over: gone } = PASSWORD_COPY[useLang().lang], { head, over, form, problem } = useNewPassword(token);
  if (over) return <AuthPage live head={head} title={gone.title} lines={[gone.line]}><Link className="solid" to="/forgot-password">{gone.askAgain}</Link></AuthPage>;
  return (
    <AuthPage live head={head} title={reset.title} lines={[reset.line]}>
      <form onSubmit={form.submit} noValidate>
        <AccountField of={form} name="password" /><AccountField of={form} name="password_confirmation" />
        <Trouble>{problem}</Trouble>
        <button className="solid" aria-disabled={form.busy}>{form.busy ? reset.saving : reset.save}</button>
      </form>
    </AuthPage>
  );
}

import { Link } from 'react-router';
import { useLang } from '../lib/lang';
import { useAddressToken, useEmailConfirmation } from '../sign-in/useEmailedLink';
import { CONFIRM_EMAIL_COPY } from '../sign-in/words/confirm-email';
import { Enter } from './Enter';

function Confirmation({ token }: { token: string }) {
  const { lang } = useLang(), words = CONFIRM_EMAIL_COPY[lang];
  const { state, title, line, again, signOut, head } = useEmailConfirmation(token);
  return (
    <Enter live head={head} title={title} lines={[line]} near={state === 'already_confirmed' ? 1 : state === 'working' || state === 'failed' ? 0.8 : 0.3} answers>
      {again ? <button type="button" className="solid" onClick={again}>{words.retry}</button>
        : state === 'other_account' ? <button type="button" className="solid" onClick={signOut}>{words.signOut}</button>
          : state !== 'working' && <Link className="solid" to="/account">{words.account}</Link>}
    </Enter>
  );
}
export function ConfirmEmail() {
  const token = useAddressToken();
  return <Confirmation key={token} token={token} />;
}

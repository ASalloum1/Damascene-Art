import { Link } from 'react-router';
import { useLang } from '../lib/lang';
import { EmailedLink } from './EmailedLink';
import { useAddressToken, useEmailConfirmation } from './useEmailedLink';
import { CONFIRM_EMAIL_COPY } from './words/confirm-email';

/** The link sent to a customer's new email. It works signed out and in the account's own session. */
export function ConfirmEmail() {
  const token = useAddressToken();
  return <Opened key={token} token={token} />;
}

function Opened({ token }: { token: string }) {
  const words = CONFIRM_EMAIL_COPY[useLang().lang], { signOut, ...link } = useEmailConfirmation(token);
  const account = <Link className="solid" to="/account">{words.account}</Link>;
  return <EmailedLink link={link} retry={words.retry} answers={{ already_confirmed: account, link_expired: account, link_invalid: account, email_taken: account, other_account: <button className="solid" onClick={signOut}>{words.signOut}</button> }} />;
}

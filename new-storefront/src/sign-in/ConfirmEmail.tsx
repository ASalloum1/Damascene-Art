import { Link, useNavigate } from 'react-router';
import { checkCustomerSession, notifyCustomerChange } from '../lib/customer';
import { useLang } from '../lib/lang';
import { useSignOut } from '../lib/sign-out';
import { useTitle } from '../lib/title';
import { useToast } from '../lib/toast';
import { EmailedLink } from './EmailedLink';
import { CONFIRM_EMAIL_COPY } from './words/confirm-email';

/** The link sent to a customer's new email. It works signed out and in the account's own session. */
export function ConfirmEmail() {
  const { t, lang } = useLang();
  const words = CONFIRM_EMAIL_COPY[lang];
  const say = useToast(), go = useNavigate(), signOut = useSignOut();
  useTitle(t('تأكيد البريد الجديد', 'Confirm your new email'));
  const account = <Link className="solid" to="/account">{words.account}</Link>;
  return (
    <EmailedLink path="/customers/email-confirmation" words={words} retry={words.retry} done="confirmed"
      onDone={() => {
        say({ kind: 'done', text: words.confirmed, lasts: 8000 });
        void checkCustomerSession(); // an account page open in this browser shows the new email
        notifyCustomerChange();
        void go('/login', { replace: true }); // which opens the account when this browser is signed in
      }}
      answers={{ already_confirmed: account, link_expired: account, link_invalid: account, email_taken: account, other_account: <button className="solid" onClick={() => void signOut()}>{words.signOut}</button> }} />
  );
}

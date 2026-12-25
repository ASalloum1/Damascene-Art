import { LogOut } from 'lucide-react';
import { Link } from 'react-router';
import { useLang } from '../lib/lang';
import { PageHead } from '../parts/States';
import '../styles/account.css';
import '../styles/account-pages.css';
import { Details } from './Details';
import { LatestOrders } from './LatestOrders';
import { Password } from './Password';
import { Person } from './Person';
import { useAccountHome } from './useAccountHome';
import { ACCOUNT_COPY } from './words/account';

/** My account. */
export function Account() {
  const { lang } = useLang();
  const words = ACCOUNT_COPY[lang];
  const { person, pages, signOut, signingOut, account, orders } = useAccountHome();
  return (
    <div className="page acct-page">
      <PageHead title={words.title} side={person && <Person person={person} account={account} />} />
      <div className="acct">
        <div className="acct-places">
          <nav aria-label={words.ownPagesLabel}>
            <ul>{pages.map(({ to, name, count, failed }) => <li key={to}><Link to={to}><span>{name}</span> {count !== null ? <b>{count}</b> : failed ? <small>{words.countUnavailable}</small> : null}</Link></li>)}</ul>
          </nav>
          <button type="button" className="quiet" onClick={signOut} aria-disabled={signingOut || undefined}><LogOut aria-hidden /> {signingOut ? words.signingOut : words.signOut}</button>
        </div>
        <div className="acct-parts">
          <LatestOrders orders={orders} />
          <Details account={account} />
          <Password />
        </div>
      </div>
    </div>
  );
}

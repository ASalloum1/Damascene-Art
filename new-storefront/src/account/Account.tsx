import { LogOut } from 'lucide-react';
import { Link } from 'react-router';
import { useLang } from '../lib/lang';
import { useSession } from '../lib/session';
import { useSignOut } from '../lib/sign-out';
import { useTitle } from '../lib/title';
import { useOrders } from '../orders/orders';
import { PageHead } from '../parts/States';
import '../styles/account.css';
import '../styles/account-pages.css';
import { useAccount } from './profile';
import { useAddresses } from './addresses';
import { Details } from './Details';
import { LatestOrders } from './LatestOrders';
import { Password } from './Password';
import { Person } from './Person';
import { useMyReviews } from './reviews';
import { useWishes } from './wishlist';
import { ACCOUNT_COPY } from './words/account';

/** My account. Every part asks the server by itself, so one that fails leaves the others standing. */
export function Account() {
  const { t, lang } = useLang();
  const words = ACCOUNT_COPY[lang];
  useTitle(t('حسابي', 'My Account'));
  const { signingOut } = useSession(), signOut = useSignOut();
  const account = useAccount(), orders = useOrders();
  const wishes = useWishes(), reviews = useMyReviews(), addresses = useAddresses();
  const places = [
    { to: '/orders', name: words.shortcuts.orders, count: orders.data?.length, failed: orders.failed },
    { to: '/wishlist', name: words.shortcuts.wishlist, count: wishes.wishes?.length, failed: wishes.failed },
    { to: '/reviews', name: words.shortcuts.reviews, count: reviews.data && reviews.data.product_reviews.length + reviews.data.store_reviews.length, failed: reviews.failed },
    { to: '/addresses', name: words.shortcuts.addresses, count: addresses.data?.length, failed: addresses.failed },
  ];
  return (
    <div className="page acct-page">
      <PageHead title={words.title} side={<Person account={account} />} />
      <div className="acct">
        <div className="acct-places">
          <nav aria-label={words.shortcutsLabel}>
            <ul>{places.map(({ to, name, count, failed }) => <li key={to}><Link to={to}><span>{name}</span> {count !== undefined ? <b>{count}</b> : failed ? <small>{words.countUnavailable}</small> : null}</Link></li>)}</ul>
          </nav>
          <button type="button" className="quiet" onClick={() => void signOut()} disabled={signingOut}><LogOut aria-hidden /> {signingOut ? t('جارٍ تسجيل الخروج…', 'Signing out…') : words.signOut}</button>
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

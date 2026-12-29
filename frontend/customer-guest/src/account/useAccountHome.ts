import { countWords } from '@shared/countWords.mjs';
import { support } from '../contact/support';
import { useLang } from '../lib/lang';
import { mine, useLoad } from '../lib/load';
import { useSession } from '../lib/session';
import { useSignOut } from '../lib/sign-out';
import { useTitle } from '../lib/title';
import { useOrders } from '../orders/orders';
import { useSentRequests } from '../requests/sentRequests';
import { useAddresses } from './addresses';
import { useAccount } from './profile';
import { useMyReviews } from './reviews';
import { useWishes } from './wishlist';
import { ACCOUNT_COPY } from './words/account';

/** A page of the customer's own things. `text` says how many: «4 طلبات», «لا طلبات بعد», «غير متاح» when that answer failed, '' while it is on its way. */
export type OwnPage = { key: 'orders' | 'wishlist' | 'reviews' | 'addresses' | 'messages'; to: string; name: string; count: number | null; failed: boolean; text: string };
const COUNTED = { orders: 'order', wishlist: 'savedProduct', reviews: 'review', addresses: 'address', messages: 'unreadMessage' } as const;
const PLACES = { orders: '/orders', wishlist: '/wishlist', reviews: '/reviews', addresses: '/addresses', messages: '/contact' } as const;
const unread = () => support.list(new AbortController().signal).then((list) => Number(list.total_unread_count) || 0);

/** The account page. Every part asks the server by itself, so one that fails leaves the others standing. Sets the browser's title. */
export function useAccountHome() {
  const { lang } = useLang();
  const words = ACCOUNT_COPY[lang];
  useTitle(words.title);
  const { user, signingOut } = useSession(), signOut = useSignOut();
  const account = useAccount(), orders = useOrders(), requests = useSentRequests();
  const wishes = useWishes(), reviews = useMyReviews(), addresses = useAddresses();
  const messages = useLoad(user ? mine('unread') : null, unread, 0);
  const page = (key: OwnPage['key'], count: number | undefined, failed: boolean): OwnPage => ({
    key, to: PLACES[key], name: words.ownPages[key], count: count ?? null, failed: count === undefined && failed,
    text: count === 0 ? words.noneYet[key] : count ? countWords(COUNTED[key], count, lang) : failed ? words.countUnavailable : '',
  });
  // The session knows the customer before the account has loaded.
  const who = account.data?.profile ?? user;
  return {
    /** Who is signed in. `phone` is null when there is none. */
    person: who && { name: [who.first_name, who.last_name].filter(Boolean).join(' '), firstName: who.first_name, email: who.email ?? '', phone: who.phone || null },
    pages: [
      // The page of the orders shows the custom orders too.
      page('orders', orders.data && requests.data && orders.data.length + requests.data.length, orders.failed || requests.failed), page('wishlist', wishes.wishes?.length, wishes.failed),
      page('reviews', reviews.data && reviews.data.product_reviews.length + reviews.data.store_reviews.length, reviews.failed), page('addresses', addresses.data?.length, addresses.failed),
      // Counts what the customer has not read yet, not every message.
      page('messages', messages.data, messages.failed),
    ],
    /** Opens the home page. When the server does not answer, the customer stays signed in and a toast says so. */
    signOut: () => { if (!signingOut) void signOut(); }, signingOut,
    /** For `useDetails` and `useProfilePhoto`, and for `useLatestOrders`. */
    account, orders, requests,
  };
}

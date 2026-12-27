import { useCallback } from 'react';
import { useNavigate } from 'react-router';
import { ApiError } from '../lib/api';
import { forgetWay, useWayBack } from '../lib/places';
import { useSession, type User } from '../lib/session';

/** After any way of signing in: the page that asked for it opens again (GuestOnly in Private.tsx), and what the guest wanted to add goes into the cart. */
export function useArrival() {
  const { enter, add } = useSession();
  const { add: wanted } = useWayBack();
  const go = useNavigate();
  return useCallback(async (user: User) => {
    enter(user);
    forgetWay();
    if (!wanted) return;
    const refused = await add(wanted.product, wanted.count).then(() => null, (error) => (error instanceof ApiError && error.code) || 'failed');
    if (refused) void go('/cart', { replace: true, state: { refused } });
  }, [enter, add, wanted, go]);
}

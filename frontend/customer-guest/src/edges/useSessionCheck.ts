import { useSyncExternalStore } from 'react';
import { checkCustomerSession, customerSession, onCustomerSession } from '../lib/customer';
import { useLang } from '../lib/lang';
import { EDGE_COPY } from './words';

/** The question to the server who is signed in, while a page of a customer waits for it. Null: it is answered. */
export function useSessionCheck() {
  const { lang } = useLang(), { status } = useSyncExternalStore(onCustomerSession, customerSession);
  if (status === 'ready') return null;
  return { state: status, line: EDGE_COPY[lang].session[status], retry: status === 'unavailable' ? () => void checkCustomerSession() : undefined };
}

/** The sentence for sign-in after a session came to its end on the server, or in another window, while somebody was signed in here. Null: nobody was, or they signed out here. */
export function useSessionEnded() {
  const { lang } = useLang(), { ended } = useSyncExternalStore(onCustomerSession, customerSession);
  return ended ? EDGE_COPY[lang].ended : null;
}

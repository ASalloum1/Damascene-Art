import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { checkCustomerSession, customerSession } from '../lib/customer';
import { useLang } from '../lib/lang';
import { retryFailed } from '../lib/load';
import { EDGE_COPY } from './words';

const listen = (listener: () => void) => {
  addEventListener('online', listener);
  addEventListener('offline', listener);
  return () => { removeEventListener('online', listener); removeEventListener('offline', listener); };
};
const connected = () => navigator.onLine;
/** Whether the device has a connection at all. True does not promise that the shop can be reached. */
export const useConnected = () => useSyncExternalStore(listen, connected);

const BACK_FOR = 6000;
/**
 * The connection, for the whole site: mount it once. When it comes back, everything that had failed is asked for again, and
 * `back` is true for a few seconds. `line` is the sentence for either, or null when there is nothing to say.
 */
export function useConnection() {
  const { lang } = useLang(), words = EDGE_COPY[lang], here = useConnected(), was = useRef(here), [back, setBack] = useState(false);
  useEffect(() => {
    if (was.current === here) return;
    was.current = here;
    const now = setTimeout(() => setBack(here)), later = here ? setTimeout(() => setBack(false), BACK_FOR) : undefined;
    if (here) {
      retryFailed();
      if (customerSession().status === 'unavailable') void checkCustomerSession();
    }
    return () => { clearTimeout(now); clearTimeout(later); };
  }, [here]);
  return { connected: here, back: here && back, line: !here ? words.offline : back ? words.online : null };
}

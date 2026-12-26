import { countWords } from './countWords.mjs';
import { restockStateText } from './openRestock.mjs';
import styles from './StockRequested.module.css';

/**
 * «طلب مفتوح: 4 قطع، بانتظار المراجعة» under the state of a product: more was already asked for, so nobody asks twice (#404).
 *
 * @param {Array<{ store, quantity, state }>} [requests] — of this product, from `openRestocks`
 * @param {boolean} [named] — the reader sees several shops, so the shop that asked is named
 */
export default function StockRequested({ requests, english, named = false }) {
  if (!requests?.length) return null;
  const lang = english ? 'en' : 'ar';
  const comma = english ? ', ' : '، ';
  const stores = [...new Set(requests.map((request) => request.store).filter(Boolean))];
  const states = [...new Set(requests.map((request) => request.state))];
  const known = requests.every((request) => request.quantity !== null);
  const pieces = known ? countWords('piece', requests.reduce((sum, request) => sum + request.quantity, 0), lang) : null;
  const asked = english ? 'Open request' : 'طلب مفتوح';
  return (
    <small className={styles.requested}>
      {pieces ? `${asked}: ${pieces}` : asked}
      {/* Several requests stand at several points; the requests page tells them apart. */}
      {states.length === 1 ? `${comma}${restockStateText(states[0], english)}` : null}
      {named && stores.length ? <>{comma}{stores.length === 1 ? <bdi>{stores[0]}</bdi> : countWords('location', stores.length, lang)}</> : null}
    </small>
  );
}

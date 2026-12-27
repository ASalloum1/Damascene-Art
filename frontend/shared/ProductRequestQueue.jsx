// The product requests of both staff apps (#86, #130, #404): one short row each with what is asked, whose turn it is and
// since when. Pages bring the data of their role and open the request beside the list.
import { useEffect, useRef, useState } from 'react';
import { Inbox } from 'lucide-react';
import { countWords } from './countWords.mjs';
import { focusWasLost } from './focusWasLost.js';
import { ageOf } from './home/homeModel.mjs';
import { pressedRow } from './pressedRow.mjs';
import { moneyText, qtyText, requestDateText, requestImage, requestTitle } from './productRequestLabels.js';
import { lineNeedsDecision, lineState, needsDecision, REQUEST_TYPES, requestProgress } from './requestModel.mjs';
import { changedFieldsText, lineStateBadge, requestStateBadge, TYPE_WORDS, waitingFor } from './requestWords.mjs';
import { fullDateText } from './staffDateTime.mjs';
import StockSearch from './StockSearch.jsx';
import { storeDisplayName } from './storeDisplayName.mjs';
import look from './tabLook.module.css';
import Badge from './ui/Badge.jsx';
import Button from './ui/Button.jsx';
import { Pages } from './ui/DataTable.jsx';
import SelectField from './ui/SelectField.jsx';
import Thumb from './ui/Thumb.jsx';
import c from './ui/controls.module.css';
import table from './ui/table.module.css';
import './approvedRestockTheme.css';
import styles from './ProductRequestQueue.module.css';

/** What a row asks for: how many pieces, or which parts of the card. */
function Asked({ item, line, english }) {
  const lines = line ? [line] : item.lines ?? [];
  if (item.type === 'modification') return changedFieldsText(item, english);
  if (item.type === 'addition') {
    const price = item.product ? null : item.proposal?.price;
    return <>{qtyText(item.quantity, english)}{price ? <small><bdi dir="ltr">{moneyText(price)}</bdi></small> : null}</>;
  }
  if (lines.length > 1) return countWords('product', lines.length, english ? 'en' : 'ar');
  return lines[0]?.quantity == null ? (english ? 'Any quantity' : 'بلا كمية محددة') : qtyText(lines[0].quantity, english);
}

/**
 * @param {object} list — what `useProductRequests` brings; `onFilterChange` writes the search, type, state and order into
 *   the address it reads
 * @param {string[]} types — the kinds this reader sees
 * @param {boolean} readOnly — the reader's own requests: no place, and the button only opens
 * @param {string|number|null} openId — the request that is open beside the list
 */
export default function ProductRequestQueue({
  list, lang = 'ar', types = REQUEST_TYPES, onFilterChange, readOnly = false, openId = null, onOpen, imageFor = (image) => image || '', fallbackStoreName = '',
}) {
  const [now] = useState(() => Date.now());
  const english = lang === 'en';
  const tx = (ar, en) => (english ? en : ar);
  const { rows, counts, filters } = list;
  // A decided request leaves the open ones and takes the focus with it: the one in its place gets it.
  const body = useRef(null);
  const place = useRef(null);
  useEffect(() => {
    if (place.current === null || openId !== null || !focusWasLost()) return;
    const names = [...(body.current?.querySelectorAll('[data-request]') ?? [])];
    names[Math.min(place.current, names.length - 1)]?.focus();
    place.current = null;
  }, [rows, openId]);
  const heading = readOnly ? tx('طلباتي المرسلة', 'My Submitted Requests') : tx('الطلبات الواردة للمراجعة', 'Incoming Requests for Review');
  const storeName = (item) => storeDisplayName(item.store ?? item.requester?.store, english) || fallbackStoreName;
  const filtered = Boolean(filters.q.trim()) || filters.type !== 'all';

  return (
    <section className={styles.queue} aria-label={tx('طلبات المنتجات', 'Product requests')} data-approved-theme="">
      <h2 className="visually-hidden">{heading}</h2>
      <div className={styles.tools}>
        <StockSearch value={filters.q} onChange={(q) => onFilterChange({ q })} label={tx('بحث في الطلبات', 'Search requests')}
          placeholder={readOnly ? tx('بحث بالمنتج أو رقم الطلب…', 'Search by product or number…') : tx('بحث بالمنتج أو الرقم أو المتجر…', 'Search by product, number or store…')} clearLabel={tx('مسح البحث', 'Clear search')} />
        <div className={styles.chips} role="group" aria-label={readOnly ? tx('نوع طلباتي', 'My request types') : tx('نوع الطلب', 'Request type')}>
          {['all', ...types].map((type) => {
            const name = type === 'all' ? tx('الكل', 'All') : tx(...TYPE_WORDS[type].many);
            const count = counts[type] ?? '—';
            return (
              <button key={type} type="button" className={look.chip} aria-pressed={filters.type === type} aria-label={`${name} ${count}`} onClick={() => onFilterChange({ type: type === 'all' ? undefined : type })}>
                {name} <span className={look.chipCount}>{count}</span>
              </button>
            );
          })}
        </div>
        <div className={styles.end}>
          <div className={c.segments} role="group" aria-label={tx('حالة الطلبات', 'Request status')}>
            <button type="button" className={c.segment} aria-pressed={filters.status === 'open'} onClick={() => onFilterChange({ status: undefined })}>{tx('الطلبات المفتوحة', 'Open Requests')}</button>
            <button type="button" className={c.segment} aria-pressed={filters.status === 'all'} onClick={() => onFilterChange({ status: 'all' })}>{tx('كل الحالات', 'All Statuses')}</button>
          </div>
          <SelectField ariaLabel={tx('ترتيب الطلبات', 'Sort requests')} value={filters.sort} onChange={(event) => onFilterChange({ sort: event.target.value === 'newest' ? undefined : event.target.value })} options={[
            { value: 'newest', label: tx('الأحدث أولاً', 'Newest First') },
            { value: 'oldest', label: tx('الأقدم أولاً', 'Oldest First') },
            { value: 'name', label: tx('اسم المنتج (أبجدي)', 'Product Name (A–Z)') },
          ]} />
        </div>
      </div>

      {rows.length ? (
        <div className={table.card}>
          <div className={table.scroll}>
            <table className={`${table.table} ${table.sticky} ${table.opens} ${styles.list}`} aria-label={heading} aria-busy={list.busy} data-own={readOnly || undefined}>
              <thead>
                <tr>
                  <th scope="col">{tx('المنتج', 'Product')}</th>
                  <th scope="col">{tx('النوع', 'Type')}</th>
                  <th scope="col">{tx('المطلوب', 'Asked for')}</th>
                  {readOnly ? null : <th scope="col">{tx('الجهة الطالبة', 'Asked by')}</th>}
                  <th scope="col">{tx('الحالة', 'Status')}</th>
                  <th scope="col">{tx('التاريخ', 'Since')}</th>
                  <th scope="col"><span className="visually-hidden">{tx('الإجراء', 'Action')}</span></th>
                </tr>
              </thead>
              <tbody ref={body} onFocus={(event) => { place.current = event.target.closest('tr').rowIndex - 1; }}>
                {rows.map(({ key, item, line }) => {
                  const title = line?.product?.name ?? requestTitle(item, english);
                  const { done, total, state } = requestProgress(item);
                  const badge = line ? lineStateBadge(line, english) : requestStateBadge(item, state, english);
                  // By name a row is one product, so its state and its button are those of the product alone.
                  const waits = waitingFor(item, line ? lineState(line) : state, english, line);
                  const mine = !readOnly && (line ? lineNeedsDecision(line) : needsDecision(item));
                  return (
                    <tr key={key} data-selected={openId === item.id || undefined} onClick={(event) => { if (pressedRow(event)) onOpen(item); }}>
                      <th scope="row">
                        <div className={styles.product}>
                          <Thumb src={imageFor(line?.product?.image ?? requestImage(item))} />
                          <div>
                            <button type="button" className={`${table.open} ${styles.name}`} data-request={key} title={title} aria-haspopup="dialog" onClick={() => onOpen(item)}><bdi>{title}</bdi></button>
                            <small><bdi dir="ltr">{item.number}</bdi>{line && total > 1 ? <> · {tx(`مع ${countWords('product', total - 1, 'ar', { afterPreposition: true })} في الطلب نفسه`, `with ${countWords('product', total - 1, 'en')} in one request`)}</> : null}</small>
                          </div>
                        </div>
                      </th>
                      <td>{tx(...TYPE_WORDS[item.type].one)}{item.proposal?.marketing_scene?.preview_url ? <small>{tx('مع مشهد تسويقي', 'with a marketing scene')}</small> : null}</td>
                      <td className={styles.asked}><Asked item={item} line={line} english={english} /></td>
                      {readOnly ? null : <td><bdi>{storeName(item)}</bdi></td>}
                      <td>
                        <Badge {...badge} />
                        {/* The button of the row says that it waits for the reader. */}
                        {!mine && waits ? <small>{waits}</small> : null}
                        {done > 0 && done < total ? <small>{tx(`انتهى ${done} من ${total}`, `${done} of ${total} done`)}</small> : null}
                      </td>
                      <td><time dateTime={item.created_at ?? undefined} title={requestDateText(item, english)}>{waits ? ageOf(item.created_at, now, lang)?.text ?? '—' : fullDateText(item.created_at)}</time></td>
                      <td className={table.edge}>
                        {mine ? <Button size="sm" variant="outline" aria-haspopup="dialog" aria-label={`${tx('مراجعة الطلب', 'Review Request')}: ${title} (${item.number})`} onClick={() => onOpen(item)}>{tx('مراجعة', 'Review')}</Button> : null}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {list.pagination ? <Pages {...list.pagination} english={english} /> : null}
        </div>
      ) : list.waiting ? (
        <div className={styles.empty} role="status">{tx('جارٍ تحميل الطلبات…', 'Loading requests…')}</div>
      ) : (
        <div className={styles.empty} role="status">
          <Inbox size={28} strokeWidth={1.5} aria-hidden="true" />
          <strong>{filtered ? tx('لا توجد طلبات مطابقة للفلاتر الحالية.', 'No requests match the current filters.')
            : filters.status === 'open' ? (readOnly ? tx('لا طلبات مفتوحة لك الآن.', 'You have no open requests.') : tx('لا طلبات تنتظر الآن.', 'No requests wait now.')) : tx('لا توجد طلبات بعد.', 'No requests yet.')}</strong>
          <div className={styles.ways}>
            {/* The search looks through the open requests only, until the reader asks for all. */}
            {filters.status === 'open' ? <Button size="sm" variant="outline" onClick={() => onFilterChange({ status: 'all' })}>{filtered ? tx('البحث في كل الحالات', 'Search all statuses') : tx('عرض كل الحالات', 'Show all statuses')}</Button> : null}
            {filtered ? <Button size="sm" variant="ghost" onClick={() => onFilterChange({ q: undefined, type: undefined })}>{tx('مسح الفلاتر', 'Clear filters')}</Button> : null}
          </div>
        </div>
      )}
    </section>
  );
}

// The transfers of both staff apps (#86, #130, #404): one short row each, what waits for the reader on top, and the rest
// of a transfer in a panel beside the list. The pages bring the data, the rights of their role and the window for a new one.
import { useState } from 'react';
import { ArrowLeft, ArrowRight, Plus, Search, Truck } from 'lucide-react';
import { ageOf } from './home/homeModel.mjs';
import LocationBalances from './LocationBalances.jsx';
import { pressedRow } from './pressedRow.mjs';
import { HubActions } from './ProductsHubChrome.jsx';
import { shortDayText } from './staffDateTime.mjs';
import StockLoadState from './StockLoadState.jsx';
import StockSearch from './StockSearch.jsx';
import { partsText, transferTime, TransferStatus, waitingText } from './StockTransferParts.jsx';
import { storeDisplayName } from './storeDisplayName.mjs';
import look from './tabLook.module.css';
import { isFinished, isMine, lastStepAt, rightsOf, TRANSFER_GROUPS, transferParts } from './transferModel.mjs';
import Button from './ui/Button.jsx';
import EmptyState from './ui/EmptyState.jsx';
import Hint from './ui/Hint.jsx';
import Modal from './ui/Modal.jsx';
import Thumb from './ui/Thumb.jsx';
import table from './ui/table.module.css';
import t from './stockTransfers.module.css';

const CHIPS = {
  all: ['كل التحويلات', 'All transfers'], mine: ['بانتظارك', 'Waiting for you'], moving: ['قيد النقل', 'On the way'],
  shortage: ['نقص', 'Short'], done: ['منتهية', 'Finished'],
};

/**
 * @param {{ listed: Array, counts: object }} list — from `transferList`
 * @param {{ q: string, status: string }} filters — from `transferFilters`
 * @param {{ admin: true } | { placeId: number }} viewer
 * @param {{ id: number, action: string } | null} busy — the step that is being saved
 * @param {function} onShip — sends a transfer from its row
 */
export default function TransferList({
  headingId, english, online = false, viewer, list: { listed, counts }, filters, onFilterChange, openId, onOpen, busy, onShip,
  balances, locations, currentLocation, loaded, error, onRetry, onCreate, canCreate, imageFor,
}) {
  const [now] = useState(() => Date.now());
  const tx = (ar, en) => (english ? en : ar);
  const lang = english ? 'en' : 'ar';
  const admin = Boolean(viewer.admin);
  const Onward = english ? ArrowRight : ArrowLeft;
  const typed = filters.q.trim();
  const reset = () => onFilterChange({ q: undefined, status: undefined });
  const placeName = (place) => <bdi>{storeDisplayName(place, english)}</bdi>;
  // A manager stands at one end of every transfer, so the row names only the other one.
  const route = (transfer) => {
    if (admin) return <span className={t.way}>{placeName(transfer.from)}<Onward size={14} strokeWidth={1.75} aria-label={tx('إلى', 'to')} />{placeName(transfer.to)}</span>;
    return transfer.to.id === viewer.placeId ? <>{tx('وارد من', 'In from')} {placeName(transfer.from)}</> : <>{tx('صادر إلى', 'Out to')} {placeName(transfer.to)}</>;
  };

  return (
    <>
      <h2 id={headingId} className="visually-hidden">{tx('تحويلات البضاعة', 'Stock Transfers')}</h2>
      <HubActions>
        <Hint>
          {tx('لكل حركة منشئ، ومرسل فعلي، ومستلم فعلي. تُحجز الكمية عند تأكيد الإرسال، ويتغيّر الرصيد بعد العدّ.', 'Every movement tracks creator, actual sender, and counted receiver. Dispatch reserves the pieces, and stock changes only after count.')}
          {admin ? null : <><br />{online
            ? tx('تظهر التحويلات التي تمس مخزون الأونلاين، مع اسم الوجهة من دون كشف رصيدها.', 'Transfers that touch online stock show the destination name without exposing its stock.')
            : tx('يعرض الوارد والصادر اسم الوجهة من دون كشف رصيدها.', 'Incoming and outgoing rows show destination name without exposing its stock.')}</>}
        </Hint>
        <LocationBalances
          Button={Button} Modal={Modal} english={english} loaded={loaded} allLocations={admin}
          balances={balances} locations={locations} currentLocation={currentLocation}
        />
        <Button icon={Plus} onClick={onCreate} disabled={!canCreate}>{tx('نقل بضاعة', 'Transfer Stock')}</Button>
      </HubActions>
      <StockLoadState transfers loaded={loaded} error={error} onRetry={onRetry} english={english} />
      {!loaded ? null : counts.all === 0 ? (
        <EmptyState
          icon={Truck}
          title={tx('لا توجد تحويلات بعد', 'No transfers yet')}
          description={tx('أنشئ تحويلًا جديدًا لمتابعة الإرسال والاستلام من هذه الصفحة.', 'Create a transfer to follow dispatch and receipt from this page.')}
        />
      ) : (
        <>
          <div className={t.tools}>
            <StockSearch value={filters.q} onChange={(q) => onFilterChange({ q })} label={tx('بحث في التحويلات', 'Search transfers')}
              placeholder={tx('بحث بالمنتج أو الرقم أو الموقع…', 'Search by product, number or place…')} clearLabel={tx('مسح البحث', 'Clear search')} />
            <div className={t.chips} role="group" aria-label={tx('تصفية التحويلات', 'Filter transfers')}>
              {['all', ...TRANSFER_GROUPS].map((key) => (
                <button key={key} type="button" className={look.chip} aria-pressed={filters.status === key} aria-label={`${tx(...CHIPS[key])} ${counts[key]}`}
                  onClick={() => onFilterChange({ status: key === 'all' ? undefined : key })}>
                  {tx(...CHIPS[key])} <span className={look.chipCount}>{counts[key]}</span>
                </button>
              ))}
            </div>
          </div>
          {listed.length ? (
            <div className={table.card}>
              <div className={table.scroll}>
                <table className={`${table.table} ${table.sticky} ${table.opens} ${t.list}`} aria-labelledby={headingId}>
                  <thead>
                    <tr>
                      <th scope="col">{tx('المنتج', 'Product')}</th>
                      <th scope="col" className={table.end}>{tx('الكمية', 'Qty')}</th>
                      <th scope="col">{admin ? tx('من موقع إلى موقع', 'From and to') : tx('الاتجاه', 'Direction')}</th>
                      <th scope="col">{tx('الحالة', 'Status')}</th>
                      <th scope="col">{tx('آخر خطوة', 'Last step')}</th>
                      <th scope="col"><span className="visually-hidden">{tx('الإجراء', 'Action')}</span></th>
                    </tr>
                  </thead>
                  <tbody>
                    {listed.map((transfer) => {
                      const { id, reference, status, quantity } = transfer;
                      const rights = rightsOf(transfer, viewer);
                      const mine = isMine(transfer, viewer);
                      const parts = transferParts(transfer);
                      const at = lastStepAt(transfer);
                      return (
                        <tr key={id} id={`dashboard-transfer-${id}`} data-status={status} data-selected={openId === id || undefined} onClick={(event) => { if (pressedRow(event)) onOpen(transfer); }}>
                          <th scope="row">
                            <div className={t.product}>
                              <Thumb src={imageFor(transfer.product_image)} />
                              <div>
                                <button type="button" className={table.open} data-transfer={id} aria-haspopup="dialog" onClick={() => onOpen(transfer)}><bdi>{transfer.product_name}</bdi></button>
                                <small><bdi dir="ltr">{reference}</bdi>{transfer.request_number ? <> · {tx('طلب', 'Request')} <bdi dir="ltr">{transfer.request_number}</bdi></> : null}</small>
                              </div>
                            </div>
                          </th>
                          <td className={table.end}>
                            <strong className={t.number}>{quantity}</strong>
                            {parts.length ? <small className={t.parts} data-short={status === 'shortage' || undefined}>{partsText(parts, english)}</small> : null}
                          </td>
                          <td>{route(transfer)}</td>
                          <td>
                            <TransferStatus transfer={transfer} english={english} />
                            {mine ? <small className={t.turn} data-mine="true">{tx('بانتظارك', 'Waiting for you')}</small> : isFinished(transfer) ? null : <small className={t.turn}>{waitingText(transfer, english)}</small>}
                          </td>
                          <td><time dateTime={at ?? undefined} title={transferTime(at, english)}>{isFinished(transfer) ? shortDayText(at, english) : ageOf(at, now, lang)?.text ?? '—'}</time></td>
                          <td className={table.edge}>
                            {rights.ship ? (
                              <Button size="sm" loading={busy?.id === id && busy.action === 'ship'} disabled={Boolean(busy)} aria-label={tx(`تأكيد إرسال ${reference}`, `Confirm dispatch ${reference}`)} onClick={() => onShip(transfer)}>{tx('تأكيد الإرسال', 'Confirm Dispatch')}</Button>
                            ) : mine ? (
                              <Button size="sm" variant="outline" aria-haspopup="dialog" aria-label={`${status === 'shortage' ? tx('متابعة النقص', 'Follow up') : tx('عدّ واستلام', 'Count and receive')} ${reference}`} onClick={() => onOpen(transfer)}>
                                {status === 'shortage' ? tx('متابعة النقص', 'Follow up') : tx('عدّ واستلام', 'Count and receive')}
                              </Button>
                            ) : null}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          ) : (
            <div className={t.none} role="status">
              <Search size={28} aria-hidden="true" />
              <strong>{typed ? tx('لا توجد تحويلات مطابقة للبحث', 'No transfers match your search') : filters.status === 'mine' ? tx('لا شيء بانتظارك', 'Nothing waits for you') : tx('لا توجد تحويلات هنا', 'No transfers here')}</strong>
              <Button size="sm" variant="outline" onClick={reset}>{tx('عرض كل التحويلات', 'Show all transfers')}</Button>
            </div>
          )}
        </>
      )}
    </>
  );
}

// One stock transfer beside its list (#130, #243, #404): where the pieces are, who has to act, what is missing, found or
// lost, and every step that was taken.
import { useState } from 'react';
import { Ban, Truck } from 'lucide-react';
import { transferParts, isMine, rightsOf } from './transferModel.mjs';
import { partsText, transferQty, TransferRoute, TransferStatus, waitingText } from './StockTransferParts.jsx';
import TransferActions from './TransferActions.jsx';
import TransferHistory from './TransferHistory.jsx';
import useNeighbours from './useNeighbours.js';
import Button from './ui/Button.jsx';
import Modal from './ui/Modal.jsx';
import RecordNav from './ui/RecordNav.jsx';
import t from './stockTransfers.module.css';

/**
 * @param {Array} list — the rows it was opened from; ‹ and › step through them
 * @param {string|null} busy — the step that is being saved
 * @param {boolean} suspended — the page's question stands above it
 */
export default function TransferPanel({ transfer, list, viewer, english, busy, suspended, onStep, onCancel, onSelect, onClose }) {
  const tx = (ar, en) => (english ? en : ar);
  const place = useNeighbours(list, transfer.id);
  const rights = rightsOf(transfer, viewer);
  const mine = isMine(transfer, viewer);
  const parts = transferParts(transfer);
  const quantity = transferQty(transfer.quantity, english, { afterPreposition: true });
  // The focus goes back to what opened the panel, and after ‹ or › to the row's own name.
  const [opened] = useState(() => ({ id: transfer.id, by: document.activeElement }));
  const giveBack = () => (opened.id === transfer.id && opened.by !== document.body && opened.by?.isConnected
    ? opened.by
    : document.querySelector(`[data-transfer="${transfer.id}"]`) ?? true);

  return (
    <Modal
      isOpen variant="sheet" testId="transfer-panel" suspended={suspended} onClose={onClose} finalFocus={giveBack}
      lang={english ? 'en' : 'ar'} dir={english ? 'ltr' : 'rtl'} closeLabel={tx('إغلاق', 'Close')}
      title={<bdi>{transfer.product_name}</bdi>}
      subtitle={(
        <>
          <bdi dir="ltr">{transfer.reference}</bdi>
          {transfer.request_number ? <> · {tx('طلب', 'Request')} <bdi dir="ltr">{transfer.request_number}</bdi></> : null}
          {transfer.creator_name ? <> · {tx('أنشأه', 'By')} <bdi>{transfer.creator_name}</bdi></> : null}
        </>
      )}
      headerEnd={list.length > 1 ? (
        <RecordNav place={place} total={list.length} onSelect={onSelect} previous={tx('التحويل السابق', 'Previous transfer')} next={tx('التحويل التالي', 'Next transfer')} />
      ) : null}
      footer={rights.ship || rights.cancel ? (
        <div className={t.panelFoot}>
          {rights.ship ? <Button icon={Truck} loading={busy === 'ship'} disabled={Boolean(busy)} onClick={() => onStep('ship', { quantity: transfer.quantity })}>{tx(`تأكيد إرسال ${quantity}`, `Confirm Dispatch (${quantity})`)}</Button> : null}
          {rights.cancel ? <Button variant="ghost" icon={Ban} disabled={Boolean(busy)} onClick={onCancel}>{tx('إلغاء التحويل', 'Cancel Transfer')}</Button> : null}
        </div>
      ) : null}
    >
      <article key={transfer.id} className={t.panel} aria-label={tx(`التحويل ${transfer.reference}`, `Transfer ${transfer.reference}`)}>
        <div className={t.lead}>
          <strong>{transferQty(transfer.quantity, english)}</strong>
          <TransferStatus transfer={transfer} english={english} />
          {parts.length ? <p data-short={transfer.status === 'shortage' || undefined}>{partsText(parts, english)}</p> : null}
          <p>{mine ? tx('بانتظارك.', 'Waiting for you.') : waitingText(transfer, english)}</p>
          {rights.ship ? <p>{tx('لا يمكن إلغاء التحويل بعد إرساله.', 'A transfer cannot be cancelled once it is sent.')}</p> : null}
          {rights.resolveLost && !mine ? <p>{tx('إن لم توجد القطع، سجّلها فاقداً من هنا.', 'If the pieces do not turn up, record them as lost here.')}</p> : null}
        </div>
        <TransferRoute transfer={transfer} english={english} />
        <TransferActions transfer={transfer} rights={rights} admin={Boolean(viewer.admin)} busy={busy} english={english} onStep={onStep} />
        <TransferHistory events={transfer.events} english={english} />
      </article>
    </Modal>
  );
}

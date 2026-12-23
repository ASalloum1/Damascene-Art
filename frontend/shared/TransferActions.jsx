// StockTransfersPrototype (#86, 24c50983). The pages determine who can act
// and supply their own shortage controls, API calls and cancellation dialog.
import { useId, useState } from 'react';
import { Ban, Check, CheckCircle2, Clock3, Truck } from 'lucide-react';
import { actualActor, transferQty, waitingText } from './StockTransferParts.jsx';
import t from './stockTransfers.module.css';

function Receipt({ transfer, english, busy, onReceive }) {
  const id = useId();
  // Only the server knows which outstanding units are still receivable after a found report.
  const remaining = transfer.receivable_quantity;
  const [value, setValue] = useState(transfer.status === 'shortage' ? String(remaining) : '1');
  const [submitted, setSubmitted] = useState(false);
  const count = Number(value);
  const invalid = !Number.isInteger(count) || count < 1 || count > remaining;
  const tx = (ar, en) => (english ? en : ar);

  async function confirm() {
    if (invalid || busy || submitted) return;
    if (await onReceive(count)) setSubmitted(true);
  }

  return (
    <div className={`${t.actionBlock} ${t.receiptControls}`}>
      <div className={t.receiptEntry}>
        <h4><label htmlFor={id}>{tx('الكمية المستلمة الآن', 'Quantity received now')}</label></h4>
        <div className={t.receiptQuantity}>
          <input
            id={id} type="number" min="1" max={remaining} step="1" value={value}
            aria-label={tx(`الكمية المستلمة الآن ${transfer.reference}`, `Received qty ${transfer.reference}`)}
            aria-invalid={invalid} aria-describedby={invalid ? `${id}-error` : undefined}
            disabled={busy || submitted} onChange={(event) => setValue(event.target.value)}
          />
          <span className={t.remainder}>{tx('باقي محجوز للتحقق:', 'Reserved remaining:')} {transferQty(remaining, english)}</span>
        </div>
        {invalid ? (
          <span className={t.receiptError} id={`${id}-error`} role="alert">
            {tx(`أدخل عدداً صحيحاً بين 1 و${remaining}.`, `Enter a whole number between 1 and ${remaining}.`)}
          </span>
        ) : null}
      </div>
      <button type="button" disabled={busy || invalid || submitted} aria-busy={busy} onClick={confirm}>
        <Check size={17} aria-hidden="true" />{tx('تأكيد استلام الكمية', 'Confirm Received Qty')}
      </button>
    </div>
  );
}

export default function TransferActions({
  transfer, english, busy, canShip, canReceive, canCancel, hasShortageActions,
  onShip, onReceive, onCancel, children,
}) {
  const tx = (ar, en) => (english ? en : ar);
  const quantity = transferQty(transfer.quantity, english, { afterPreposition: true });
  const StatusIcon = ['received', 'resolved'].includes(transfer.status) ? CheckCircle2 : transfer.status === 'cancelled' ? Ban : Clock3;
  return (
    <footer className={t.movementFooter}>
      {canShip ? (
        <div className={t.actionBlock}>
          <p>{english
            ? <><strong>Sender action:</strong> {actualActor(transfer.from, true)} confirms handover. Stock is reserved upon confirmation.</>
            : <><strong>إجراء المرسل الفعلي:</strong> {actualActor(transfer.from)} يثبت التسليم. الحجز يصير بعد التأكيد.</>}</p>
          <button type="button" disabled={busy} aria-busy={busy} onClick={onShip}>
            <Truck size={17} aria-hidden="true" />{tx(`تأكيد إرسال ${quantity}`, `Confirm Dispatch (${quantity})`)}
          </button>
        </div>
      ) : null}
      {canReceive ? (
        <Receipt key={transfer.receivable_quantity} transfer={transfer} english={english} busy={busy} onReceive={onReceive} />
      ) : null}
      {children}
      {!canShip && !canReceive && !hasShortageActions ? (
        <p className={t.waiting}>
          <StatusIcon size={18} aria-hidden="true" />
          <span>{waitingText(transfer, english)}</span>
        </p>
      ) : null}
      {canCancel ? (
        <button type="button" className={t.reset} disabled={busy} onClick={onCancel}>
          <Ban size={16} aria-hidden="true" />{tx('إلغاء التحويل', 'Cancel Transfer')}
        </button>
      ) : null}
    </footer>
  );
}

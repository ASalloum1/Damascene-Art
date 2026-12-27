// The steps of a transfer that need a count (#86, #243, #404): what was received, what the sender found, and how the
// admin closes a shortage. The page decides who may take which.
import { useId, useState } from 'react';
import { quantityProblem, transferQty } from './StockTransferParts.jsx';
import Button from './ui/Button.jsx';
import c from './ui/controls.module.css';
import t from './stockTransfers.module.css';

/**
 * One count and its button. Mount it anew when its limit changes: what it opens with is what counts as untouched.
 *
 * @param {number} maximum — how many pieces the step can take, shown beside the field
 * @param {string} limit — what that number is, such as «ناقص»
 * @param {number|string} [start] — the count it opens with. A count of pieces starts empty: a number that nobody counted would
 *   turn the rest into a shortage with one press
 * @param {string} [reason] — the name of a second field that has to be filled
 * @param {function} onSubmit — takes `{ quantity, reason }`; true once it is saved
 */
function CountStep({ label, name, maximum, limit, start = '', reason, button, variant = 'primary', busy, english, onSubmit }) {
  const id = useId();
  const [value, setValue] = useState(String(start));
  const [why, setWhy] = useState('');
  const [saved, setSaved] = useState(false);
  const empty = value.trim() === '';
  const problem = empty ? null : quantityProblem(value, maximum, english);
  const edited = !saved && (value !== String(start) || Boolean(why));

  async function submit(event) {
    event.preventDefault();
    if (empty || problem || busy || saved || (reason && !why.trim())) return;
    if (await onSubmit({ quantity: Number(value), reason: why.trim() })) setSaved(true);
  }

  return (
    <form className={t.step} data-edited={edited} onSubmit={submit} noValidate>
      <label htmlFor={id} className={c.label}>{label}</label>
      <div className={t.count}>
        <input
          id={id} type="number" inputMode="numeric" min="1" max={maximum} step="1" value={value} className={c.field} dir="ltr"
          aria-label={name} aria-invalid={Boolean(problem)} aria-describedby={`${id}-limit${problem ? ` ${id}-error` : ''}`}
          disabled={busy || saved} onChange={(event) => setValue(event.target.value)}
        />
        <span id={`${id}-limit`}>{limit}: {transferQty(maximum, english)}</span>
      </div>
      {reason ? (
        <input
          dir="auto" type="text" maxLength="2000" value={why} placeholder={reason} aria-label={reason} className={`${c.field} ${t.why}`}
          disabled={busy || saved} onChange={(event) => setWhy(event.target.value)}
        />
      ) : null}
      <Button type="submit" variant={variant} loading={busy} disabled={empty || Boolean(problem) || saved || Boolean(reason && !why.trim())}>{button}</Button>
      {problem ? <span id={`${id}-error`} className={t.stepError} role="alert">{problem}</span> : null}
    </form>
  );
}

/**
 * @param {object} rights — from `rightsOf`
 * @param {boolean} [admin] — the admin finds pieces in the warehouse, a manager in their own place
 * @param {string|null} busy — the step that is being saved
 * @param {function} onStep — `(action, { quantity, reason })`
 */
export default function TransferActions({ transfer, rights, admin = false, busy, english, onStep }) {
  const tx = (ar, en) => (english ? en : ar);
  const { reference } = transfer;
  const { missing, reported } = rights;
  const step = (action) => ({ busy: busy === action, english, onSubmit: (fields) => onStep(action, fields) });
  const left = { maximum: missing, limit: transfer.status === 'shortage' ? tx('الناقص', 'Missing') : tx('المُرسَل', 'Sent') };
  return (
    <>
      {rights.receive ? (
        <CountStep
          key={`receive-${missing}`} {...step('receipt')} {...left}
          label={tx('الكمية المستلمة الآن', 'Quantity received now')} name={tx(`الكمية المستلمة الآن ${reference}`, `Received qty ${reference}`)}
          button={tx('تأكيد استلام الكمية', 'Confirm Received Qty')}
        />
      ) : null}
      {rights.resolveFound ? (
        <CountStep
          key={`approve-${reported}`} {...step('resolve-found')} maximum={reported} limit={tx('الموجود', 'Found')} start={reported}
          label={transfer.never_left && transfer.order_waits
            ? tx('وجدها المرسل. اعتمادها يعيدها إلى الطلب ليجهّزها.', 'The sender found these. Approving gives them back to the order, to be prepared.')
            : tx('وجدها المرسل. اعتمادها يعيدها إلى رصيده المتاح.', 'The sender found these. Approving puts them back into their available stock.')}
          name={tx('الكمية التي أبلغ المرسل عن العثور عليها', 'Quantity the sender reported as found')}
          button={tx('اعتماد الكمية الموجودة', 'Approve Found Quantity')}
        />
      ) : null}
      {rights.reportFound ? (
        <CountStep
          key={`found-${missing}`} {...step('report-found')} {...left} variant="outline"
          label={admin ? tx('الكمية التي وُجدت في المستودع', 'Quantity found at the warehouse') : tx('الكمية التي عُثر عليها', 'Quantity found')}
          name={admin ? undefined : tx(`الكمية التي عُثر عليها ${reference}`, `Quantity found ${reference}`)}
          button={tx('إبلاغ عن كمية وُجدت', 'Report Found Quantity')}
        />
      ) : null}
      {rights.resolveLost ? (
        <CountStep
          key={`lost-${missing}`} {...step('resolve-lost')} {...left} variant="outline"
          label={tx('الكمية المفقودة وسببها', 'Lost quantity and reason')} reason={tx('سبب الفاقد', 'Loss reason')}
          button={tx('تسجيل فاقد', 'Record Loss')}
        />
      ) : null}
    </>
  );
}

import { useEffect, useImperativeHandle, useRef, useState } from 'react';
import { useDesk } from '../../../../shared/staff-orders/deskContext.js';
import { formatDateTime } from '../../../../shared/reports/reportFormat.js';
import { useStoreManager } from '../../context/StoreManagerContext.jsx';
import Refund from './Refund.jsx';
import ReturnReceipt from './ReturnReceipt.jsx';
import { returnDone } from './returnDone.js';
import { saleErrorText } from './saleErrors.js';

const outcomes = { accepted_sellable: 'sellable', accepted_damaged: 'damaged', rejected: 'rejected' };

function restore(draft) {
  return Object.fromEntries((draft?.items ?? []).map((item) => {
    const key = item.sale_item_id + ':' + item.unit_ordinal;
    const rejected = item.outcome === 'rejected';
    return [key, {
      selected: true,
      condition: rejected ? item.rejected_condition ?? '' : item.outcome === 'damaged' ? 'damaged' : 'good',
      choice: rejected ? 'reject' : 'accept',
      decision: rejected ? 'rejected' : 'accepted_' + item.outcome,
      amount: rejected ? undefined : item.amount,
    }];
  }));
}

/** The first piece of a scanned product that has not come back yet lies on the counter: it is ticked, not decided. */
function onCounter(sale, productId) {
  const line = sale.items.find((item) => item.product_id === productId && item.units.some((unit) => !unit.returned));
  const unit = line?.units.find((piece) => !piece.returned);
  return unit ? { [line.id + ':' + unit.unit_ordinal]: { selected: true } } : {};
}

/**
 * The return of an in-store sale.
 *
 * @param {object} opened — `{ sale, draft, scanned }`: the sale, the draft it continues, and the product whose scan found it
 * @param {(draft: object) => void} onDraft — the saved draft. The page keeps it, so the sale comes back with it after a look at another tab
 * @param {boolean} dirty — there are decisions that no draft holds yet
 * @param {(dirty: boolean) => void} setDirty
 * @param {() => void} onDone — the return is in the books and nothing is left to read
 * @param {React.Ref} ref — `take(productId)` ticks the next piece of a scanned product; false when there is none
 */
export default function PosReturnReceipt({ ref, opened, onDraft, dirty, setDirty, refresh, setSavingKey, onDone, setReviewing }) {
  const { t, showToast, money, english } = useDesk();
  const { request } = useStoreManager();
  const { sale, draft } = opened;
  const [selection, setSelection] = useState(() => ({ ...onCounter(sale, opened.scanned), ...restore(draft) }));
  const [review, setReview] = useState(false);
  const [busy, setBusy] = useState(false);
  // Back can close the receipt while it saves. What comes back then belongs to no open receipt.
  const open = useRef(false);
  useEffect(() => {
    open.current = true;
    return () => { open.current = false; };
  }, []);
  // The scanner rests while the money window is open, and wakes with the page when Back takes the receipt away.
  useEffect(() => {
    setReviewing(review);
    return () => setReviewing(false);
  }, [review, setReviewing]);

  const units = sale.items.flatMap((item) => {
    const line = { ...item, sale: true, snapshot: { product_id: item.product_id, name: item.product_name } };
    return item.units.map((unit) => {
      const key = item.id + ':' + unit.unit_ordinal;
      const value = selection[key] ?? {};
      const amount = value.decision === 'rejected' ? '0.00' : value.amount ?? unit.share;
      return { key, line, unit: { ...unit, gross_unit_amount: item.unit_price }, complete: unit.returned, value, amount };
    });
  });
  const selected = units.filter((unit) => !unit.complete && unit.value.selected);

  function update(key, fields) {
    setDirty(true);
    setSelection((previous) => ({ ...previous, [key]: { ...previous[key], ...fields } }));
  }

  useImperativeHandle(ref, () => ({
    take(productId) {
      const entry = busy || review ? null : units.find((unit) => unit.line.product_id === productId && !unit.complete && !unit.value.selected);
      if (entry) update(entry.key, { selected: true });
      return Boolean(entry);
    },
  }));

  async function perform(action) {
    setBusy(true);
    setSavingKey('pos');
    try {
      await action();
    } catch (error) {
      showToast({ type: 'error', message: saleErrorText(error, t) });
    } finally {
      setBusy(false);
      setSavingKey('');
    }
  }

  function save() {
    return perform(async () => {
      const items = selected.map(({ line, unit, value, amount }) => ({
        sale_item_id: line.id, unit_ordinal: unit.unit_ordinal, outcome: outcomes[value.decision], amount,
        rejected_condition: value.decision === 'rejected' ? value.condition : undefined,
      }));
      const saved = await request('savePosReturn', draft?.id, { sale_id: sale.id, revision: draft?.revision, items });
      if (open.current) {
        onDraft(saved);
        setDirty(false);
      }
      await refresh('savePosReturn');
      setReview(true);
    });
  }

  function pay() {
    return perform(async () => {
      const paid = await request('confirmPosReturn', draft.id, draft.revision);
      if (paid.replayed && open.current) {
        // Another screen confirmed it, perhaps with other pieces: the window stays open on what was paid there.
        onDraft(paid);
        setSelection(restore(paid));
        showToast({ type: 'info', message: t(
          'سُجّل هذا الإرجاع مسبقاً. نعرض النتيجة المحفوظة.',
          'This return was already confirmed. Showing the recorded result.',
        ) });
        await refresh('confirmPosReturn');
        return;
      }
      showToast({ type: 'success', message: returnDone(t, money, sale.sale_number, paid.actual_paid) });
      setReview(false);
      if (open.current) onDone();
      await refresh('confirmPosReturn');
    });
  }

  function close() {
    setReview(false);
    if (draft.status === 'confirmed') onDone();
  }

  return (
    <ReturnReceipt
      order={sale} units={units} busy={busy} locked={busy || review} saved={Boolean(draft) && !dirty} exact
      facts={(
        <>
          <span>{t('وقت البيع', 'Sold at')} <bdi>{formatDateTime(sale.confirmed_at, english, sale.timezone)}</bdi></span>
          <span>{t('المدفوع', 'Paid')} <bdi dir="ltr">{money(sale.total)}</bdi></span>
        </>
      )}
      toggle={(line, unit, checked) => update(line.id + ':' + unit.unit_ordinal, { selected: checked })}
      toggleAll={() => {
        const checked = units.some((entry) => !entry.complete && !entry.value.selected);
        setSelection(Object.fromEntries(units.filter((entry) => !entry.complete).map((entry) => [entry.key, { ...entry.value, selected: checked }])));
        setDirty(true);
      }}
      update={update} commit={save}
    >
      {review && draft ? (
        <Refund order={sale} visit={{
          ...draft, preview_valid: true,
          items: selected.map((entry) => ({
            id: entry.key, decision: entry.value.decision, unit_ordinal: entry.unit.unit_ordinal,
            refundable_amount: entry.unit.share, snapshot: entry.line.snapshot, refund_amount: entry.amount,
          })),
        }} changed={{}} busy={busy} onClose={close} onPay={pay} />
      ) : null}
    </ReturnReceipt>
  );
}

import { useEffect, useEffectEvent, useState } from 'react';
import { useDesk } from '../../../shared/staff-orders/deskContext.js';
import { Resource } from '../../../shared/staff-orders/Desk.jsx';
import { apiErrorMessage } from '../../../shared/apiErrorMessages.mjs';
import { useStoreManager, useStoreResource } from '../context/StoreManagerContext.jsx';
import { toLatinNum } from '../utils/formatters.js';
import ReturnReceipt, { Refund } from './ReturnReceipt.jsx';
import './pos-return.css';

export function ReturnVariants({ variant, busy }) {
  const { t, change } = useDesk();
  return (
    <div className="od-actions" role="group" aria-label={t('خيارات عرض الإرجاع', 'Return entry variants')}>
      {['A', 'B'].map(key => (
        <button key={key} type="button" className="od-control" disabled={busy} aria-pressed={variant === key}
          onClick={() => change({ variant: key, section: key === 'A' ? 'pos' : 'receipt', source: null,
            posDraft: null, invoice: null, receipt: null })}>
          <bdi>{key}</bdi>
        </button>
      ))}
    </div>
  );
}

export function ReturnSource({ pos, busy }) {
  const { t, change } = useDesk();
  return (
    <div className="od-actions pos-entry" role="group" aria-label={t('مصدر الإرجاع', 'Return source')}>
      {[[false, t('طلب أونلاين', 'Online order')], [true, t('فاتورة بيع الفرع', 'In-store invoice')]].map(([branch, label]) => (
        <button key={label} type="button" className="od-control" disabled={busy} aria-pressed={branch === pos}
          onClick={() => change({ source: branch ? 'pos' : null, posDraft: null, invoice: null, receipt: null })}>
          {label}
        </button>
      ))}
    </div>
  );
}

function RecentSales({ open, busy }) {
  const { t, english, money } = useDesk();
  const { data, isLoading, error, refresh } = useStoreResource('recentSales');
  const date = new Intl.DateTimeFormat(english ? 'en-GB' : 'ar-SY-u-nu-latn', {
    dateStyle: 'short', timeStyle: 'short', timeZone: 'Asia/Damascus',
  });
  return (
    <Resource loading={isLoading} error={error} retry={refresh}>
      {data?.length ? (
        <div className="pos-recent">
          <table>
            <caption>{t('مبيعات آخر 3 أيام', 'Sales in the last 3 days')}</caption>
            <thead><tr>
              <th scope="col">{t('الفاتورة', 'Invoice')}</th>
              <th scope="col">{t('وقت البيع', 'Sold at')}</th>
              <th scope="col">{t('المدفوع', 'Paid')}</th>
            </tr></thead>
            <tbody>{data.map(sale => (
              <tr key={sale.id}>
                <td><button className="od-link" type="button" disabled={busy} onClick={() => open(sale.sale_number)}>
                  <bdi dir="ltr">{sale.sale_number}</bdi>
                </button></td>
                <td><bdi>{date.format(new Date(sale.confirmed_at))}</bdi></td>
                <td><bdi dir="ltr">{money(sale.total)}</bdi></td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      ) : <p className="muted">{t('لا مبيعات ضمن مهلة الإرجاع.', 'No sales within the return window.')}</p>}
    </Resource>
  );
}

function InvoiceSearch({ sale, open, busy }) {
  const { t } = useDesk();
  const [number, setNumber] = useState(sale?.sale_number ?? '');
  return (
    <section className="search pos-search">
      <form id="lookup" onSubmit={event => { event.preventDefault(); open(toLatinNum(number.trim())); }}>
        <label htmlFor="number">{t('رقم فاتورة بيع الفرع', 'In-store invoice number')}</label>
        <div className="lookup">
          <input id="number" dir="ltr" name="invoice" autoComplete="off" spellCheck={false}
            value={number} onChange={event => setNumber(event.target.value)} />
          <button type="submit" className="primary" disabled={busy}>
            {busy ? t('جارٍ البحث…', 'Looking up…') : t('فتح الفاتورة', 'Open invoice')}
          </button>
        </div>
      </form>
      {!sale && <RecentSales open={open} busy={busy} />}
    </section>
  );
}

function message(error, t) {
  return apiErrorMessage(error, {
    byCode: {
      pos_wrong_store: t('يمكن إرجاع هذه الفاتورة في الفرع الذي باع فقط.', 'Return this invoice at the selling branch only.'),
      pos_expired: t('انتهت مهلة الإرجاع لهذه الفاتورة.', 'The return window for this invoice has closed.'),
      pos_stale: t('تغيّرت المسودة. افتحها من جديد.', 'The draft changed. Reopen it.'),
      pos_cash: t('المبلغ أكبر من رصيد خزينة الفرع.', 'The refund exceeds the branch cash balance.'),
      pos_unavailable: t('لم تعد القطعة متاحة للإرجاع. راجع الفاتورة.', 'This piece is no longer available. Review the invoice.'),
    },
    byStatus: { 404: t('لم نجد الفاتورة أو المسودة.', 'Invoice or draft not found.') },
    byField: { invoice: t('أدخل رقم فاتورة يبدأ بـ POS-.', 'Enter an invoice number beginning with POS-.') },
  });
}

function restore(draft) {
  return Object.fromEntries((draft?.items ?? []).map(item => [
    item.sale_item_id + ':' + item.unit_ordinal,
    { selected: true, condition: 'good', choice: 'accept', decision: 'accepted_sellable' },
  ]));
}

export default function PosReturnReceipt({ store, initialDraft, refresh, setSavingKey, beforeSearch }) {
  const { t, showToast, confirmDiscard } = useDesk();
  const { request } = useStoreManager();
  const [sale, setSale] = useState(null);
  const [draft, setDraft] = useState(initialDraft);
  const [selection, setSelection] = useState(() => restore(initialDraft));
  const [dirty, setDirty] = useState(false);
  const [review, setReview] = useState(false);
  const [busy, setBusy] = useState(Boolean(initialDraft));
  const [initialNumber] = useState(initialDraft?.sale_number);
  const loadFailure = useEffectEvent(error => showToast({ type: 'error', message: message(error, t) }));

  useEffect(() => {
    if (!initialNumber) return;
    let active = true;
    request('returnSale', initialNumber).then(result => {
      if (active) setSale(result);
    }).catch(error => {
      if (active) loadFailure(error);
    }).finally(() => { if (active) setBusy(false); });
    return () => { active = false; };
  }, [initialNumber, request]);

  const units = (sale?.items ?? []).flatMap(item => {
    const line = { ...item, sale: true, snapshot: { product_id: item.product_id, name: item.product_name } };
    return item.units.map(unit => {
      const key = item.id + ':' + unit.unit_ordinal;
      return { key, line, unit: { ...unit, gross_unit_amount: item.unit_price }, complete: unit.returned, value: selection[key] ?? {} };
    });
  });
  const selected = units.filter(unit => !unit.complete && unit.value.selected);

  function update(key, fields) {
    setDirty(true);
    setSelection(previous => ({ ...previous, [key]: { ...previous[key], ...fields } }));
  }

  async function perform(action) {
    setBusy(true);
    setSavingKey('pos');
    try {
      await action();
    } catch (error) {
      showToast({ type: 'error', message: message(error, t) });
    } finally {
      setBusy(false);
      setSavingKey('');
    }
  }

  async function open(number) {
    if (!number) return showToast({ type: 'error', message: t('أدخل رقم الفاتورة.', 'Enter the invoice number.') });
    if (dirty && !await confirmDiscard()) return;
    await perform(async () => {
      const result = await request('returnSale', number);
      setSale(result);
      setDraft(null);
      setSelection({});
      setDirty(false);
    });
  }

  function save() {
    return perform(async () => {
      const items = selected.map(({ line, unit }) => ({
        sale_item_id: line.id, unit_ordinal: unit.unit_ordinal, outcome: 'sellable',
      }));
      const saved = await request('savePosReturn', draft?.id, { sale_id: sale.id, revision: draft?.revision, items });
      setDraft(saved);
      setDirty(false);
      await refresh('savePosReturn');
      setReview(true);
    });
  }

  function pay() {
    return perform(async () => {
      const paid = await request('confirmPosReturn', draft.id, draft.revision);
      setDraft(paid);
      await refresh('confirmPosReturn');
    });
  }

  function close() {
    setReview(false);
    if (draft.status === 'confirmed') {
      setDraft(null);
      setSale(null);
      setSelection({});
    }
  }

  const lines = new Map(sale?.items.map(line => [line.id, line]));
  return (
    <div data-edited={dirty}>
      <ReturnReceipt
        beforeSearch={beforeSearch}
        title={t('إرجاع بيع الفرع', 'In-store sale return')}
        search={<InvoiceSearch key={sale?.id} sale={sale} open={open} busy={busy} />}
        store={store} order={sale} units={units} busy={busy} locked={busy || review}
        toggle={(line, unit, checked) => update(line.id + ':' + unit.unit_ordinal, { selected: checked })}
        toggleAll={() => {
          const checked = units.some(entry => !entry.complete && !entry.value.selected);
          setSelection(Object.fromEntries(units.filter(entry => !entry.complete).map(entry => [
            entry.key, { ...entry.value, selected: checked },
          ])));
          setDirty(true);
        }}
        update={update} commit={save}
      >
        {review && draft && <Refund order={sale} visit={{
          ...draft, preview_valid: true,
          items: draft.items.map(item => ({
            ...item, id: item.sale_item_id + ':' + item.unit_ordinal, decision: 'accepted_sellable',
            refundable_amount: item.amount,
            snapshot: { product_id: lines.get(item.sale_item_id).product_id, name: lines.get(item.sale_item_id).product_name },
          })),
        }} actualPaid="" changed={{}} busy={busy} onClose={close} onPay={pay} />}
      </ReturnReceipt>
    </div>
  );
}

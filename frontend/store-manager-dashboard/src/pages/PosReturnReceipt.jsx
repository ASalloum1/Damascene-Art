import { useEffect, useRef, useState } from 'react';
import { useDesk } from '../../../shared/staff-orders/deskContext.js';
import { Dialog, Resource } from '../../../shared/staff-orders/Desk.jsx';
import { apiErrorMessage } from '../../../shared/apiErrorMessages.mjs';
import { useStoreManager, useStoreResource } from '../context/StoreManagerContext.jsx';
import { toLatinNum } from '../utils/formatters.js';
import ReturnReceipt, { OrderLookupStatus, Refund } from './ReturnReceipt.jsx';
import './pos-return.css';

export function ReturnVariants({ variant, busy }) {
  const { t, change, query } = useDesk();
  return (
    <div className="od-actions" role="group" aria-label={t('خيارات عرض الإرجاع', 'Return entry variants')}>
      {['A', 'B', 'C'].map(key => (
        <button key={key} type="button" className="od-control" disabled={busy} aria-pressed={variant === key}
          onClick={() => change({ variant: key, section: key === 'A' ? 'pos' : 'receipt', source: null,
            posDraft: null, invoice: null, receipt: null })}>
          <bdi>{key}</bdi>
        </button>
      ))}
      <div className="od-actions" role="group" aria-label={t('موضع مبلغ الردّ', 'Refund amount placement')}>
        {['A', 'B'].map(key => (
          <button key={key} type="button" className="od-control" disabled={busy}
            aria-pressed={(query.amountVariant === 'B' ? 'B' : 'A') === key}
            onClick={() => change({ amountVariant: key })}>
            <bdi>{key}</bdi> · {key === 'A' ? t('نافذة الردّ', 'Refund dialog') : t('بطاقة القطعة', 'Piece card')}
          </button>
        ))}
      </div>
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

function RecentSales({ open, busy, inDialog }) {
  const { t, english, money } = useDesk();
  const { data, isLoading, error, refresh } = useStoreResource('recentSales');
  const date = data?.length && new Intl.DateTimeFormat(english ? 'en-GB' : 'ar-SY-u-nu-latn', {
    dateStyle: 'short', timeStyle: 'short', timeZone: data[0].timezone,
  });
  return (
    <Resource loading={isLoading} error={error} retry={refresh}>
      {data?.length ? (
        <div className="pos-recent">
          <table>
            {!inDialog && <caption>{t('مبيعات آخر 3 أيام', 'Sales in the last 3 days')}</caption>}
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

export function InvoiceSearch({ sale, onSale, busy, setBusy, dirty, combined }) {
  const { t, confirmDiscard } = useDesk();
  const { request } = useStoreManager();
  const field = useRef(null);
  const [invalid, setInvalid] = useState(false);
  const [missing, setMissing] = useState(false);
  const [failure, setFailure] = useState(null);
  const [number, setNumber] = useState(sale?.sale_number ?? combined?.orderNumber ?? '');
  const [recent, setRecent] = useState(false);
  const recentTitle = t('مبيعات آخر 3 أيام', 'Sales in the last 3 days');
  const label = combined ? t('رقم الطلب أو فاتورة بيع الفرع', 'Order or in-store invoice number')
    : t('رقم فاتورة بيع الفرع', 'In-store invoice number');
  const error = invalid
    ? number.trim()
      ? t('أدخل رقم فاتورة مثل POS-123.', 'Enter an invoice number such as POS-123.')
      : combined ? t('أدخل الرقم.', 'Enter a number.') : t('أدخل رقم فاتورة بيع الفرع.', 'Enter the in-store invoice number.')
    : combined?.error;

  async function open(value) {
    setRecent(false);
    setMissing(false);
    setFailure(null);
    combined?.clearError();
    const online = combined && !/^pos/i.test(value);
    if (!value || (!online && !/^POS-[0-9]{1,19}$/i.test(value))) {
      setInvalid(true);
      field.current?.focus();
      return;
    }
    setInvalid(false);
    if (dirty && !await confirmDiscard()) return;
    if (online) return combined.lookup(value);
    setBusy(true);
    try {
      onSale(await request('returnSale', value));
    } catch (error) {
      setFailure({ value, error });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="search pos-search">
      <form id="lookup" onSubmit={event => { event.preventDefault(); open(toLatinNum(number.trim())); }}>
        <label htmlFor="number">{label}</label>
        <div className="lookup">
          <input ref={field} id="number" dir="ltr" name="invoice" autoComplete="off" spellCheck={false}
            aria-invalid={Boolean(error)} aria-describedby={combined || error ? 'lookup-status' : undefined}
            value={number} onChange={event => {
              setNumber(event.target.value);
              setMissing(false);
              setInvalid(false);
              setFailure(null);
              combined?.clearError();
            }} />
          <button type="submit" className="primary" disabled={busy}>
            {busy ? t('جارٍ البحث…', 'Looking up…') : combined ? t('بحث', 'Search') : t('فتح الفاتورة', 'Open invoice')}
          </button>
          {combined && <button type="button" className="od-control pos-recent-trigger" disabled={busy}
            onClick={() => setRecent(true)}>{recentTitle}</button>}
        </div>
      </form>
      {combined
        ? <OrderLookupStatus order={combined.order} {...{ error, missing, setMissing }} />
        : error && <p id="lookup-status" role="alert">{error}</p>}
      {failure && <SaleLoadError error={failure.error} retry={() => open(failure.value)} />}
      {!combined && !sale && <RecentSales open={open} busy={busy} />}
      {recent && <Dialog title={recentTitle} close={() => setRecent(false)} className="pos-sales-dialog">
        <div className="pos-dialog-body"><RecentSales open={open} busy={busy} inDialog /></div>
      </Dialog>}
    </section>
  );
}

function SaleLoadError({ error, retry }) {
  const { t } = useDesk();
  return <>
    <p role="alert">{message(error, t)}</p>
    <Resource error={error} retry={retry} />
  </>;
}

function message(error, t) {
  return apiErrorMessage(error, {
    byCode: {
      pos_amounts: t('مبالغ الفاتورة المحفوظة بحاجة لمراجعة.', 'The saved invoice amounts need review.'),
      pos_wrong_store: t('يمكن إرجاع هذه الفاتورة في الفرع الذي باع فقط.', 'Return this invoice at the selling branch only.'),
      pos_expired: t('انتهت مهلة الإرجاع لهذه الفاتورة.', 'The return window for this invoice has closed.'),
      pos_stale: t('تغيّرت المسودة. افتحها من جديد.', 'The draft changed. Reopen it.'),
      pos_cash: t('المبلغ أكبر من رصيد خزينة الفرع.', 'The refund exceeds the branch cash balance.'),
      pos_product_deleted: t('حُذف المنتج ولا يمكن إرجاعه.', 'This product was deleted and cannot be returned.'),
      pos_share: t('يجب أن يكون مبلغ الردّ ضمن نصيب القطعة.', 'The refund must be within the piece’s share.'),
      pos_unavailable: t('لم تعد القطعة متاحة للإرجاع. راجع الفاتورة.', 'This piece is no longer available. Review the invoice.'),
    },
    byStatus: { 404: t('لم نجد الفاتورة أو المسودة.', 'Invoice or draft not found.') },
    byField: { invoice: t('أدخل رقم فاتورة يبدأ بـ POS-.', 'Enter an invoice number beginning with POS-.') },
  });
}

const outcomes = { accepted_sellable: 'sellable', accepted_damaged: 'damaged', rejected: 'rejected' };

function restore(draft) {
  return Object.fromEntries((draft?.items ?? []).map(item => {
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

function PieceAmount({ entry, busy, update }) {
  const { t, money } = useDesk();
  const { key, line, unit, amount, invalid } = entry;
  const id = 'refund-' + key;
  const label = t('مبلغ الردّ', 'Refund amount');
  return (
    <div className="pos-piece-amount">
      <label htmlFor={id}>{label} · {t('نصيب القطعة', 'Unit share')} <bdi dir="ltr">{money(unit.share)}</bdi></label>
      <input id={id} name={id} type="text" inputMode="decimal" dir="ltr" autoComplete="off"
        aria-label={label + ' ' + line.product_name + t('، القطعة ', ', piece ') + unit.unit_ordinal}
        aria-invalid={invalid} aria-describedby={invalid ? id + '-error' : undefined}
        disabled={busy} value={amount}
        onChange={event => update(key, { amount: toLatinNum(event.target.value).replace(/\u066B/g, '.') })} />
      {invalid && <span className="refund-popup-error" role="status" id={id + '-error'}>
        {t('أدخل مبلغاً بين 0 ونصيب القطعة بمنزلتين عشريتين كحد أقصى.', 'Enter 0 through the unit share, with up to two decimals.')}
      </span>}
    </div>
  );
}

function saleRefundMode(t, sale, draft, payoutEdited) {
  const rejected = draft.items.filter(item => item.outcome === 'rejected').length;
  const accepted = draft.items.length - rejected;
  const paid = draft.status === 'confirmed';
  let status;
  if (!accepted) {
    status = paid
      ? t('تم تسجيل القرارات دون صرف مبلغ.', 'Decisions recorded without payment.')
      : t('راجع القرارات قبل تسجيلها.', 'Review the decisions before recording them.');
  } else if (paid && Number(draft.actual_paid) === 0) {
    status = t('تم تسجيل الاستلام بلا صرف.', 'Receipt recorded without payment.');
  }
  return {
    reference: sale.sale_number,
    cashLimit: Math.max(0, sale.treasury_balance),
    payoutEdited,
    status,
    pieceLabel: t('قطعة', accepted === 1 ? 'piece' : 'pieces'),
    excludedLabel: rejected === 1
      ? t('قطعة مرفوضة خارج الفاتورة.', 'rejected piece excluded.')
      : t('قطع مرفوضة خارج الفاتورة.', 'rejected pieces excluded.'),
  };
}

export default function PosReturnReceipt({ store, initialDraft, refresh, setSavingKey, beforeSearch, combined }) {
  const { t, showToast, query } = useDesk();
  const onCard = import.meta.env.DEV && query.amountVariant === 'B';
  const { request } = useStoreManager();
  const [sale, setSale] = useState(combined?.sale ?? null);
  const [draft, setDraft] = useState(initialDraft);
  const [selection, setSelection] = useState(() => restore(initialDraft));
  const [dirty, setDirty] = useState(false);
  const [review, setReview] = useState(false);
  const [busy, setBusy] = useState(Boolean(initialDraft));
  const [initialNumber] = useState(initialDraft?.sale_number);
  const [loadError, setLoadError] = useState(null);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    if (!initialNumber) return;
    let active = true;
    request('returnSale', initialNumber).then(result => {
      if (active) setSale(result);
    }).catch(error => {
      if (active) setLoadError(error);
    }).finally(() => { if (active) setBusy(false); });
    return () => { active = false; };
  }, [initialNumber, request, reload]);

  if (loadError) return <SaleLoadError error={loadError} retry={() => {
    setLoadError(null);
    setBusy(true);
    setReload(current => current + 1);
  }} />;

  const units = (sale?.items ?? []).flatMap(item => {
    const line = { ...item, sale: true, snapshot: { product_id: item.product_id, name: item.product_name } };
    return item.units.map(unit => {
      const key = item.id + ':' + unit.unit_ordinal;
      const value = selection[key] ?? {};
      const amount = value.decision === 'rejected' ? '0.00' : value.amount ?? unit.share;
      const invalid = !/^\d{1,12}(?:\.\d{1,2})?$/.test(amount) || Number(amount) > Number(unit.share);
      const entry = { key, line, unit: { ...unit, gross_unit_amount: item.unit_price }, complete: unit.returned, value, amount, invalid };
      if (onCard && value.selected && value.choice === 'accept' && !unit.returned && !review) {
        return { ...entry, amountControl: <PieceAmount entry={entry} busy={busy} update={update} /> };
      }
      return entry;
    });
  });
  const selected = units.filter(unit => !unit.complete && unit.value.selected);
  const payout = selected.some(entry => entry.invalid) ? ''
    : (selected.reduce((sum, entry) => sum + Math.round(Number(entry.amount) * 100), 0) / 100).toFixed(2);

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

  function open(result) {
    setSale(result);
    setDraft(null);
    setSelection({});
    setDirty(false);
  }

  async function saveDraft() {
    const items = selected.map(({ line, unit, value, amount }) => ({
      sale_item_id: line.id, unit_ordinal: unit.unit_ordinal, outcome: outcomes[value.decision], amount,
      rejected_condition: value.decision === 'rejected' ? value.condition : undefined,
    }));
    const saved = await request('savePosReturn', draft?.id, { sale_id: sale.id, revision: draft?.revision, items });
    setDraft(saved);
    setDirty(false);
    return saved;
  }

  function save() {
    return perform(async () => {
      await saveDraft();
      await refresh('savePosReturn');
      setReview(true);
    });
  }

  function pay() {
    return perform(async () => {
      const reviewed = dirty ? await saveDraft() : draft;
      const paid = await request('confirmPosReturn', reviewed.id, reviewed.revision);
      setDraft(paid);
      setSelection(restore(paid));
      if (paid.replayed) {
        showToast({ type: 'info', message: t(
          'سُجّل هذا الإرجاع مسبقاً. نعرض النتيجة المحفوظة.',
          'This return was already confirmed. Showing the recorded result.',
        ) });
      }
      await refresh('confirmPosReturn');
    });
  }

  function close() {
    setReview(false);
    if (draft.status === 'confirmed') {
      combined?.close();
      setDraft(null);
      setSale(null);
      setSelection({});
    } else if (dirty) {
      setSelection(restore(draft));
      setDirty(false);
    }
  }

  return (
    <div data-edited={dirty}>
      <ReturnReceipt
        beforeSearch={beforeSearch}
        title={t('إرجاع بيع الفرع', 'In-store sale return')}
        search={<InvoiceSearch key={sale?.id} sale={sale} onSale={open} dirty={dirty} combined={combined}
          busy={busy || combined?.busy} setBusy={value => { setBusy(value); setSavingKey(value ? 'pos' : ''); }} />}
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
        {review && draft && <Refund order={sale} mode={saleRefundMode(t, sale, draft, dirty)} visit={{
          ...draft, preview_valid: true,
          items: selected.map(entry => ({
            id: entry.key, decision: entry.value.decision, unit_ordinal: entry.unit.unit_ordinal,
            refundable_amount: entry.unit.share, snapshot: entry.line.snapshot,
            amountControl: !onCard && draft.status === 'draft' && <PieceAmount entry={entry} busy={busy} update={update} />,
          })),
        }} actualPaid={draft.status === 'confirmed' ? draft.actual_paid : payout} changed={{}} busy={busy} onClose={close} onPay={pay} />}
      </ReturnReceipt>
    </div>
  );
}

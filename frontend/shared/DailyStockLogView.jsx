import { useCallback, useEffect, useState } from 'react';
import { Calendar, RefreshCw, Store } from 'lucide-react';
import { useAuthPreferences } from './authPreferencesContext.js';
import { siteTimestampParts } from './reports/siteTimestamp.js';
import './DailyStockLogView.css';

const TYPE_LABELS = {
  pos_return_restock: { ar: 'إرجاع بيع الفرع', en: 'In-store sale return' },
  pos_return_refund: { ar: 'ردّ بيع الفرع', en: 'In-store sale refund' },
  pos_sale: { ar: 'بيع حضوري', en: 'POS Sale' },
  transfer_out: { ar: 'صرف تحويل', en: 'Transfer Out' },
  transfer_in: { ar: 'استلام تحويل', en: 'Transfer In' },
  stock_intake: { ar: 'توريد مخزون', en: 'Stock Intake' },
  return_restock: { ar: 'إرجاع صالح للبيع', en: 'Return Restock' },
  online_order: { ar: 'تخصيص طلب أونلاين', en: 'Online Allocation' },
  refusal_restock: { ar: 'طرد مرفوض سليم', en: 'Refused Parcel Restock' },
};

function formatTimeWestern(value, english, timeZone) {
  const parts = siteTimestampParts(value, timeZone);
  if (!parts) return '-';
  const { day, month, year, hour, minute } = parts;
  const date = english ? `${year}-${month}-${day}` : `${day}/${month}/${year}`;
  return `${date} ${hour}:${minute}`;
}

export default function DailyStockLogView({
  loadDailyLog,
  showStoreFilter = false,
  initialDate = '',
  initialStoreId = '',
  onFilterChange,
}) {
  const { preferences } = useAuthPreferences();
  const english = preferences.language === 'en';
  const [date, setDate] = useState(initialDate);
  const [storeId, setStoreId] = useState(initialStoreId);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const fetchLog = useCallback(async (signal) => {
    setLoading(true);
    setError('');
    try {
      const query = {};
      if (date) query.date = date;
      if (showStoreFilter && storeId) query.store_id = storeId;
      const result = await loadDailyLog(query, signal);
      if (!signal?.aborted) {
        setData(result);
      }
    } catch (err) {
      if (err?.name === 'AbortError' || signal?.aborted) return;
      console.error('DailyStockLogView.fetchLog: failed to load daily stock log', {
        status: err?.status,
        message: err?.message,
      });
      setError(english
        ? 'Could not load the daily stock log. Try again.'
        : 'تعذّر تحميل السجل اليومي لحركات المخزون. حاول مرة أخرى.');
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [date, storeId, showStoreFilter, loadDailyLog, english]);

  useEffect(() => {
    const controller = new AbortController();
    fetchLog(controller.signal);
    return () => controller.abort();
  }, [fetchLog]);

  function handleDateChange(nextDate) {
    setDate(nextDate);
    onFilterChange?.({ date: nextDate || undefined, store_id: showStoreFilter && storeId ? storeId : undefined });
  }

  function handleStoreChange(nextStoreId) {
    setStoreId(nextStoreId);
    onFilterChange?.({ date: date || undefined, store_id: nextStoreId || undefined });
  }

  const movements = data?.movements ?? [];
  let incoming = 0;
  let outgoing = 0;
  let sales = 0;
  for (const row of movements) {
    const delta = Number(row.quantity_delta || 0);
    incoming += Math.max(0, delta);
    outgoing += Math.max(0, -delta);
    if (row.type === 'pos_sale') sales += Math.abs(delta);
  }
  const stores = data?.stores ?? [];
  const displayDate = date || data?.date || '';

  return (
    <section className="daily-log-page" dir={english ? 'ltr' : 'rtl'} aria-labelledby="daily-log-heading">
      <div className="daily-log-page__header">
        <div className="daily-log-page__titleGroup">
          <div>
            <h2 id="daily-log-heading" className="daily-log-page__title">
              {english ? 'Daily Stock Log' : 'السجل اليومي'}
            </h2>
          </div>
        </div>

        <div className="daily-log-page__controls">
          <label className="daily-log-page__field">
            <span className="daily-log-page__fieldLabel">
              <Calendar size={14} aria-hidden="true" />
              <span>{english ? 'Date' : 'التاريخ'}</span>
            </span>
            <input
              type="date"
              value={displayDate}
              onChange={(event) => handleDateChange(event.target.value)}
              dir="ltr"
            />
          </label>

          {showStoreFilter ? (
            <label className="daily-log-page__field">
              <span className="daily-log-page__fieldLabel">
                <Store size={14} aria-hidden="true" />
                <span>{english ? 'Location' : 'الموقع'}</span>
              </span>
              <select
                value={storeId}
                onChange={(event) => handleStoreChange(event.target.value)}
              >
                <option value="">{english ? 'All locations' : 'الكل'}</option>
                {stores.map((store) => (
                  <option key={store.id} value={String(store.id)}>
                    {store.name}
                  </option>
                ))}
              </select>
            </label>
          ) : null}

          <button
            type="button"
            className="daily-log-page__refreshBtn"
            onClick={() => fetchLog()}
            disabled={loading}
          >
            <RefreshCw size={15} strokeWidth={1.8} aria-hidden="true" />
            <span>{english ? 'Refresh' : 'تحديث'}</span>
          </button>
        </div>
      </div>

      <p className="daily-log-page__subtitle">
        {english
          ? `Completed stock-changing movements for ${displayDate} (${movements.length})`
          : `حركات الرصيد الفعلية ليوم ${displayDate} (${movements.length})`}
      </p>
      <p className="daily-log-page__subtitle" aria-label={english ? 'Movement summary' : 'ملخص حركة اليوم'}>
        {english ? `Sales: ${sales}, Incoming: ${incoming}, Outgoing: ${outgoing}` : `مبيعات: ${sales}، وارد: ${incoming}، صادر: ${outgoing}`}
      </p>

      {error ? (
        <div className="daily-log-page__alert" role="alert">
          <span>{error}</span>
          <button type="button" onClick={() => fetchLog()}>
            {english ? 'Try again' : 'إعادة المحاولة'}
          </button>
        </div>
      ) : null}

      {loading && !data ? (
        <p className="daily-log-page__status" role="status">
          {english ? 'Loading daily stock log...' : 'جارٍ تحميل السجل اليومي...'}
        </p>
      ) : movements.length === 0 ? (
        <div className="daily-log-page__empty">
          <p>
            {english
              ? 'No completed stock movements were recorded for this date.'
              : 'لا توجد حركات رصيد فعلية مسجّلة لهذا اليوم.'}
          </p>
        </div>
      ) : (
        <div className="daily-log-page__tableWrap">
          <table className="daily-log-page__table">
            <thead>
              <tr>
                <th>{english ? 'Time' : 'الوقت'}</th>
                <th>{english ? 'Product' : 'الصنف'}</th>
                <th>{english ? 'Movement' : 'نوع الحركة'}</th>
                <th>{english ? 'Actual incoming' : 'الوارد الفعلي'}</th>
                <th>{english ? 'Actual outgoing' : 'الصادر الفعلي'}</th>
                {showStoreFilter ? <th>{english ? 'Location' : 'الموقع'}</th> : null}
                <th>{english ? 'Reference' : 'المرجع'}</th>
              </tr>
            </thead>
            <tbody>
              {movements.map((row) => {
                const label = TYPE_LABELS[row.type]?.[english ? 'en' : 'ar'] || row.type;
                const delta = Number(row.quantity_delta || 0);
                return (
                  <tr key={row.id}>
                    <td><bdi dir="ltr">{formatTimeWestern(row.occurred_at, english, data.timezone)}</bdi></td>
                    <td><bdi>{row.product_name || '-'}</bdi></td>
                    <td>{label}</td>
                    <td className="daily-log-page__qtyIn"><bdi dir="ltr">{row.quantity_delta === null ? '—' : Math.max(0, delta)}</bdi></td>
                    <td className="daily-log-page__qtyOut"><bdi dir="ltr">{row.quantity_delta === null ? '—' : Math.max(0, -delta)}</bdi></td>
                    {showStoreFilter ? <td><bdi>{row.store_name || '-'}</bdi></td> : null}
                    <td><bdi dir="ltr">{row.reference || '-'}</bdi></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

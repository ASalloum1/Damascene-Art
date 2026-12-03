import { useCallback, useEffect, useState } from 'react';
import { Calendar, ClipboardList, RefreshCw, Store } from 'lucide-react';
import { useAuthPreferences } from './authPreferencesContext.js';
import './DailyStockLogView.css';

const TYPE_LABELS = {
  pos_sale: { ar: 'بيع حضوري', en: 'POS Sale' },
  transfer_out: { ar: 'صرف تحويل', en: 'Transfer Out' },
  transfer_in: { ar: 'استلام تحويل', en: 'Transfer In' },
  stock_intake: { ar: 'توريد مخزون', en: 'Stock Intake' },
  return_restock: { ar: 'إرجاع صالح للبيع', en: 'Return Restock' },
  online_order: { ar: 'تخصيص طلب أونلاين', en: 'Online Allocation' },
};

function formatTimeWestern(isoString, english) {
  if (!isoString) return '-';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '-';
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  const yyyy = String(date.getFullYear());
  const mo = String(date.getMonth() + 1).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  return english ? `${yyyy}-${mo}-${dd} ${hh}:${mm}` : `${dd}/${mo}/${yyyy} ${hh}:${mm}`;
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
  const incoming = movements.reduce((sum, row) => sum + Math.max(0, Number(row.quantity_delta || 0)), 0);
  const outgoing = movements.reduce((sum, row) => sum + Math.max(0, -Number(row.quantity_delta || 0)), 0);
  const sales = movements.filter((row) => row.type === 'pos_sale')
    .reduce((sum, row) => sum + Math.abs(Number(row.quantity_delta || 0)), 0);
  const stores = data?.stores ?? [];
  const displayDate = data?.date || date || new Date().toISOString().slice(0, 10);

  return (
    <section className="daily-log-page" aria-labelledby="daily-log-heading">
      <div className="daily-log-page__header">
        <div className="daily-log-page__titleGroup">
          <div className="daily-log-page__iconBox" aria-hidden="true">
            <ClipboardList size={22} strokeWidth={1.8} />
          </div>
          <div>
            <h2 id="daily-log-heading" className="daily-log-page__title">
              {english ? 'Daily Stock Log' : 'السجل اليومي'}
            </h2>
            <p className="daily-log-page__subtitle">
              {english
                ? `Completed stock-changing movements for ${displayDate} (${movements.length})`
                : `حركات الرصيد الفعلية ليوم ${displayDate} (${movements.length})`}
            </p>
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
              value={date}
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
                    <td dir="ltr">{formatTimeWestern(row.occurred_at, english)}</td>
                    <td>{row.product_name || '-'}</td>
                    <td>
                      <span className={`daily-log-page__badge daily-log-page__badge--${row.direction === 'in' ? 'in' : 'out'}`}>
                        {label}
                      </span>
                    </td>
                    <td dir="ltr" className="daily-log-page__qtyIn">{Math.max(0, delta)}</td>
                    <td dir="ltr" className="daily-log-page__qtyOut">{Math.max(0, -delta)}</td>
                    {showStoreFilter ? <td>{row.store_name || '-'}</td> : null}
                    <td dir="ltr">{row.reference || '-'}</td>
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

import { Calendar } from 'lucide-react';
import { useDesk } from './deskContext.js';

export default function DateFilter({ query, onFilter, defaultMode = '' }) {
  const { t } = useDesk();
  const mode = query.dateMode || defaultMode || 'all';

  function selectMode(nextMode) {
    const resolved = nextMode || 'all';
    onFilter({
      dateMode: resolved,
      dateDay: resolved === 'day' ? query.dateDay || null : null,
      dateMonth: resolved === 'month' ? query.dateMonth || null : null,
      dateFrom: resolved === 'range' ? query.dateFrom || null : null,
      dateTo: resolved === 'range' ? query.dateTo || null : null,
    });
  }

  const pickers = (
    <>
      {mode === 'day' ? (
        <input
          type="date"
          name="dateDay"
          autoComplete="off"
          aria-label={t('اليوم', 'Day')}
          value={query.dateDay || ''}
          onChange={(event) => onFilter({ dateMode: 'day', dateDay: event.target.value || null })}
        />
      ) : null}
      {mode === 'month' ? (
        <input
          type="month"
          name="dateMonth"
          autoComplete="off"
          aria-label={t('الشهر', 'Month')}
          value={query.dateMonth || ''}
          onChange={(event) => onFilter({ dateMode: 'month', dateMonth: event.target.value || null })}
        />
      ) : null}
      {mode === 'range' ? (
        <span className="od-date-range">
          <input
            type="date"
            name="dateFrom"
            autoComplete="off"
            aria-label={t('من تاريخ', 'From date')}
            value={query.dateFrom || ''}
            max={query.dateTo || undefined}
            onChange={(event) => onFilter({ dateMode: 'range', dateFrom: event.target.value || null })}
          />
          <span className="od-date-sep" aria-hidden="true">
            {t('إلى', 'to')}
          </span>
          <input
            type="date"
            name="dateTo"
            autoComplete="off"
            aria-label={t('إلى تاريخ', 'To date')}
            value={query.dateTo || ''}
            min={query.dateFrom || undefined}
            onChange={(event) => onFilter({ dateMode: 'range', dateTo: event.target.value || null })}
          />
        </span>
      ) : null}
    </>
  );

  return (
    <div className="od-date-filter" role="group" aria-label={t('تصفية التاريخ', 'Date filter')}>
      <span className="od-date-select-wrap" data-active={mode !== 'all'}>
        <Calendar size={15} aria-hidden="true" />
        <select
          autoComplete="off"
          name="dateMode"
          className="od-date-mode"
          aria-label={t('الفترة الزمنية', 'Date range')}
          value={mode}
          onChange={(event) => selectMode(event.target.value)}
        >
          <option value="today">{t('اليوم', 'Today')}</option>
          <option value="this_month">{t('هذا الشهر', 'This month')}</option>
          <option value="day">{t('يوم محدد', 'Single day')}</option>
          <option value="month">{t('شهر محدد', 'Month')}</option>
          <option value="range">{t('فترة محددة', 'Date range')}</option>
          <option value="all">{t('كل التواريخ', 'All dates')}</option>
        </select>
      </span>
      {pickers}
    </div>
  );
}

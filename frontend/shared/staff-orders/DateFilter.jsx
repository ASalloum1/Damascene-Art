import { Calendar, X } from 'lucide-react';
import { useDesk } from './deskContext.js';

export default function DateFilter({ query, onFilter }) {
  const { t } = useDesk();
  const mode = query.dateMode || '';
  const customMode = ['day', 'month', 'range'].includes(mode) ? mode : '';

  function selectMode(nextMode) {
    onFilter({
      dateMode: nextMode || null,
      dateDay: nextMode === 'day' ? query.dateDay || null : null,
      dateMonth: nextMode === 'month' ? query.dateMonth || null : null,
      dateFrom: nextMode === 'range' ? query.dateFrom || null : null,
      dateTo: nextMode === 'range' ? query.dateTo || null : null,
    });
  }

  return (
    <div className="od-date-filter" role="group" aria-label={t('تصفية التاريخ', 'Date filter')}>
      <div className="od-date-presets">
        <button
          type="button"
          className="od-date-preset"
          aria-pressed={mode === 'today'}
          onClick={() => selectMode(mode === 'today' ? '' : 'today')}
        >
          {t('اليوم', 'Today')}
        </button>
        <button
          type="button"
          className="od-date-preset"
          aria-pressed={mode === 'this_month'}
          onClick={() => selectMode(mode === 'this_month' ? '' : 'this_month')}
        >
          {t('هذا الشهر', 'This month')}
        </button>
      </div>
      <span className="od-date-select-wrap">
        <Calendar size={14} aria-hidden="true" />
        <select
          autoComplete="off"
          name="dateMode"
          aria-label={t('نوع تصفية التاريخ', 'Date filter type')}
          value={customMode}
          onChange={(event) => selectMode(event.target.value)}
        >
          <option value="">{t('كل التواريخ', 'All dates')}</option>
          <option value="day">{t('يوم محدد', 'Single day')}</option>
          <option value="month">{t('شهر محدد', 'Month')}</option>
          <option value="range">{t('فترة محددة', 'Date range')}</option>
        </select>
      </span>
      {mode === 'day' ? (
        <input
          type="date"
          name="dateDay"
          autoComplete="off"
          aria-label={t('اليوم', 'Day')}
          value={query.dateDay || ''}
          onChange={(event) => onFilter({ dateDay: event.target.value || null })}
        />
      ) : null}
      {mode === 'month' ? (
        <input
          type="month"
          name="dateMonth"
          autoComplete="off"
          aria-label={t('الشهر', 'Month')}
          value={query.dateMonth || ''}
          onChange={(event) => onFilter({ dateMonth: event.target.value || null })}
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
            onChange={(event) => onFilter({ dateFrom: event.target.value || null })}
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
            onChange={(event) => onFilter({ dateTo: event.target.value || null })}
          />
        </span>
      ) : null}
      {mode ? (
        <button
          type="button"
          className="od-date-clear"
          aria-label={t('مسح فلتر التاريخ', 'Clear date filter')}
          onClick={() => selectMode('')}
        >
          <X size={14} aria-hidden="true" />
        </button>
      ) : null}
    </div>
  );
}

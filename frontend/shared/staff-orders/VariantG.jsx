import { ArrowDown, ArrowLeft, ArrowUp, ArrowUpDown, ChevronLeft, ChevronRight } from 'lucide-react';
import { useDesk } from './deskContext.js';
import { contact, label } from './labels.js';
import { ProductPhoto } from './ProductLine.jsx';
import table from '../ui/table.module.css';

function StatusLabel({ row }) {
  const { t } = useDesk();
  const ready = row.can_ship && row.can_cancel;
  return (
    <span className="od-status vg-status" data-status={ready ? 'ready' : row.status}>
      {ready ? t('جاهز للشحن', 'Ready to ship') : label(t, row.status)}
    </span>
  );
}

function LedgerSummaryStrip({ rows }) {
  const { t, money } = useDesk();
  let totalAmount = 0;
  let urgentCount = 0;
  for (const row of rows) {
    totalAmount += Number(row.amount ?? row.total ?? 0);
    if (row.status === 'new' || row.status === 'processing' || (row.can_ship && row.can_cancel)) urgentCount += 1;
  }

  return (
    <div className="vg-summary-bar">
      <span>
        {t('السجلات المعروضة', 'Shown')}: <strong>{rows.length}</strong>
      </span>
      <span>
        {t('مجموع البضاعة', 'Merchandise total')}:{' '}
        <strong>
          <bdi dir="ltr">{money(totalAmount)}</bdi>
        </strong>
      </span>
      <span>
        {t('قيد العمل', 'Active')}: <strong>{urgentCount}</strong>
      </span>
    </div>
  );
}

function FocusedWorkbench({ rows, selected, select, close, details }) {
  const { t } = useDesk();
  const index = rows.findIndex((r) => r.id === selected.id);
  const prev = index > 0 ? rows[index - 1] : null;
  const next = index >= 0 && index < rows.length - 1 ? rows[index + 1] : null;

  return (
    <section className="vg-workbench" aria-label={t('معالجة السجل', 'Record workbench')}>
      <header className="vg-stepper">
        <button type="button" className="vg-back-btn" onClick={close}>
          <ArrowLeft size={15} aria-hidden="true" />
          <span>{t('العودة إلى الجدول', 'Back to ledger')}</span>
        </button>
        <div className="vg-stepper-nav">
          {index >= 0 ? (
            <span className="vg-stepper-pos">
              <bdi dir="ltr">
                {index + 1} / {rows.length}
              </bdi>
            </span>
          ) : null}
          <button
            type="button"
            className="od-control vg-step-btn"
            disabled={!prev}
            aria-label={t('السجل السابق', 'Previous record')}
            onClick={() => prev && select(prev)}
          >
            <ChevronRight size={15} aria-hidden="true" />
            <span>{t('السابق', 'Prev')}</span>
          </button>
          <button
            type="button"
            className="od-control vg-step-btn"
            disabled={!next}
            aria-label={t('السجل التالي', 'Next record')}
            onClick={() => next && select(next)}
          >
            <span>{t('التالي', 'Next')}</span>
            <ChevronLeft size={15} aria-hidden="true" />
          </button>
        </div>
      </header>
      <div className="vg-workbench-body">
        {details(selected)}
      </div>
    </section>
  );
}

// The online manager's customer orders (#272, variant G): a ledger whose rows open a workbench.
export default function VariantG({ rows, selected, select, close, details, sort, sortBy }) {
  const { t, date, money } = useDesk();

  if (selected) {
    return <FocusedWorkbench rows={rows} selected={selected} select={select} close={close} details={details} />;
  }

  const sortIcon = (key) =>
    sort.key !== key ? (
      <ArrowUpDown size={13} aria-hidden="true" />
    ) : sort.direction === 'asc' ? (
      <ArrowUp size={13} aria-hidden="true" />
    ) : (
      <ArrowDown size={13} aria-hidden="true" />
    );
  const ariaSort = (key) =>
    sort.key !== key ? 'none' : sort.direction === 'asc' ? 'ascending' : 'descending';

  // Owner, round 8: the whole row opens processing; the order number stays the row's one
  // focusable control, so Tab + Enter opens it too.
  const openFromRow = (event, row) => {
    if (event.target.closest('button, a, input, select, textarea, label, summary')) return;
    if (window.getSelection()?.toString()) return;
    select(row);
  };

  return (
    <div className="vg-ledger">
      <LedgerSummaryStrip rows={rows} />
      <div className="vg-table-shell">
        <table className={`${table.table} ${table.sticky} vg-table`} data-row-open>
          <thead>
            <tr>
              <th>{t('رقم الطلب', 'Order')}</th>
              <th>{t('العميل', 'Customer')}</th>
              <th>{t('المنتجات', 'Products')}</th>
              <th>{t('الحالة', 'Status')}</th>
              <th aria-sort={ariaSort('date')}>
                <button type="button" className={table.sort} onClick={() => sortBy('date')}>
                  {t('التاريخ', 'Date')}
                  {sortIcon('date')}
                </button>
              </th>
              <th className={`${table.end} vg-col-end`} aria-sort={ariaSort('amount')}>
                <button type="button" className={table.sort} onClick={() => sortBy('amount')}>
                  {t('المبلغ', 'Amount')}
                  {sortIcon('amount')}
                </button>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const firstItem = row.items?.[0];
              return (
                <tr key={row.id} data-selected={selected?.id === row.id} onClick={(event) => openFromRow(event, row)}>
                  <td>
                    <button
                      type="button"
                      className="vg-order-btn"
                      aria-label={t('فتح ', 'Open ') + row.order_number}
                      onClick={() => select(row)}
                    >
                      <bdi dir="ltr">{row.order_number}</bdi>
                    </button>
                  </td>
                  <td>
                    <div className="vg-primary-cell">
                      {firstItem ? <ProductPhoto item={firstItem} /> : null}
                      <div>
                        <strong>
                          <bdi>{contact(row).name}</bdi>
                        </strong>
                        {contact(row).email ? (
                          <small>
                            <bdi dir="ltr">{contact(row).email}</bdi>
                          </small>
                        ) : null}
                      </div>
                    </div>
                  </td>
                  <td>
                    <span className="vg-items-text">
                      <bdi>
                        {(row.items ?? [])
                          .map((i) => i.product_name)
                          .filter(Boolean)
                          .join(t('، ', ', ')) || '—'}
                      </bdi>
                    </span>
                  </td>
                  <td>
                    <StatusLabel row={row} />
                  </td>
                  <td>
                    <bdi dir="ltr">{date(row.date ?? row.placed_at)}</bdi>
                  </td>
                  <td className={`${table.end} vg-col-end`}>
                    <strong>
                      <bdi dir="ltr">{money(row.amount ?? row.total)}</bdi>
                    </strong>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

import { ArrowDown, ArrowLeft, ArrowUp, ArrowUpDown, ChevronLeft, ChevronRight, Eye } from 'lucide-react';
import { useDesk } from './deskContext.js';
import { contact, label, locationLabel } from './labels.js';
import { ProductPhoto } from './ProductLine.jsx';

function StatusLabel({ row }) {
  const { t } = useDesk();
  const ready = row.can_ship && row.can_cancel;
  return (
    <span className="od-status vg-status" data-status={ready ? 'ready' : row.status}>
      {ready ? t('جاهز للشحن', 'Ready to ship') : label(t, row.status)}
    </span>
  );
}

function LedgerSummaryStrip({ rows, task }) {
  const { t, money } = useDesk();
  let totalAmount = 0;
  let totalPieces = 0;
  let urgentCount = 0;
  for (const row of rows) {
    if (task) {
      totalPieces += Number(row.quantity ?? 1);
      if (row.status === 'reserved' || row.status === 'shortage') urgentCount += 1;
    } else {
      totalAmount += Number(row.amount ?? row.total ?? 0);
      if (row.status === 'new' || row.status === 'processing' || (row.can_ship && row.can_cancel)) urgentCount += 1;
    }
  }

  return (
    <div className="vg-summary-bar">
      <span>
        {t('السجلات المعروضة', 'Shown')}: <strong>{rows.length}</strong>
      </span>
      {task ? (
        <>
          <span>
            {t('مجموع القطع', 'Total pieces')}: <strong>{totalPieces}</strong>
          </span>
          <span>
            {t('يتطلب إجراءً', 'Needs action')}: <strong>{urgentCount}</strong>
          </span>
        </>
      ) : (
        <>
          <span>
            {t('مجموع البضاعة', 'Merchandise total')}:{' '}
            <strong>
              <bdi dir="ltr">{money(totalAmount)}</bdi>
            </strong>
          </span>
          <span>
            {t('قيد العمل', 'Active')}: <strong>{urgentCount}</strong>
          </span>
        </>
      )}
    </div>
  );
}

function FocusedWorkbench({ rows, selected, select, close, details, task }) {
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
      <div className="vg-workbench-body" data-task={task}>
        {details(selected)}
      </div>
    </section>
  );
}

export default function VariantG({ rows, role, selected, select, close, details, sort, sortBy }) {
  const { t, date, money, catalog } = useDesk();
  const task = role === 'task';
  const admin = role === 'admin';

  if (selected && !admin) {
    return (
      <FocusedWorkbench
        rows={rows}
        selected={selected}
        select={select}
        close={close}
        details={details}
        task={task}
      />
    );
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

  // Online orders (owner, round 8): the whole row opens processing; the order number stays the
  // row's one focusable control, so Tab + Enter opens it too.
  const rowOpens = !admin && !task;
  const openFromRow = (event, row) => {
    if (event.target.closest('button, a, input, select, textarea, label, summary')) return;
    if (window.getSelection()?.toString()) return;
    select(row);
  };

  return (
    <div className="vg-ledger">
      <LedgerSummaryStrip rows={rows} task={task} />
      <div className="vg-table-shell">
        <table className="vg-table" data-row-open={rowOpens || undefined}>
          <thead>
            <tr>
              <th>{t('رقم الطلب', 'Order')}</th>
              <th>{task ? t('المنتج', 'Product') : t('الزبون', 'Customer')}</th>
              <th>{task ? t('المسار', 'Route') : admin ? t('المتجر والدفع', 'Store & payment') : t('القطع', 'Items')}</th>
              <th>{t('الحالة', 'Status')}</th>
              {!task ? (
                <th aria-sort={ariaSort('date')}>
                  <button
                    type="button"
                    className="vg-th-sort"
                    onClick={() => sortBy('date')}
                  >
                    {t('التاريخ', 'Date')}
                    {sortIcon('date')}
                  </button>
                </th>
              ) : (
                <th className="vg-col-end">{t('الكمية', 'Qty')}</th>
              )}
              <th className="vg-col-end" aria-sort={task ? undefined : ariaSort('amount')}>
                {!task ? (
                  <button
                    type="button"
                    className="vg-th-sort"
                    onClick={() => sortBy('amount')}
                  >
                    {t('المبلغ', 'Amount')}
                    {sortIcon('amount')}
                  </button>
                ) : (
                  t('القيمة', 'Value')
                )}
              </th>
              {rowOpens ? null : (
                <th className="vg-col-end">
                  <span className="vf-sr-only">{t('فتح', 'Open')}</span>
                </th>
              )}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const firstItem = task ? row : row.items?.[0];
              const taskValue =
                task && catalog.get(row.product_name)?.price != null
                  ? row.quantity * catalog.get(row.product_name).price
                  : null;
              const storesText = row.stores?.map((s) => locationLabel(t, s.name)).join(t('، ', ', '));
              return (
                <tr
                  key={row.id}
                  data-selected={selected?.id === row.id}
                  onClick={rowOpens ? (event) => openFromRow(event, row) : undefined}
                >
                  <td>
                    <button
                      type="button"
                      className="vg-order-btn"
                      aria-label={rowOpens ? t('فتح ', 'Open ') + row.order_number : undefined}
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
                          <bdi>{task ? row.product_name : contact(row).name}</bdi>
                        </strong>
                        {!task && contact(row).email ? (
                          <small>
                            <bdi dir="ltr">{contact(row).email}</bdi>
                          </small>
                        ) : null}
                      </div>
                    </div>
                  </td>
                  <td>
                    {task ? (
                      <span className="vg-route-text">
                        <bdi>{locationLabel(t, row.source_name)}</bdi>
                        <span aria-hidden="true">→</span>
                        <bdi>{locationLabel(t, row.destination?.name)}</bdi>
                      </span>
                    ) : admin ? (
                      <div className="vg-stack-cell">
                        <span>
                          <bdi>{storesText || '—'}</bdi>
                        </span>
                        <small>{label(t, row.payment_method)}</small>
                      </div>
                    ) : (
                      <span className="vg-items-text">
                        <bdi>
                          {(row.items ?? [])
                            .map((i) => i.product_name)
                            .filter(Boolean)
                            .join(t('، ', ', ')) || '—'}
                        </bdi>
                      </span>
                    )}
                  </td>
                  <td>
                    <StatusLabel row={row} />
                  </td>
                  {!task ? (
                    <td>
                      <bdi dir="ltr">{date(row.date ?? row.placed_at)}</bdi>
                    </td>
                  ) : (
                    <td className="vg-col-end">
                      {row.quantity} {t('قطعة', 'pcs')}
                    </td>
                  )}
                  <td className="vg-col-end">
                    <strong>
                      <bdi dir="ltr">
                        {task
                          ? taskValue != null
                            ? money(taskValue)
                            : '—'
                          : money(row.amount ?? row.total)}
                      </bdi>
                    </strong>
                  </td>
                  {rowOpens ? null : (
                    <td className="vg-col-end">
                      <button
                        type="button"
                        className="od-control vg-open-btn"
                        aria-label={t('فتح ', 'Open ') + row.order_number}
                        onClick={() => select(row)}
                      >
                        {admin ? <Eye size={14} aria-hidden="true" /> : <ChevronLeft size={14} aria-hidden="true" />}
                        <span>{admin ? t('تفاصيل', 'Details') : t('معالجة', 'Work')}</span>
                      </button>
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

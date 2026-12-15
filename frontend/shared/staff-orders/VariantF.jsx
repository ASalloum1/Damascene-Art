import { useState } from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronLeft, Eye, Package, Truck, UserRound } from 'lucide-react';
import { useDesk } from './deskContext.js';
import Drawer from './Drawer.jsx';
import { contact, label, locationLabel } from './labels.js';
import { ProductPhoto } from './ProductLine.jsx';

function StatusChip({ row }) {
  const { t } = useDesk();
  const ready = row.can_ship && row.can_cancel;
  return (
    <span className="od-status vf-status" data-status={ready ? 'ready' : row.status}>
      {ready ? t('جاهز للشحن', 'Ready to ship') : label(t, row.status)}
    </span>
  );
}

function stageForRow(row, task) {
  if (task) {
    if (row.status === 'reserved') return 'reserved';
    if (row.status === 'in_transit') return 'in_transit';
    if (row.status === 'shortage') return 'shortage';
    if (row.status === 'received') return 'received';
    return 'other';
  }
  if (row.can_ship && row.can_cancel) return 'ready';
  if (row.status === 'new') return 'new';
  if (row.status === 'processing') return 'processing';
  if (row.status === 'shipped') return 'shipped';
  return 'closed';
}

function stageDefs(t, task) {
  if (task) {
    return [
      { id: 'reserved', title: t('بانتظار التسليم', 'Awaiting handoff'), tone: 'gold' },
      { id: 'in_transit', title: t('بالطريق للأونلاين', 'In transit'), tone: 'gold' },
      { id: 'shortage', title: t('نقص للمتابعة', 'Shortage'), tone: 'danger' },
      { id: 'received', title: t('مستلم', 'Received'), tone: 'success' },
      { id: 'other', title: t('حالات أخرى', 'Other'), tone: 'muted' },
    ];
  }
  return [
    { id: 'new', title: t('جديد', 'New'), tone: 'gold' },
    { id: 'processing', title: t('قيد التجهيز', 'Processing'), tone: 'gold' },
    { id: 'ready', title: t('جاهز للشحن', 'Ready to ship'), tone: 'accent' },
    { id: 'shipped', title: t('تم الشحن', 'Shipped'), tone: 'gold' },
    { id: 'closed', title: t('مكتمل ومرفوض', 'Completed & refused'), tone: 'success' },
  ];
}

function TicketCard({ row, task, active, onSelect }) {
  const { t, date, money, catalog } = useDesk();
  const leadItem = task ? row : row.items?.[0];
  const extraCount = !task && row.items?.length > 1 ? row.items.length - 1 : 0;
  const taskPrice =
    task && catalog.get(row.product_name)?.price != null ? row.quantity * catalog.get(row.product_name).price : null;

  return (
    <article className="vf-ticket" data-active={active}>
      <div className="vf-ticket-top">
        <button
          type="button"
          className="vf-ticket-num"
          aria-current={active ? 'true' : undefined}
          onClick={() => onSelect(row)}
        >
          <bdi dir="ltr">{row.order_number}</bdi>
        </button>
        {!task ? (
          <time>
            <bdi dir="ltr">{date(row.date ?? row.placed_at)}</bdi>
          </time>
        ) : (
          <small>
            <bdi>{locationLabel(t, row.source_name)}</bdi>
          </small>
        )}
      </div>
      <div className="vf-ticket-mid">
        {leadItem ? <ProductPhoto item={leadItem} /> : null}
        <button type="button" className="vf-ticket-info" onClick={() => onSelect(row)}>
          <span className="vf-ticket-name">
            <bdi>{task ? row.product_name : contact(row).name}</bdi>
          </span>
          <small className="vf-ticket-sub">
            {task ? (
              <>
                <Truck size={12} aria-hidden="true" />
                <bdi>{locationLabel(t, row.destination?.name)}</bdi>
              </>
            ) : (
              <>
                <Package size={12} aria-hidden="true" />
                <bdi>{leadItem?.product_name || '—'}</bdi>
                {extraCount > 0 ? <em className="vf-more">+{extraCount}</em> : null}
              </>
            )}
          </small>
        </button>
      </div>
      <div className="vf-ticket-foot">
        <span className="vf-ticket-meta">
          {task ? (
            <>
              {row.quantity} {t('قطعة', 'pcs')}
              {taskPrice != null ? (
                <>
                  {' · '}
                  <bdi dir="ltr">{money(taskPrice)}</bdi>
                </>
              ) : null}
            </>
          ) : (
            <strong className="vf-amount">
              <bdi dir="ltr">{money(row.amount ?? row.total)}</bdi>
            </strong>
          )}
        </span>
        <button type="button" className="vf-ticket-open" onClick={() => onSelect(row)}>
          <span>{t('فتح', 'Open')}</span>
          <ChevronLeft size={13} aria-hidden="true" />
        </button>
      </div>
    </article>
  );
}

function AdminPipelineLedger({ rows, allRows, selected, select, sort, sortBy, statusQuery, onStatusFilter }) {
  const { t, date, money } = useDesk();
  const statusCounts = new Map();
  for (const row of allRows) {
    statusCounts.set(row.status, (statusCounts.get(row.status) ?? 0) + 1);
  }
  const sortIcon = (key) =>
    sort.key !== key ? <ArrowUpDown size={13} aria-hidden="true" /> : sort.direction === 'asc' ? <ArrowUp size={13} aria-hidden="true" /> : <ArrowDown size={13} aria-hidden="true" />;

  return (
    <div className="vf-admin-wrap">
      <nav className="vf-stage-rail" aria-label={t('تصفية سريعة حسب الحالة', 'Quick status filter')}>
        <button
          type="button"
          className="vf-stage-pill"
          aria-pressed={!statusQuery}
          onClick={() => onStatusFilter('')}
        >
          <span>{t('الكل', 'All')}</span>
          <strong>{allRows.length}</strong>
        </button>
        {[...statusCounts.entries()].map(([statusKey, count]) => (
          <button
            key={statusKey}
            type="button"
            className="vf-stage-pill"
            aria-pressed={statusQuery === statusKey}
            onClick={() => onStatusFilter(statusQuery === statusKey ? '' : statusKey)}
          >
            <span className="od-status" data-status={statusKey}>
              {label(t, statusKey)}
            </span>
            <strong>{count}</strong>
          </button>
        ))}
      </nav>

      <div className="vf-table-wrap">
        <table className="vf-table">
          <thead>
            <tr>
              <th>{t('الطلب', 'Order')}</th>
              <th>{t('الزبون والقطع', 'Customer & items')}</th>
              <th>{t('المتجر / الدفع', 'Store / Payment')}</th>
              <th>{t('الحالة', 'Status')}</th>
              <th>
                <button
                  type="button"
                  className="vf-th-sort"
                  aria-pressed={sort.key === 'date'}
                  onClick={() => sortBy('date')}
                >
                  {t('التاريخ', 'Date')}
                  {sortIcon('date')}
                </button>
              </th>
              <th className="vf-col-end">
                <button
                  type="button"
                  className="vf-th-sort"
                  aria-pressed={sort.key === 'amount'}
                  onClick={() => sortBy('amount')}
                >
                  {t('المبلغ', 'Amount')}
                  {sortIcon('amount')}
                </button>
              </th>
              <th className="vf-col-end">
                <span className="vf-sr-only">{t('إجراء', 'Action')}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const firstItem = row.items?.[0];
              const storeNames = row.stores?.map((s) => locationLabel(t, s.name)).join(t('، ', ', '));
              return (
                <tr key={row.id} data-selected={selected?.id === row.id}>
                  <td>
                    <button type="button" className="vf-row-link" onClick={() => select(row)}>
                      <bdi dir="ltr">{row.order_number}</bdi>
                    </button>
                  </td>
                  <td>
                    <div className="vf-cell-customer">
                      {firstItem ? <ProductPhoto item={firstItem} /> : null}
                      <div>
                        <strong>
                          <bdi>{contact(row).name}</bdi>
                        </strong>
                        <small>
                          <bdi>
                            {(row.items ?? [])
                              .map((i) => i.product_name)
                              .filter(Boolean)
                              .join(t('، ', ', ')) || '—'}
                          </bdi>
                        </small>
                      </div>
                    </div>
                  </td>
                  <td>
                    <div className="vf-cell-stack">
                      <span>
                        <bdi>{storeNames || '—'}</bdi>
                      </span>
                      <small>{label(t, row.payment_method)}</small>
                    </div>
                  </td>
                  <td>
                    <StatusChip row={row} />
                  </td>
                  <td>
                    <bdi dir="ltr">{date(row.date ?? row.placed_at)}</bdi>
                  </td>
                  <td className="vf-col-end">
                    <strong>
                      <bdi dir="ltr">{money(row.amount ?? row.total)}</bdi>
                    </strong>
                  </td>
                  <td className="vf-col-end">
                    <button
                      type="button"
                      className="od-control vf-view-btn"
                      aria-label={t('فتح تفاصيل ', 'Open details for ') + row.order_number}
                      onClick={() => select(row)}
                    >
                      <Eye size={14} aria-hidden="true" />
                      <span>{t('عرض', 'View')}</span>
                    </button>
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

export default function VariantF({
  rows,
  allRows,
  role,
  selected,
  select,
  close,
  details,
  sort,
  sortBy,
  statusQuery,
  onStatusFilter,
}) {
  const { t } = useDesk();
  const [focusedStage, setFocusedStage] = useState('');
  const task = role === 'task';
  const admin = role === 'admin';

  if (admin) {
    return (
      <AdminPipelineLedger
        rows={rows}
        allRows={allRows}
        selected={selected}
        select={select}
        sort={sort}
        sortBy={sortBy}
        statusQuery={statusQuery}
        onStatusFilter={onStatusFilter}
      />
    );
  }

  const defs = stageDefs(t, task);
  const grouped = new Map(defs.map((d) => [d.id, []]));
  for (const row of rows) {
    const key = stageForRow(row, task);
    if (!grouped.has(key)) grouped.set(key, []);
    grouped.get(key).push(row);
  }

  const visibleDefs = defs.filter((d) => {
    const list = grouped.get(d.id) ?? [];
    if (d.id === 'other' && list.length === 0) return false;
    if (d.id === 'shortage' && list.length === 0) return false;
    return true;
  });

  const activeLanes = focusedStage ? visibleDefs.filter((d) => d.id === focusedStage) : visibleDefs;

  return (
    <div className="vf-workspace">
      <nav className="vf-stage-rail" aria-label={t('مراحل العمل', 'Workflow stages')}>
        <button
          type="button"
          className="vf-stage-pill"
          aria-pressed={!focusedStage}
          onClick={() => setFocusedStage('')}
        >
          <span>{t('كل المراحل', 'All stages')}</span>
          <strong>{rows.length}</strong>
        </button>
        {visibleDefs.map((stage) => {
          const count = grouped.get(stage.id)?.length ?? 0;
          return (
            <button
              key={stage.id}
              type="button"
              className="vf-stage-pill"
              data-tone={stage.tone}
              aria-pressed={focusedStage === stage.id}
              onClick={() => setFocusedStage(focusedStage === stage.id ? '' : stage.id)}
            >
              <span>{stage.title}</span>
              <strong>{count}</strong>
            </button>
          );
        })}
      </nav>

      <div className="vf-board" data-single={activeLanes.length === 1}>
        {activeLanes.map((stage) => {
          const items = grouped.get(stage.id) ?? [];
          return (
            <section key={stage.id} className="vf-lane" aria-label={stage.title}>
              <header className="vf-lane-head" data-tone={stage.tone}>
                <h2>{stage.title}</h2>
                <span className="vf-lane-count">{items.length}</span>
              </header>
              <div className="vf-lane-cards">
                {items.length > 0 ? (
                  items.map((row) => (
                    <TicketCard
                      key={row.id}
                      row={row}
                      task={task}
                      active={selected?.id === row.id}
                      onSelect={select}
                    />
                  ))
                ) : (
                  <p className="vf-lane-empty">{t('لا طلبات في هذه المرحلة', 'No items in this stage')}</p>
                )}
              </div>
            </section>
          );
        })}
      </div>

      {selected ? (
        <Drawer
          title={task ? t('تفاصيل المهمة', 'Task details') : t('تفاصيل الطلب', 'Order details')}
          subtitle={
            task ? (
              <bdi>{selected.product_name}</bdi>
            ) : (
              <span className="vf-drawer-sub">
                <UserRound size={12} aria-hidden="true" />
                <bdi>{contact(selected).name}</bdi>
              </span>
            )
          }
          close={close}
        >
          {details(selected)}
        </Drawer>
      ) : null}
    </div>
  );
}

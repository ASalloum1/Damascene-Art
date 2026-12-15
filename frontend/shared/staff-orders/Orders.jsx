import { useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Eye,
  Mail,
  Phone,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { useDesk } from './deskContext.js';
import { Dialog, State } from './Desk.jsx';
import { contact, label, locationLabel, matchesDateFilter, merchandiseOrder } from './labels.js';
import OrderDetails from './OrderDetails.jsx';
import { RefusalCount } from './Refusals.jsx';
import { refusedOrder, useRefusals } from './prototypeOnlyRefusals.js';
import './orders.css';
import './variants.css';

import DateFilter from './DateFilter.jsx';
import { Queue } from './Dispatch.jsx';
import VariantG from './VariantG.jsx';

function RecordButton({ row, select, task, expanded }) {
  const { t, money, date } = useDesk();
  return (
    <button className="od-record" aria-expanded={expanded} onClick={() => select(row)}>
      <span>
        <strong>
          <bdi dir="ltr">{row.order_number}</bdi>
        </strong>
        <small>
          {task ? (
            <bdi>{locationLabel(t, row.source_name)}</bdi>
          ) : (
            <bdi dir="ltr">{date(row.date ?? row.placed_at)}</bdi>
          )}
        </small>
      </span>
      <span>
        <strong>
          <bdi>{task ? row.product_name : contact(row).name}</bdi>
        </strong>
        <small>
          {task ? (
            <bdi>{locationLabel(t, row.destination.name)}</bdi>
          ) : (
            <bdi>
              {row.items
                .map((i) => i.product_name)
                .filter(Boolean)
                .join(t('، ', ', '))}
            </bdi>
          )}
        </small>
      </span>
      <span className="od-status" data-status={row.status}>
        {row.can_ship && row.can_cancel ? t('جاهز للشحن', 'Ready to ship') : label(t, row.status)}
      </span>
      <strong>
        {task ? (
          <>
            {row.quantity} {t('قطعة', 'pcs')}
          </>
        ) : (
          <bdi dir="ltr">{money(row.total ?? row.amount)}</bdi>
        )}
      </strong>
      <ChevronDown size={18} aria-hidden="true" />
    </button>
  );
}

function CurrentTasks({ rows, details, selected, select }) {
  const { currentList: styles, t } = useDesk();
  return (
    <section className={styles.taskList}>
      {rows.map((row) => (
        <article key={row.id} className={styles.task + ' od-current-task'}>
          <div className={styles.taskHeader || styles.taskHeading}>
            <div>
              <p className={styles.orderNumber}>
                {t('الطلب', 'Order')} <bdi dir="ltr">{row.order_number}</bdi>
              </p>
              <h2>
                <bdi>{row.product_name}</bdi>
              </h2>
            </div>
            <span className={styles.status} data-status={row.status}>
              {label(t, row.status)}
            </span>
          </div>
          <dl className={styles.facts}>
            <div>
              <dt>{t('الكمية المطلوبة', 'Quantity')}</dt>
              <dd>{row.quantity}</dd>
            </div>
            <div>
              <dt>{t('المصدر', 'Source')}</dt>
              <dd>
                <bdi>{locationLabel(t, row.source_name)}</bdi>
              </dd>
            </div>
            <div>
              <dt>{t('وجهة التسليم', 'Destination')}</dt>
              <dd>
                <bdi>{locationLabel(t, row.destination.name)}</bdi>
              </dd>
            </div>
          </dl>
          <button className="od-control" onClick={() => select(row)} aria-expanded={selected === row}>
            {t('مهمة التجهيز', 'Fulfilment task')}
            <ChevronDown size={16} aria-hidden="true" />
          </button>
          {selected === row && details(row)}
        </article>
      ))}
    </section>
  );
}

function CurrentTable({ rows, select, sort, onSort }) {
  const { t, english, DataTable, date, money } = useDesk();
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const current = Math.min(page, Math.ceil(rows.length / pageSize));
  return (
    <DataTable
      lang={english ? 'en' : 'ar'}
      headers={[
        { key: 'order_number', label: t('رقم الطلب', 'Order'), render: (value) => <bdi dir="ltr">{value}</bdi> },
        { key: 'store', label: t('المتجر', 'Store'), render: (value) => <bdi>{value || '—'}</bdi> },
        {
          key: 'customer',
          label: t('الزبون', 'Customer'),
          render: (value, row) => (
            <>
              <bdi>{value}</bdi>
              <br />
              <small>
                <bdi dir="ltr">{row.email}</bdi>
              </small>
            </>
          ),
        },
        { key: 'products_count', label: t('المنتجات', 'Products') },
        { key: 'amount', label: t('المبلغ', 'Amount'), sortable: true, render: money },
        { key: 'payment_method', label: t('طريقة الدفع', 'Payment'), render: (value) => label(t, value) },
        {
          key: 'status',
          label: t('الحالة', 'Status'),
          render: (value) => (
            <span className="od-status" data-status={value}>
              {label(t, value)}
            </span>
          ),
        },
        { key: 'date', label: t('تاريخ الطلب', 'Date'), sortable: true, render: date },
        {
          key: 'actions',
          label: t('إجراءات', 'Actions'),
          render: (_, row) => (
            <button
              className="od-control"
              aria-label={t('عرض التفاصيل', 'View details')}
              onClick={() => select(row)}
            >
              <Eye size={16} />
            </button>
          ),
        },
      ]}
      rows={rows.slice((current - 1) * pageSize, current * pageSize)}
      onSort={onSort}
      sortKey={sort.key}
      sortDirection={sort.direction}
      pagination={{
        page: current,
        pageSize,
        total: rows.length,
        onPageChange: setPage,
        onPageSizeChange: (size) => {
          setPage(1);
          setPageSize(size);
        },
      }}
    />
  );
}

function AdminDetails({ row, children }) {
  const { getOrder, t } = useDesk();
  const [record, setRecord] = useState(null);
  const [error, setError] = useState(false);
  const [version, setVersion] = useState(0);
  useEffect(() => {
    if (row.id === refusedOrder.id) return;
    const controller = new AbortController();
    getOrder(row.id, { signal: controller.signal })
      .then((data) => {
        if (!controller.signal.aborted) setRecord(data.order);
      })
      .catch((err) => {
        if (!controller.signal.aborted) {
          console.error('AdminDetails.getOrder', { orderId: row.id, status: err.status });
          setError(true);
        }
      });
    return () => controller.abort();
  }, [getOrder, row.id, version]);
  if (row.id === refusedOrder.id) return children(row);
  if (!record)
    return (
      <State
        loading={!error}
        error={error}
        empty={t('لا يوجد طلب', 'Order unavailable')}
        retry={() => {
          setError(false);
          setVersion(version + 1);
        }}
      />
    );
  return children(merchandiseOrder(record));
}

function CustomerRecord({ row, rows, close, backToOrder = false }) {
  const { t, money, date } = useDesk();
  const customer = contact(row);
  const phoneValue = customer.phone ?? row.shipping?.recipient_phone;
  const history = rows.filter((item) =>
    customer.email ? contact(item).email === customer.email : item.id === row.id,
  );
  return (
    <Dialog
      title={t('بيانات الزبون', 'Customer profile')}
      backLabel={backToOrder ? t('رجوع للطلب', 'Back to order') : null}
      close={close}
    >
      <div className="od-surface od-stack od-customer-profile">
        <div className="od-line">
          <h2>
            <bdi>{customer.name}</bdi>
          </h2>
          <RefusalCount email={customer.email} />
        </div>
        <ul className="slip-contact-meta">
          {customer.email ? (
            <li>
              <Mail size={13} aria-hidden="true" />
              <bdi dir="ltr">{customer.email}</bdi>
            </li>
          ) : null}
          {phoneValue ? (
            <li>
              <Phone size={13} aria-hidden="true" />
              <bdi dir="ltr">{phoneValue}</bdi>
            </li>
          ) : null}
        </ul>
        <div className="od-profile-orders">
          <h3>
            {t('طلبات الزبون', 'Customer orders')} <small>({history.length})</small>
          </h3>
          <div className="od-profile-table-wrap">
            <table className="od-profile-table">
              <thead>
                <tr>
                  <th>{t('رقم الطلب', 'Order')}</th>
                  <th>{t('التاريخ', 'Date')}</th>
                  <th>{t('الحالة', 'Status')}</th>
                  <th className="od-col-end">{t('المبلغ', 'Amount')}</th>
                </tr>
              </thead>
              <tbody>
                {history.map((item) => (
                  <tr key={item.id}>
                    <td>
                      <strong>
                        <bdi dir="ltr">{item.order_number}</bdi>
                      </strong>
                    </td>
                    <td>
                      <bdi dir="ltr">{date(item.date ?? item.placed_at)}</bdi>
                    </td>
                    <td>
                      <span className="od-status" data-status={item.status}>
                        {label(t, item.status)}
                      </span>
                    </td>
                    <td className="od-col-end">
                      <strong>
                        <bdi dir="ltr">{money(item.amount ?? item.total)}</bdi>
                      </strong>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </Dialog>
  );
}

function AdminFilterBar({ query, filter, statuses, stores, methods, children }) {
  const { t } = useDesk();
  const [open, setOpen] = useState(false);
  const anchorRef = useRef(null);
  const activeCount = [query.status, query.store, query.payment].filter(Boolean).length;

  useEffect(() => {
    if (!open) return undefined;
    function onDocClick(event) {
      if (anchorRef.current && !anchorRef.current.contains(event.target)) {
        setOpen(false);
      }
    }
    function onKey(event) {
      if (event.key === 'Escape') setOpen(false);
    }
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const clearSecondary = () => filter({ status: null, store: null, payment: null });

  const secondarySelects = (
    <>
      <label className="od-field">
        <span>{t('الحالة', 'Status')}</span>
        <select
          autoComplete="off"
          name="status"
          aria-label={t('الحالة', 'Status')}
          value={query.status || ''}
          onChange={(event) => filter({ status: event.target.value || null })}
        >
          <option value="">{t('كل الحالات', 'All statuses')}</option>
          {statuses.map((key) => (
            <option key={key} value={key}>
              {label(t, key)}
            </option>
          ))}
        </select>
      </label>
      <label className="od-field">
        <span>{t('المتجر', 'Store')}</span>
        <select
          autoComplete="off"
          name="store"
          aria-label={t('المتجر', 'Store')}
          value={query.store || ''}
          onChange={(event) => filter({ store: event.target.value || null })}
        >
          <option value="">{t('كل المتاجر', 'All stores')}</option>
          {stores.map((name) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
        </select>
      </label>
      <label className="od-field">
        <span>{t('طريقة الدفع', 'Payment method')}</span>
        <select
          autoComplete="off"
          name="payment"
          aria-label={t('طريقة الدفع', 'Payment method')}
          value={query.payment || ''}
          onChange={(event) => filter({ payment: event.target.value || null })}
        >
          <option value="">{t('كل طرق الدفع', 'All payment methods')}</option>
          {methods.map((key) => (
            <option value={key} key={key}>
              {label(t, key)}
            </option>
          ))}
        </select>
      </label>
    </>
  );

  const activeChips =
    activeCount > 0 ? (
      <div className="od-active-chips">
        {query.status ? (
          <button type="button" className="od-active-chip" onClick={() => filter({ status: null })}>
            <span>
              {t('الحالة:', 'Status:')} {label(t, query.status)}
            </span>
            <X size={13} aria-hidden="true" />
          </button>
        ) : null}
        {query.store ? (
          <button type="button" className="od-active-chip" onClick={() => filter({ store: null })}>
            <span>
              {t('المتجر:', 'Store:')} <bdi>{query.store}</bdi>
            </span>
            <X size={13} aria-hidden="true" />
          </button>
        ) : null}
        {query.payment ? (
          <button type="button" className="od-active-chip" onClick={() => filter({ payment: null })}>
            <span>
              {t('الدفع:', 'Payment:')} {label(t, query.payment)}
            </span>
            <X size={13} aria-hidden="true" />
          </button>
        ) : null}
      </div>
    ) : null;

  return (
    <div className="od-filters-stack">
      <div className="od-actions od-filters">
        <label>
          <Search size={18} aria-hidden="true" />
          <input
            type="search"
            autoComplete="off"
            dir="auto"
            name="q"
            value={query.q || ''}
            onChange={(event) => filter({ q: event.target.value || null })}
            aria-label={t('بحث', 'Search')}
            placeholder={t('رقم الطلب، الزبون أو المنتج…', 'Order, customer or product…')}
          />
        </label>
        <DateFilter query={query} onFilter={filter} defaultMode="today" />
        <div className="od-popover-anchor" ref={anchorRef}>
          <button
            type="button"
            className="od-control od-filter-btn"
            aria-expanded={open}
            aria-haspopup="dialog"
            aria-label={t('فلاتر', 'Filters')}
            title={t('فلاتر', 'Filters')}
            data-has-active={activeCount > 0}
            onClick={() => setOpen((current) => !current)}
          >
            <SlidersHorizontal size={18} aria-hidden="true" />
            {activeCount > 0 ? (
              <span className="od-filter-badge" aria-hidden="true">
                {activeCount}
              </span>
            ) : null}
          </button>
          {open ? (
            <div className="od-filter-popover" role="dialog" aria-label={t('فلاتر الطلبات', 'Order filters')}>
              <div className="od-filter-popover-head">
                <strong>{t('تصفية النتائج', 'Refine orders')}</strong>
                {activeCount > 0 ? (
                  <button type="button" className="od-filter-reset" onClick={clearSecondary}>
                    {t('مسح الكل', 'Clear all')}
                  </button>
                ) : null}
              </div>
              <div className="od-filter-popover-fields">{secondarySelects}</div>
            </div>
          ) : null}
        </div>
        {children ? <div className="od-actions od-filters-end">{children}</div> : null}
      </div>
      {!open ? activeChips : null}
    </div>
  );
}

// titleInHeader: the app header already names this list (store app), so the list drops its h1.
export default function Orders({ records, role, request, refresh, titleInHeader = false }) {
  const { query, change, t, variant, date, showToast, currentList, lightbox, activeTab, setTabCount } = useDesk();
  const { outcomes } = useRefusals();
  const [pending, setPending] = useState(false);
  const task = role === 'task';
  const admin = role === 'admin';
  const online = role === 'online';
  const rows = admin
    ? [refusedOrder, ...records].map(merchandiseOrder)
    : online
      ? records
          .map(merchandiseOrder)
          .map((row) => (outcomes[row.id] ? { ...row, status: outcomes[row.id].status } : row))
      : records;
  const sort = { key: query.sort, direction: query.direction || 'desc' };
  const filter = (values) =>
    change({
      open: null,
      allocation: null,
      allocationId: null,
      order: null,
      orderId: null,
      customer: null,
      ...values,
    });
  const sortBy = (key, direction) =>
    change({ sort: key, direction: direction || (sort.key === key && sort.direction === 'asc' ? 'desc' : 'asc') });
  const statuses = [...new Set(rows.map((row) => row.status))];
  const stores = [...new Set(rows.flatMap((row) => row.stores?.map((store) => store.name) ?? []))];
  const methods = [...new Set(rows.map((row) => row.payment_method).filter(Boolean))];
  const results = rows.filter(
    (row) =>
      (!query.status || row.status === query.status) &&
      (!query.store || row.stores?.some((store) => store.name === query.store)) &&
      (!query.payment || row.payment_method === query.payment) &&
      (!admin || matchesDateFilter(row.date ?? row.placed_at, query, 'today')) &&
      [
        row.order_number,
        row.product_name,
        row.source_name,
        contact(row).name,
        contact(row).email,
        ...(row.items?.map((i) => i.product_name) ?? []),
      ]
        .join(' ')
        .toLowerCase()
        .includes(query.q?.trim().toLowerCase() || ''),
  );
  const value = (row) =>
    sort.key === 'date' ? Date.parse(row.date ?? row.placed_at) : Number(row.amount ?? row.total);
  if (sort.key) results.sort((a, b) => (value(a) - value(b)) * (sort.direction === 'asc' ? 1 : -1));
  const requested = query.open || (task ? query.allocationId : query.orderId);
  const selected =
    results.find(
      (row) =>
        String(row.id) === String(requested) ||
        (['refuse', 'delivery'].includes(requested) && (row.status === 'shipped' || outcomes[row.id])) ||
        (query.allocationId &&
          row.items?.some((item) => item.allocations?.some((a) => a.id === query.allocationId))),
    ) ??
    (requested && requested !== 'first'
      ? rows.find((row) => String(row.id) === String(requested))
      : null) ??
    (requested === 'first' || (variant === 'A' && online) ? results[0] : null);
  const selectedId = selected?.id;
  useEffect(() => {
    if (!selectedId || admin || variant === 'A') return;
    const target = document.querySelector(
      '.od-expanded, .dispatch-single, .dispatch-desk[data-open=true] .dispatch-sheet',
    );
    if (variant === 'D' && document.querySelector('.dispatch-queue')?.getClientRects().length) return;
    target?.scrollIntoView({ block: 'start' });
  }, [selectedId, admin, variant]);
  const close = () =>
    change({ open: null, order: null, orderId: null, allocation: null, allocationId: null, customer: null });
  const select = (row) =>
    row === selected && !(online && variant === 'A')
      ? close()
      : change({ open: String(row.id), order: null, allocation: null });
  const title = task
    ? t('طلبات التجهيز', 'Fulfilment tasks')
    : admin
      ? t('كل الطلبات', 'All orders')
      : t('طلبات الزبائن', 'Customer orders');
  const repeatsHeader = titleInHeader;
  const countTab = online && repeatsHeader ? activeTab : null;
  const resultCount = results.length;
  useEffect(() => {
    if (!countTab || !setTabCount) return undefined;
    setTabCount(countTab, resultCount);
    return () => setTabCount(countTab, undefined);
  }, [countTab, resultCount, setTabCount]);
  async function run(endpoint, ...args) {
    if (pending) return false;
    setPending(true);
    try {
      await request(endpoint, ...args);
      refresh();
      return true;
    } catch (error) {
      console.error('Orders.run', { endpoint, status: error.status });
      showToast({
        type: 'error',
        message:
          error.status === 409
            ? t('تغيّرت الحالة. راجع السجل قبل المتابعة.', 'The record changed. Review it before continuing.')
            : t('تعذّر حفظ التغيير. حاول مرة أخرى.', 'Could not save changes. Try again.'),
      });
      if (error.status === 409) refresh();
      return false;
    } finally {
      setPending(false);
    }
  }

  const details = (row) => (
    <OrderDetails
      key={row.id}
      row={row}
      role={role}
      pending={pending}
      run={run}
      openCustomer={() => change({ customer: 'profile', open: String(row.id) })}
    />
  );
  const record = (row) => (
    <RecordButton key={row.id} task={task} row={row} select={select} expanded={selected === row} />
  );
  const sortControl = (key, text) => {
    const Icon = sort.key !== key ? ArrowUpDown : sort.direction === 'asc' ? ArrowUp : ArrowDown;
    return (
      <button className="od-control" aria-pressed={sort.key === key} onClick={() => sortBy(key)}>
        {text}
        <Icon size={16} aria-hidden="true" />
      </button>
    );
  };
  const hideHeaderSort = variant === 'G';
  const showSort = !task && !(admin && variant === 'A') && !hideHeaderSort;
  // Owner, round 9: the branch tasks and online orders lists drop the h1 that repeated the header
  // title; the count moves to the online tab, or to the branch filter row (it has no tabs).
  const sortControls = (
    <>
      {sortControl('amount', t('المبلغ', 'Amount'))}
      {sortControl('date', t('التاريخ', 'Date'))}
    </>
  );
  const selectedIndex = selected ? results.findIndex((r) => r.id === selected.id) : -1;
  const prevRow = selectedIndex > 0 ? results[selectedIndex - 1] : null;
  const nextRow = selectedIndex >= 0 && selectedIndex < results.length - 1 ? results[selectedIndex + 1] : null;
  const adminStepper =
    admin && variant === 'G' && selected ? (
      <div className="vg-dialog-stepper">
        <span className="vg-stepper-pos">
          <bdi dir="ltr">
            {selectedIndex + 1} / {results.length}
          </bdi>
        </span>
        <button
          type="button"
          className="od-control od-dialog-close"
          disabled={!prevRow}
          aria-label={t('الطلب السابق', 'Previous order')}
          onClick={() => prevRow && select(prevRow)}
        >
          <ChevronRight size={15} aria-hidden="true" />
        </button>
        <button
          type="button"
          className="od-control od-dialog-close"
          disabled={!nextRow}
          aria-label={t('الطلب التالي', 'Next order')}
          onClick={() => nextRow && select(nextRow)}
        >
          <ChevronLeft size={15} aria-hidden="true" />
        </button>
      </div>
    ) : null;

  return (
    <div className="od-stack od-orders">
      {!repeatsHeader || (showSort && !admin) ? (
        <header className="od-line">
          {repeatsHeader ? null : (
            <h1>
              {title} <small>({results.length})</small>
            </h1>
          )}
          {showSort && !admin && (
            <div className={repeatsHeader ? 'od-actions od-line-end' : 'od-actions'}>{sortControls}</div>
          )}
        </header>
      ) : null}
      {variant === 'A' && admin && (
        <nav className="od-actions" aria-label={t('حالات الطلبات', 'Order statuses')}>
          {['', ...statuses].map((status) => (
            <button
              key={status}
              className="od-control"
              aria-pressed={(query.status || '') === status}
              onClick={() => filter({ status })}
            >
              {status ? label(t, status) : t('الكل', 'All')} (
              {status ? rows.filter((row) => row.status === status).length : rows.length})
            </button>
          ))}
        </nav>
      )}
      {(variant !== 'A' || admin) &&
        (admin ? (
          <AdminFilterBar
            query={query}
            filter={filter}
            statuses={statuses}
            stores={stores}
            methods={methods}
          >
            {showSort ? sortControls : null}
          </AdminFilterBar>
        ) : (
          <div className="od-actions od-filters">
            <label>
              <Search size={18} aria-hidden="true" />
              <input
                type="search"
                autoComplete="off"
                dir="auto"
                name="q"
                value={query.q || ''}
                onChange={(event) => filter({ q: event.target.value })}
                aria-label={t('بحث', 'Search')}
                placeholder={
                  task
                    ? t('رقم الطلب أو المنتج…', 'Order or product…')
                    : t('رقم الطلب، الزبون أو المنتج…', 'Order, customer or product…')
                }
              />
            </label>
            {variant !== 'A' && (
              <select
                autoComplete="off"
                name="status"
                aria-label={t('الحالة', 'Status')}
                value={query.status || ''}
                onChange={(event) => filter({ status: event.target.value })}
              >
                <option value="">{t('كل الحالات', 'All statuses')}</option>
                {statuses.map((key) => (
                  <option key={key} value={key}>
                    {label(t, key)}
                  </option>
                ))}
              </select>
            )}
            {task && repeatsHeader ? (
              <span className="od-list-count">
                {title}
                <span className="od-tab-count">{results.length}</span>
              </span>
            ) : null}
          </div>
        ))}
      {!results.length && !(variant === 'G' && online && selected) ? (
        <State
          empty={t(
            'لا توجد طلبات مطابقة. جرّب رقماً آخر أو غيّر الفلاتر.',
            'No matches. Try another number or change your filters.',
          )}
        />
      ) : variant === 'A' && online ? (
        <div className={currentList.workspace}>
          <aside className={'od-legacy ' + currentList.orderList}>
            <div className={currentList.listHeading}>
              <h2>{t('الطلبات', 'Orders')}</h2>
              <span>{results.length}</span>
            </div>
            {results.map((row) => (
              <button
                key={row.id}
                className={[currentList.orderOption, selected === row ? currentList.selected : ''].join(' ')}
                aria-current={selected === row}
                onClick={() => select(row)}
              >
                <strong>
                  <bdi dir="ltr">{row.order_number}</bdi>
                </strong>
                <span>
                  <bdi>{row.customer.name}</bdi>
                </span>
                <small>
                  {label(t, row.status)} · <bdi dir="ltr">{date(row.placed_at)}</bdi>
                </small>
              </button>
            ))}
          </aside>
          {details(selected)}
        </div>
      ) : variant === 'A' && admin ? (
        <CurrentTable rows={results} select={select} sort={sort} onSort={sortBy} />
      ) : variant === 'A' ? (
        <CurrentTasks rows={results} details={details} selected={selected} select={select} />
      ) : variant === 'B' ? (
        <section className="od-register">
          {results.map((row) => (
            <div key={row.id}>
              {record(row)}
              {!admin && row === selected && <div className="od-expanded">{details(row)}</div>}
            </div>
          ))}
        </section>
      ) : variant === 'G' && online ? (
        <VariantG
          rows={results}
          role={role}
          selected={selected}
          select={select}
          close={close}
          details={details}
          sort={sort}
          sortBy={sortBy}
        />
      ) : (
        <Queue rows={results} role={role} selected={selected} select={select} close={close} details={details} />
      )}
      {admin && selected && !query.customer && !lightbox && (
        <Dialog
          title={title}
          label={`${t('الطلب', 'Order')} ${selected.order_number}`}
          headerEnd={adminStepper}
          close={close}
        >
          <AdminDetails key={selected.id} row={selected}>
            {details}
          </AdminDetails>
        </Dialog>
      )}
      {!task && selected && query.customer && !lightbox && (
        <CustomerRecord
          row={selected}
          rows={rows}
          backToOrder={admin}
          close={() => change({ customer: null })}
        />
      )}
    </div>
  );
}

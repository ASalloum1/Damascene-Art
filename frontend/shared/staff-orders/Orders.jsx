import { useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Mail,
  Phone,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { turnOf } from './turn.js';
import { useDesk } from './deskContext.js';
import { Dialog, State } from './Desk.jsx';
import { contact, isInState, label, locationLabel, matchesDateFilter, matchesSearch, merchandiseOrder, selectedRecord, waits, WAITS } from './labels.js';
import OrderDetails, { TaskOrder } from './OrderDetails.jsx';
import { RefusalCount } from './Refusals.jsx';
import { apiErrorMessage } from '../apiErrorMessages.mjs';
import look from '../tabLook.module.css';
import './orders.css';
import './variants.css';

import DateFilter from './DateFilter.jsx';
import { byOrder, Queue } from './Dispatch.jsx';
import OrderSheet from './OrderSheet.jsx';
import { FirstPhoto, OrderState, OrderWhen, productNames } from './OrderCells.jsx';
import VariantG, { FocusedWorkbench } from './VariantG.jsx';
import table from '../ui/table.module.css';

function RecordButton({ row, select, expanded }) {
  const { t, money, query } = useDesk();
  return (
    <button className="od-record" data-order={row.order_number} aria-expanded={expanded} onClick={() => select(row)}>
      <span>
        <strong>
          <bdi dir="ltr">{row.order_number}</bdi>
        </strong>
        <small>
          <OrderWhen row={row} />
        </small>
      </span>
      <span>
        <strong>
          <bdi>{contact(row).name}</bdi>
        </strong>
        <span className="od-goods">
          <FirstPhoto row={row} />
          <small>
            <bdi>{productNames(t, row)}</bdi>
          </small>
        </span>
      </span>
      <OrderState row={row} wanted={query.status} />
      <strong>
        <bdi dir="ltr">{money(row.total ?? row.amount)}</bdi>
      </strong>
    </button>
  );
}

/**
 * The admin's opened order as it is now, with its journey: the list can be older than the order. A partial return changes
 * only the accepted units, leaving the delivery status and timestamp intact, so it asks again when the list picks up any
 * of these changes (ADR 0034).
 */
function useFreshOrder(row) {
  const { getOrder } = useDesk();
  const [answer, setAnswer] = useState(null);
  const [version, setVersion] = useState(0);
  const receivedAt = row.refusal?.received_at ?? null;
  const returnedOrdinals = JSON.stringify(row.items.map(item => item.returned_ordinals));
  useEffect(() => {
    const controller = new AbortController();
    getOrder(row.id, { signal: controller.signal })
      .then((data) => {
        if (!controller.signal.aborted) setAnswer({ id: row.id, order: data.order });
      })
      .catch((error) => {
        if (!controller.signal.aborted) {
          console.error('useFreshOrder.getOrder', { orderId: row.id, status: error.status });
          setAnswer({ id: row.id, error });
        }
      });
    return () => controller.abort();
  }, [getOrder, row.id, row.status, row.updated_at, receivedAt, returnedOrdinals, version]);
  const { order, error } = answer?.id === row.id ? answer : {};
  return {
    error,
    retry: () => {
      setAnswer(null);
      setVersion(version + 1);
    },
    // Another order can change this customer's count without changing this order's snapshot.
    order: order && {
      ...merchandiseOrder(order),
      customer_no_defect_refusals: row.customer_no_defect_refusals ?? order.customer_no_defect_refusals,
    },
  };
}

/** The opened order of the admin's list. Until the fresh order is here, the list's own row stands for it. */
function AdminSheet({ row, details, ...sheet }) {
  const { order, error, retry } = useFreshOrder(row);
  const { t } = useDesk();
  return (
    <OrderSheet row={order ?? row} {...sheet}>
      {error ? <State error={error} empty={t('لا يوجد طلب', 'Order unavailable')} retry={retry} /> : details(order ?? row)}
    </OrderSheet>
  );
}

function AdminDetails({ row, children }) {
  const { order, error, retry } = useFreshOrder(row);
  const { t } = useDesk();
  return order ? children(order) : <State loading={!error} error={error} empty={t('لا يوجد طلب', 'Order unavailable')} retry={retry} />;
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
      title={t('بيانات العميل', 'Customer profile')}
      backLabel={backToOrder ? t('رجوع للطلب', 'Back to order') : null}
      close={close}
    >
      <div className="od-surface od-stack od-customer-profile">
        <div className="od-line">
          <h2>
            <bdi>{customer.name}</bdi>
          </h2>
          <RefusalCount count={row.customer_no_defect_refusals} />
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
            {t('طلبات العميل', 'Customer orders')} <small>({history.length})</small>
          </h3>
          <div className="od-profile-table-wrap">
            <table className={`${table.table} od-profile-table`}>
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

function AdminFilterBar({ query, filter, statuses, stores, methods, defaultMode, children }) {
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
              {locationLabel(t, name)}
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
          {Array.from(methods, ([key, name]) => (
            <option value={key} key={key}>
              {name}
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
              {t('المتجر:', 'Store:')} <bdi>{locationLabel(t, query.store)}</bdi>
            </span>
            <X size={13} aria-hidden="true" />
          </button>
        ) : null}
        {query.payment ? (
          <button type="button" className="od-active-chip" onClick={() => filter({ payment: null })}>
            <span>
              {t('الدفع:', 'Payment:')} <bdi>{methods.get(query.payment) ?? '—'}</bdi>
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
            placeholder={t('رقم الطلب، العميل، الهاتف أو المنتج…', 'Order, customer, phone or product…')}
          />
        </label>
        <DateFilter query={query} onFilter={filter} defaultMode={defaultMode} />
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
              <span className="od-filter-badge centred-digits" aria-hidden="true">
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
                    {t('مسح الفلاتر', 'Clear filters')}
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

// The order of the states in the filter: the way of a task, then of an order.
const STATES = ['reserved', 'new', 'processing', 'shortage', 'in_transit', 'received', 'ready', 'shipped', 'completed', 'refused', 'returned',
  'cancelled', 'replaced', 'cancelled_shortage', 'cancelled_at_source', 'cancelled_received'];

const MINE = 'mine';

// titleInHeader: the app header already names this list (store app), so the list drops its h1.
export default function Orders({ records, role, request, refresh, notify, listError, orderError, titleInHeader = false }) {
  const { Button, query, change, t, variant, windowed, english, lightbox, activeTab, setTabCount } = useDesk();
  const [pending, setPending] = useState(false);
  const task = role === 'task';
  const admin = role === 'admin';
  const online = role === 'online';
  const rows = task ? records : records.map(merchandiseOrder);
  // «دورك»: the orders whose next step is the online manager's own, whatever their state is.
  const onlyMine = online && query.status === MINE;
  const isMine = (row) => Boolean(turnOf(t, row, role)?.mine);
  const mineCount = online ? rows.filter(isMine).length : 0;
  // What waits is worked from its oldest, as on the home, until the reader sorts it another way.
  const oldestFirst = online && !query.sort && (onlyMine || WAITS.includes(query.status));
  const sort = oldestFirst ? { key: 'date', direction: 'asc' } : { key: query.sort, direction: query.direction || 'desc' };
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
  const statuses = [...new Set([...(task ? [] : WAITS), ...rows.map((row) => row.status)])]
    .sort((a, b) => STATES.indexOf(a) - STATES.indexOf(b));
  const stores = [...new Set(rows.flatMap((row) => row.stores?.map((store) => store.name) ?? []))];
  const methods = new Map(rows.filter((row) => row.payment_method).map((row) => [
    row.payment_method, t(row.payment_method_label, row.payment_method_label_en),
  ]));
  // The list opens on today's orders. Typed text looks in every day, unless a period was chosen.
  const everyDay = admin && !query.dateMode && Boolean(query.q?.trim());
  const defaultMode = everyDay ? 'all' : 'today';
  const onlyToday = admin && (query.dateMode || defaultMode) === 'today';
  const results = rows.filter(
    (row) =>
      (onlyMine ? isMine(row) : !query.status || isInState(row, query.status)) &&
      (!query.store || row.stores?.some((store) => store.name === query.store)) &&
      (!query.payment || row.payment_method === query.payment) &&
      (!admin || matchesDateFilter(row.date ?? row.placed_at, query, defaultMode)) &&
      matchesSearch(row, query.q),
  );
  // An empty list tells the truth: «no match» only for something that was asked, not for a quiet day.
  const asked = Boolean(query.q?.trim() || query.status || query.store || query.payment);
  const nothing = !rows.length
    ? task ? t('لا طلبات للتجهيز بعد.', 'No orders to prepare yet.') : t('لا توجد طلبات بعد.', 'No orders yet.')
    : asked ? t('لا توجد طلبات مطابقة.', 'No orders match.')
      : onlyToday ? t('لا توجد طلبات اليوم.', 'No orders today.') : t('لا توجد طلبات في هذه الفترة.', 'No orders in this period.');
  const value = (row) =>
    sort.key === 'date' ? Date.parse(row.date ?? row.placed_at) : Number(row.amount ?? row.total);
  if (sort.key) results.sort((a, b) => (value(a) - value(b)) * (sort.direction === 'asc' ? 1 : -1));
  const selected = selectedRecord(rows, query, role);
  const orderDialog = admin && windowed && selected && !query.customer && !lightbox;
  const sheet = !task && !windowed && selected;
  const selectedId = selected?.id;
  useEffect(() => {
    if (!selectedId || admin) return;
    const target = document.querySelector('.dispatch-desk[data-open=true] .dispatch-sheet');
    if (variant === 'D' && document.querySelector('.dispatch-queue')?.getClientRects().length) return;
    target?.scrollIntoView({ block: 'start' });
  }, [selectedId, admin, variant]);
  const close = () =>
    change({ open: null, order: null, orderId: null, allocation: null, allocationId: null, customer: null });
  const select = (row) =>
    row === selected
      ? close()
      : change({ open: String(row.id), order: null, orderId: null, allocation: null, allocationId: null });
  const title = task
    ? t('طلبات التجهيز', 'Fulfillment tasks')
    : admin
      ? t('كل الطلبات', 'All orders')
      : t('طلبات العملاء', 'Customer orders');
  const repeatsHeader = titleInHeader;
  const countTab = online && repeatsHeader ? activeTab : null;
  const ordersIn = (some) => (task ? byOrder(some) : some).length;
  const resultCount = ordersIn(results);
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
      if (endpoint === 'refuseOrder' && error.status === 422 && error.body?.errors?.destination_store_id) {
        // The form stays open while the orders endpoint refreshes its active destinations.
        refresh();
        return {
          destinationError: apiErrorMessage(error, {
            lang: english ? 'en' : 'ar',
            byField: {
              destination_store_id: t('اختر المتجر الإلكتروني أو فرعاً نشطاً.', 'Choose the online store or an active branch.'),
            },
          }),
        };
      }
      notify({
        type: 'error',
        message: apiErrorMessage(error, { lang: english ? 'en' : 'ar' }),
      });
      if (error.status === 409) refresh();
      return false;
    } finally {
      setPending(false);
    }
  }

  const taskDetails = (tasks, next) => (
    <TaskOrder key={tasks[0].order_number} tasks={tasks} next={next} pending={pending} run={run} />
  );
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
    <RecordButton key={row.id} row={row} select={select} expanded={selected === row} />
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
  const showSort = !task && !hideHeaderSort;
  // Owner, round 9: the branch tasks and online orders lists drop the h1 that repeated the header
  // title; the count moves to the online tab, or to the branch filter row (it has no tabs).
  const sortControls = (
    <>
      {sortControl('amount', t('المبلغ', 'Amount'))}
      {sortControl('date', t('التاريخ', 'Date'))}
    </>
  );
  return (
    <div className="od-stack od-orders">
      {repeatsHeader ? <h2 className="visually-hidden">{title}</h2> : null}
      {listError && !orderDialog && !(sheet && admin) && <State compact error={listError} retry={refresh} />}
      {!repeatsHeader || (showSort && !admin) ? (
        <header className="od-line">
          {repeatsHeader ? null : (
            <h2>
              {title}{' '}
              <small>
                {admin && resultCount < rows.length
                  ? t(`(${resultCount} من ${rows.length})`, `(${resultCount} of ${rows.length})`)
                  : `(${resultCount})`}
              </small>
            </h2>
          )}
          {showSort && !admin && (
            <div className={repeatsHeader ? 'od-actions od-line-end' : 'od-actions'}>{sortControls}</div>
          )}
        </header>
      ) : null}
      {admin ? (
          <AdminFilterBar
            query={query}
            filter={filter}
            statuses={statuses}
            stores={stores}
            methods={methods}
            defaultMode={defaultMode}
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
                    : t('رقم الطلب، العميل، الهاتف أو المنتج…', 'Order, customer, phone or product…')
                }
              />
            </label>
            <select
                autoComplete="off"
                name="status"
                aria-label={t('الحالة', 'Status')}
                value={onlyMine ? '' : query.status || ''}
                onChange={(event) => filter({ status: event.target.value })}
              >
                <option value="">{t('كل الحالات', 'All statuses')}</option>
                {statuses.map((key) => (
                  <option key={key} value={key}>
                    {label(t, key)}
                  </option>
                ))}
            </select>
            {online ? (
              <button type="button" className={look.chip} aria-pressed={onlyMine} onClick={() => filter({ status: onlyMine ? null : MINE })}>
                {t('دورك', 'Your turn')} <span className={look.chipCount}>{mineCount}</span>
              </button>
            ) : null}
            {task && repeatsHeader ? (
              <span className="od-list-count">
                {query.status || query.q ? title : (
                  <>
                    {label(t, 'reserved')}
                    <span className={look.count}>{ordersIn(rows.filter(waits))}</span>
                    {t('من', 'of')}
                  </>
                )}
                <span className={look.count}>{resultCount}</span>
              </span>
            ) : null}
          </div>
        )}
      {everyDay ? (
        <p className="od-every-day" role="status">
          {t('البحث يشمل كل الأيام. امسح الكلمة لتعود إلى طلبات اليوم.', "Searching every day. Clear the text to return to today's orders.")}
        </p>
      ) : null}
      {!results.length && !(variant === 'G' && windowed && selected) ? (
        <State empty={nothing}>
          {/* The admin's tasks are the warehouse's own; a customer's order is in the other tab. */}
          {task && !repeatsHeader && query.q?.trim() ? (
            <Button variant="outline" onClick={() => change({ tab: 'all-orders', status: null })}>
              {t('ابحث في كل الطلبات', 'Search all orders')}
            </Button>
          ) : null}
          {rows.length && asked ? (
            <Button variant="outline" onClick={() => filter({ q: null, status: null, store: null, payment: null })}>
              {t('مسح البحث والتصفية', 'Clear search and filters')}
            </Button>
          ) : rows.length ? (
            <Button variant="outline" onClick={() => filter({ dateMode: 'all', dateDay: null, dateMonth: null, dateFrom: null, dateTo: null })}>
              {t('عرض كل الأيام', 'Show every day')}
            </Button>
          ) : null}
        </State>
      ) : variant === 'B' ? (
        <section className="od-register">
          <div className="od-register-head" aria-hidden="true">
            <span>{t('رقم الطلب', 'Order')}</span>
            <span>{onlyToday ? t('الوقت', 'Time') : t('التاريخ', 'Date')}</span>
            <span>{t('العميل', 'Customer')}</span>
            <span>{t('المنتجات', 'Products')}</span>
            <span>{t('الحالة', 'Status')}</span>
            <span>{t('المبلغ', 'Amount')}</span>
          </div>
          {results.map((row) => (
            <div key={row.id}>
              {record(row)}
            </div>
          ))}
        </section>
      ) : variant === 'G' && online && windowed && selected ? (
        <FocusedWorkbench rows={results} selected={selected} select={select} close={close} details={details} />
      ) : variant === 'G' && online ? (
        <VariantG rows={results} selected={selected} select={select} sort={sort} sortBy={sortBy} />
      ) : (
        <Queue rows={results} all={rows} selected={selected} select={select} close={close} details={taskDetails} />
      )}
      {sheet && admin && !listError && !orderError ? (
        <AdminSheet row={sheet} rows={results} select={select} close={close} details={details} />
      ) : sheet ? (
        <OrderSheet row={sheet} rows={results} select={select} close={close}>
          {listError || orderError ? <State compact error={listError || orderError} retry={refresh} /> : details(sheet)}
        </OrderSheet>
      ) : null}
      {orderDialog && (
        <Dialog
          title={title}
          label={`${t('الطلب', 'Order')} ${selected.order_number}`}
          close={close}
        >
          {listError ? (
            <State compact error={listError} retry={refresh} />
          ) : (
            <AdminDetails key={selected.id} row={selected}>
              {details}
            </AdminDetails>
          )}
        </Dialog>
      )}
      {!task && selected && query.customer && !lightbox && (
        <CustomerRecord
          row={selected}
          rows={rows}
          backToOrder={admin && windowed}
          close={() => change({ customer: null })}
        />
      )}
    </div>
  );
}

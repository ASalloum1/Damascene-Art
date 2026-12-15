import { useCallback, useEffect, useState } from 'react';
import { Banknote, ChevronLeft, Clock, RotateCcw, Search, Truck } from 'lucide-react';
import { useStoreManager } from '../context/StoreManagerContext.jsx';
import { useDesk } from '../../../shared/staff-orders/deskContext.js';
import { Resource } from '../../../shared/staff-orders/Desk.jsx';
import { locationLabel } from '../../../shared/staff-orders/labels.js';
import { useRefusals } from '../../../shared/staff-orders/prototypeOnlyRefusals.js';
import { Parcels, RefusalCount } from '../../../shared/staff-orders/Refusals.jsx';
import styles from './ReturnFollowupsPage.module.css';
import ProductLine from '../../../shared/staff-orders/ProductLine.jsx';
import './receipt.css';

function Request({ item }) {
  const { t, money, date } = useDesk();
  const status = {
    requested: t('بانتظار مراجعة الفرع', 'Awaiting branch review'),
    promised: t('بانتظار إحضار القطعة', 'Promised'),
    received: t('استلمها الفرع', 'Received'),
    rejected: t('لم تُقبل في الفرع', 'Rejected'),
    retained: t('احتفظ بها الزبون', 'Retained'),
  };
  const reasons = {
    customer_preference: t('رغبة الزبون', 'Customer preference'),
    store_error: t('خطأ من المتجر', 'Store error'),
    arrival_damage: t('تلف عند الوصول', 'Damaged on arrival'),
    customer_damage: t('تلف من الزبون', 'Customer damage'),
    other: t('سبب آخر', 'Other'),
  };
  return (
    <article className={styles.request}>
      <header className={styles.requestHeader}>
        <div>
          <h3>
            <bdi dir="ltr">{item.reference_code}</bdi>
          </h3>
          <p>
            <bdi dir="ltr">{item.order?.order_number}</bdi> · <bdi dir="ltr">{date(item.submitted_at)}</bdi>
          </p>
        </div>
        <span>{item.status === 'open' ? t('قيد المتابعة', 'Open') : t('مغلق', 'Closed')}</span>
      </header>
      {item.customer && (
        <div className={styles.customer}>
          <strong>
            <bdi>{item.customer.name}</bdi>
          </strong>
          <bdi dir="ltr">{item.customer.phone}</bdi>
          <bdi dir="ltr">{item.customer.email}</bdi>
          <RefusalCount email={item.customer.email} />
        </div>
      )}
      <ul className={styles.requestItems}>
        {item.items.map((unit) => (
          <li className="requested-product" key={unit.id}>
            <ProductLine item={unit.product}>
              <small>
                {t('القطعة', 'Piece')} {unit.unit_ordinal} · {reasons[unit.reason]} · {status[unit.status]}
              </small>
            </ProductLine>
            {unit.note && <p dir="auto">{unit.note}</p>}
          </li>
        ))}
      </ul>
      <div className={styles.paidSummary}>
        <div>
          <span>{t('مجموع ما دُفع', 'Paid to date')}</span>
          <strong>{money(item.total_actual_paid)}</strong>
        </div>
        {item.visits.map((visit) => (
          <small key={visit.id}>
            <bdi>{visit.store?.name}</bdi> · {money(visit.actual_paid)} · {date(visit.confirmed_at)}
          </small>
        ))}
      </div>
    </article>
  );
}

export default function ReturnFollowupsPrototype() {
  const { request } = useStoreManager();
  const { t, variant, query, change, Button, money, showToast } = useDesk();
  const [data, setData] = useState(null);
  const [saving, setSaving] = useState(null);
  const [error, setError] = useState(false);
  const [search, setSearch] = useState(query.find ?? '');
  const [version, setVersion] = useState(0);
  const refresh = useCallback(() => setVersion((v) => v + 1), []);
  useEffect(() => {
    const controller = new AbortController();
    request('returnRequests', query.find, controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) {
          setData(result);
          setError(false);
        }
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        console.error('ReturnFollowupsPrototype.load', { status: err.status });
        setError(true);
      });
    return () => controller.abort();
  }, [request, query.find, version]);

  async function closePromise(id) {
    setSaving(id);
    try {
      await request(
        'closeReturnFollowup',
        id,
        t('أكد الزبون احتفاظه بالقطعة.', 'Customer confirmed keeping the piece.'),
      );
      refresh();
    } catch (err) {
      console.error('ReturnFollowupsPrototype.closePromise', { id, status: err.status });
      showToast({
        type: 'error',
        message: t('تعذّر إغلاق المتابعة. راجع حالة القطعة.', 'Could not close follow-up. Check the piece status.'),
      });
    } finally {
      setSaving(null);
    }
  }
  const { parcels } = useRefusals();
  const pendingParcels = parcels.filter((p) => !p.inspection).length;
  const requests = data?.requests ?? [];
  const promises = data?.open_promises ?? [];
  const section = query.section || 'parcels';
  const pages = {
    parcels: t('طرود المندوب', 'Courier parcels'),
    requests: t('طلبات الإرجاع', 'Return requests'),
    promises: t('قطع موعودة', 'Promised pieces'),
    totals: t('المبالغ المدفوعة', 'Payouts'),
  };
  const sectionIcons = {
    parcels: Truck,
    requests: RotateCcw,
    promises: Clock,
    totals: Banknote,
  };
  const sectionCounts = {
    parcels: pendingParcels || parcels.length,
    requests: requests.length,
    promises: promises.length,
    totals: money(data?.total_actual_paid ?? 0),
  };
  const sectionMeta = {
    parcels: pendingParcels
      ? t(`${pendingParcels} بانتظار الاستلام`, `${pendingParcels} awaiting`)
      : t(`${parcels.length} طرود`, `${parcels.length} parcels`),
    requests: t(`${requests.length} طلب`, `${requests.length} requests`),
    promises: t(`${promises.length} مفتوحة`, `${promises.length} open`),
    totals: money(data?.total_actual_paid ?? 0),
  };
  const panels = {
    parcels: <Parcels location="online" search={query.find} />,
    requests: (
      <section className={styles.requests}>
        <h2>
          {pages.requests} · {requests.length}
        </h2>
        {!requests.length && <p>{t('لا توجد طلبات إرجاع مطابقة.', 'No matching return requests.')}</p>}
        {requests.map((item) => (
          <Request key={item.id} item={item} />
        ))}
      </section>
    ),
    promises: (
      <section className={styles.followups}>
        <h2>
          {pages.promises} · {promises.length}
        </h2>
        {!promises.length && <p>{t('لا توجد قطع موعودة مفتوحة.', 'No open promises.')}</p>}
        {promises.map((item) => (
          <article key={item.id} className={styles.promise}>
            <div>
              <ProductLine item={item.product}>
                <small>
                  {t('القطعة', 'Piece')} {item.unit_ordinal}
                </small>
              </ProductLine>
              <p>
                <bdi dir="ltr">{item.order?.order_number}</bdi> · <bdi>{item.store?.name}</bdi>
              </p>
              <bdi dir="ltr">{item.return_request?.reference_code}</bdi>
              {item.note && <p dir="auto">{item.note}</p>}
            </div>
            <details>
              <summary>{t('احتفظ بها الزبون', 'Customer kept piece')}</summary>
              <Button variant="outline" disabled={saving !== null} onClick={() => closePromise(item.id)}>
                {t('تأكيد إغلاق المتابعة', 'Confirm closure')}
              </Button>
            </details>
          </article>
        ))}
      </section>
    ),
    totals: (
      <section className={styles.summary}>
        <div className={styles.summaryLead}>
          <h2>{pages.totals}</h2>
          <p>
            {t(
              'مستحق الفرع يساوي ما دفعه فعلياً في الزيارات المؤكدة.',
              'Branches are owed the actual payouts on confirmed visits.',
            )}
          </p>
        </div>
        <div className={styles.summaryTotal}>
          <span>{t('ما دفعته الفروع في النتائج', 'Total paid by branches')}</span>
          <strong>{money(data?.total_actual_paid)}</strong>
        </div>
        <div className={styles.treasuryList}>
          {data?.treasury_by_store?.map((entry) => (
            <div key={entry.store.id} className={styles.treasuryRow}>
              <bdi>{locationLabel(t, entry.store.name)}</bdi>
              <strong>{money(entry.balance)}</strong>
            </div>
          ))}
        </div>
      </section>
    ),
  };
  return (
    <div className="od-stack od-followups">
      <h1>{t('المرتجعات', 'Returns')}</h1>
      <form
        className="od-actions od-filters"
        onSubmit={(event) => {
          event.preventDefault();
          change({ find: search.trim(), open: null });
        }}
      >
        <label>
          <Search size={18} aria-hidden="true" />
          <input
            dir="auto"
            type="search"
            autoComplete="off"
            name="find"
            aria-label={t('بحث', 'Search')}
            placeholder={t('مرجع الإرجاع، الطلب، الاسم أو الهاتف…', 'Return, order, name or phone…')}
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </label>
        <Button type="submit">{t('بحث', 'Search')}</Button>
      </form>
      <Resource loading={!data && !error} error={error} retry={refresh}>
        <div className={'parcel-sections parcel-sections-' + variant}>
          <nav className="od-return-nav" aria-label={t('أقسام المرتجعات', 'Return sections')}>
            {Object.entries(pages).map(([id, name]) => {
              const Icon = sectionIcons[id];
              return (
                <button
                  key={id}
                  type="button"
                  aria-pressed={section === id}
                  onClick={() => change({ section: id, open: null })}
                >
                  <span className="return-nav-top">
                    <span className="return-nav-label">
                      {variant !== 'D' && <Icon size={15} aria-hidden="true" />}
                      <strong>{name}</strong>
                    </span>
                    {variant === 'G' ? (
                      <span className="return-nav-pill">
                        <bdi dir={id === 'totals' ? 'ltr' : 'auto'}>{sectionCounts[id]}</bdi>
                      </span>
                    ) : (
                      <ChevronLeft size={14} aria-hidden="true" />
                    )}
                  </span>
                  {variant !== 'G' ? (
                    <small className="return-nav-meta">
                      <bdi dir={id === 'totals' ? 'ltr' : 'auto'}>{sectionMeta[id]}</bdi>
                    </small>
                  ) : null}
                </button>
              );
            })}
          </nav>
          {panels[section] || panels.parcels}
        </div>
      </Resource>
    </div>
  );
}

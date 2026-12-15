import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Mail, Phone, Search, Store, UserRound } from 'lucide-react';
import { useStoreManager } from '../context/StoreManagerContext.jsx';
import { useDesk } from '../../../shared/staff-orders/deskContext.js';
import { Resource } from '../../../shared/staff-orders/Desk.jsx';
import { locationLabel } from '../../../shared/staff-orders/labels.js';
import { useRefusals } from '../../../shared/staff-orders/prototypeOnlyRefusals.js';
import { Parcels, RefusalCount } from '../../../shared/staff-orders/Refusals.jsx';
import ProductLine from '../../../shared/staff-orders/ProductLine.jsx';
import './receipt.css';

function Request({ item }) {
  const { t, money, date } = useDesk();
  const status = {
    requested: t('بانتظار مراجعة الفرع', 'Awaiting branch review'),
    promised: t('وعد بإحضارها لاحقاً', 'Promised for later'),
    received: t('استلمها الفرع', 'Received by branch'),
    rejected: t('لم تُقبل في الفرع', 'Rejected at branch'),
    retained: t('احتفظ بها الزبون', 'Retained by customer'),
  };
  const statusTone = {
    requested: 'reserved',
    promised: 'in_transit',
    received: 'received',
    rejected: 'refused',
    retained: 'completed',
  };
  const reasons = {
    customer_preference: t('رغبة الزبون', 'Customer preference'),
    store_error: t('خطأ من المتجر', 'Store error'),
    arrival_damage: t('تلف عند الوصول', 'Damaged on arrival'),
    customer_damage: t('تلف من الزبون', 'Customer damage'),
    other: t('سبب آخر', 'Other'),
  };
  return (
    <article className="ret-request-card">
      <header className="ret-request-head">
        <div>
          <h3>
            <bdi dir="ltr">{item.reference_code}</bdi>
          </h3>
          <small>
            {t('الطلب', 'Order')} <bdi dir="ltr">{item.order?.order_number}</bdi> ·{' '}
            <bdi dir="ltr">{date(item.submitted_at)}</bdi>
          </small>
        </div>
        <span className="od-status" data-status={item.status === 'open' ? 'reserved' : 'completed'}>
          {item.status === 'open' ? t('قيد المتابعة', 'Open') : t('مغلق', 'Closed')}
        </span>
      </header>
      {item.customer && (
        <div className="ret-customer-strip">
          <span className="ret-meta-chip">
            <UserRound size={13} aria-hidden="true" />
            <strong>
              <bdi>{item.customer.name}</bdi>
            </strong>
          </span>
          {item.customer.phone ? (
            <span className="ret-meta-chip">
              <Phone size={13} aria-hidden="true" />
              <bdi dir="ltr">{item.customer.phone}</bdi>
            </span>
          ) : null}
          {item.customer.email ? (
            <span className="ret-meta-chip">
              <Mail size={13} aria-hidden="true" />
              <bdi dir="ltr">{item.customer.email}</bdi>
            </span>
          ) : null}
          <RefusalCount email={item.customer.email} />
        </div>
      )}
      <ul className="ret-request-items">
        {item.items.map((unit) => (
          <li className="requested-product" key={unit.id}>
            <ProductLine item={unit.product}>
              <small>
                {t('القطعة', 'Piece')} {unit.unit_ordinal} · {reasons[unit.reason] || unit.reason}
              </small>
            </ProductLine>
            <div className="ret-item-decision">
              <span className="od-status" data-status={statusTone[unit.status] || 'reserved'}>
                {status[unit.status] || unit.status}
              </span>
              {unit.note ? (
                <p className="ret-item-note" dir="auto">
                  {unit.note}
                </p>
              ) : null}
            </div>
          </li>
        ))}
      </ul>
      <footer className="ret-paid-footer">
        <div className="od-line">
          <span>{t('إجمالي ما دُفع للزبون في الفروع', 'Total refunded at branches')}</span>
          <strong>
            <bdi dir="ltr">{money(item.total_actual_paid ?? 0)}</bdi>
          </strong>
        </div>
        {item.visits?.length > 0 ? (
          <div className="ret-visits-list">
            {item.visits.map((visit) => (
              <small key={visit.id}>
                <Store size={12} aria-hidden="true" />
                <bdi>{visit.store?.name}</bdi> · <bdi dir="ltr">{money(visit.actual_paid)}</bdi> ·{' '}
                <bdi dir="ltr">{date(visit.confirmed_at)}</bdi>
              </small>
            ))}
          </div>
        ) : (
          <small className="od-muted">{t('لم تُؤكّد زيارة صرف في فرع بعد.', 'No confirmed branch payout yet.')}</small>
        )}
      </footer>
    </article>
  );
}

function PromiseRow({ item, saving, onClose }) {
  const { t, Button } = useDesk();
  const [confirming, setConfirming] = useState(false);

  return (
    <article className="ret-promise-card">
      <div className="ret-promise-main">
        <ProductLine item={item.product}>
          <small>
            {t('القطعة', 'Piece')} {item.unit_ordinal} ·{' '}
            <bdi dir="ltr">{item.order?.order_number}</bdi>
            {item.return_request?.reference_code ? (
              <>
                {' · '}
                <bdi dir="ltr">{item.return_request.reference_code}</bdi>
              </>
            ) : null}
          </small>
        </ProductLine>
        <div className="ret-promise-meta">
          {item.store?.name ? (
            <span className="ret-meta-chip">
              <Store size={13} aria-hidden="true" />
              {t('سُجّل الوعد في:', 'Recorded at:')} <bdi>{locationLabel(t, item.store.name)}</bdi>
            </span>
          ) : null}
          <span className="od-status" data-status="in_transit">
            {t('بانتظار إحضار القطعة للفرع', 'Awaiting customer drop-off')}
          </span>
        </div>
        {item.note ? (
          <p className="ret-item-note" dir="auto">
            {item.note}
          </p>
        ) : null}
      </div>
      <div className="ret-promise-action">
        {!confirming ? (
          <Button size="sm" variant="outline" disabled={saving !== null} onClick={() => setConfirming(true)}>
            {t('احتفظ بها الزبون (إغلاق)', 'Customer kept piece')}
          </Button>
        ) : (
          <div className="ret-confirm-inline">
            <small>{t('تأكيد أن الزبون احتفظ بالقطعة ولن يُرجعها؟', 'Confirm customer kept this piece?')}</small>
            <div className="od-actions">
              <Button
                size="sm"
                icon={CheckCircle2}
                disabled={saving !== null}
                onClick={() => onClose(item.id)}
              >
                {t('تأكيد الإغلاق', 'Confirm closure')}
              </Button>
              <Button size="sm" variant="outline" disabled={saving !== null} onClick={() => setConfirming(false)}>
                {t('تراجع', 'Cancel')}
              </Button>
            </div>
          </div>
        )}
      </div>
    </article>
  );
}

export default function ReturnFollowupsPrototype() {
  const { request } = useStoreManager();
  const { t, query, change, Button, money, showToast } = useDesk();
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
      showToast({
        type: 'success',
        message: t('أُغلقت متابعة القطعة الموعودة.', 'Promised piece follow-up closed.'),
      });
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
      <section className="od-section-card ret-panel">
        <header className="od-card-head">
          <div className="od-card-head-title">
            <h2>
              {pages.requests} <small>({requests.length})</small>
            </h2>
            <p className="od-card-desc">
              {t(
                'طلبات إرجاع أرسلها الزبائن من حساباتهم قبل زيارة الفرع — تتابع هنا قرار الفرع على كل قطعة وما دُفع للزبون فعلياً.',
                'Return requests submitted by customers before visiting a branch — track each branch decision and confirmed payout here.',
              )}
            </p>
          </div>
        </header>
        <div className="ret-panel-body">
          {!requests.length ? (
            <p className="od-muted">{t('لا توجد طلبات إرجاع مطابقة.', 'No matching return requests.')}</p>
          ) : (
            requests.map((item) => <Request key={item.id} item={item} />)
          )}
        </div>
      </section>
    ),
    promises: (
      <section className="od-section-card ret-panel">
        <header className="od-card-head">
          <div className="od-card-head-title">
            <h2>
              {pages.promises} <small>({promises.length})</small>
            </h2>
            <p className="od-card-desc">
              {t(
                'قطع لم يُحضرها الزبون خلال زيارته للفرع ووعد بإحضارها لاحقاً — إذا تراجع الزبون واحتفظ بالقطعة، أغلق المتابعة من هنا.',
                'Pieces a customer promised to bring to a branch later — if they decide to keep a piece, close its follow-up here.',
              )}
            </p>
          </div>
        </header>
        <div className="ret-panel-body">
          {!promises.length ? (
            <p className="od-muted">{t('لا توجد قطع موعودة مفتوحة.', 'No open promises.')}</p>
          ) : (
            promises.map((item) => <PromiseRow key={item.id} item={item} saving={saving} onClose={closePromise} />)
          )}
        </div>
      </section>
    ),
    totals: (
      <section className="od-section-card ret-panel">
        <header className="od-card-head">
          <div className="od-card-head-title">
            <h2>{pages.totals}</h2>
            <p className="od-card-desc">
              {t(
                'مجموع المبالغ التي صرفتها الفروع نقداً للزبائن في زيارات الإرجاع المؤكدة (وهي مستحقات الفروع للتسوية)، مع رصيد خزينة كل فرع الحالي.',
                'Total cash refunded by branches on confirmed return visits (owed back on settlement), alongside each store’s current treasury balance.',
              )}
            </p>
          </div>
        </header>
        <div className="ret-panel-body ret-payouts-body">
          <div className="ret-payout-stats">
            <div className="ret-stat-box">
              <span>{t('ما دفعته الفروع للزبائن (الزيارات المؤكدة)', 'Paid by branches on confirmed visits')}</span>
              <strong>
                <bdi dir="ltr">{money(data?.total_actual_paid ?? 0)}</bdi>
              </strong>
            </div>
            <div className="ret-stat-box">
              <span>{t('طلبات الإرجاع في النتائج', 'Return requests in results')}</span>
              <strong>{requests.length}</strong>
            </div>
          </div>
          <div className="od-profile-orders">
            <h3>{t('أرصدة الخزائن الحالية حسب المتجر', 'Current treasury balances by store')}</h3>
            <div className="od-profile-table-wrap">
              <table className="od-profile-table">
                <thead>
                  <tr>
                    <th>{t('المتجر / الفرع', 'Store / Branch')}</th>
                    <th className="od-col-end">{t('رصيد الخزينة الحالي', 'Current treasury balance')}</th>
                  </tr>
                </thead>
                <tbody>
                  {(data?.treasury_by_store ?? []).map((entry) => (
                    <tr key={entry.store.id}>
                      <td>
                        <bdi>{locationLabel(t, entry.store.name)}</bdi>
                      </td>
                      <td className="od-col-end">
                        <strong>
                          <bdi dir="ltr">{money(entry.balance)}</bdi>
                        </strong>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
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
          <Search size={16} aria-hidden="true" />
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
        <Button size="sm" type="submit">
          {t('بحث', 'Search')}
        </Button>
      </form>
      <Resource loading={!data && !error} error={error} retry={refresh}>
        <div className="parcel-sections parcel-sections-D">
          <nav className="od-return-nav" aria-label={t('أقسام المرتجعات', 'Return sections')}>
            {Object.entries(pages).map(([id, name]) => (
              <button
                key={id}
                type="button"
                aria-pressed={section === id}
                onClick={() => change({ section: id, open: null })}
              >
                <span className="return-nav-top">
                  <strong>{name}</strong>
                </span>
                <small className="return-nav-meta">
                  <bdi dir={id === 'totals' ? 'ltr' : 'auto'}>{sectionMeta[id]}</bdi>
                </small>
              </button>
            ))}
          </nav>
          {panels[section] || panels.parcels}
        </div>
      </Resource>
    </div>
  );
}

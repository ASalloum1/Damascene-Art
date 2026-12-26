import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowDownToLine, CheckCircle2, ChevronDown, Mail, Phone, Search, Store, UserRound, X } from 'lucide-react';
import SendIcon from '../../../shared/SendIcon.jsx';
import { BranchReceivablesButton } from '../../../shared/DailyWorkbench.jsx';
import { countWords } from '../../../shared/countWords.mjs';
import { generateIdempotencyKey } from '../../../shared/dailyWorkbenchHelpers.mjs';
import { isolateMoney } from '../../../shared/inlineValue.jsx';
import { useStoreManager } from '../context/StoreManagerContext.jsx';
import { useDesk } from '../../../shared/staff-orders/deskContext.js';
import { Resource } from '../../../shared/staff-orders/Desk.jsx';
import { Parcels } from '../../../shared/staff-orders/Refusals.jsx';
import useRefusedParcels from './useRefusedParcels.js';
import { locationLabel } from '../../../shared/staff-orders/labels.js';
import { apiErrorMessage } from '../../../shared/apiErrorMessages.mjs';
import { branchDueAmount } from '../../../shared/reports/receivablesModel.js';
import { RefusalCount } from '../../../shared/staff-orders/Refusals.jsx';
import ProductLine from '../../../shared/staff-orders/ProductLine.jsx';
import '../../../shared/staff-orders/orders.css';
import '../../../shared/staff-orders/refusals.css';
import './receipt.css';
import table from '../../../shared/ui/table.module.css';

const RECEIVABLES_ICONS = { ArrowDownToLine, ChevronDown, Send: SendIcon, X };

function Request({ item }) {
  const { t, money, date } = useDesk();
  const status = {
    requested: t('بانتظار مراجعة الفرع', 'Awaiting branch review'),
    promised: t('وعد بإحضارها لاحقاً', 'Promised for later'),
    received: t('استلمها الفرع', 'Received by branch'),
    rejected: t('لم تُقبل في الفرع', 'Rejected at branch'),
    retained: t('احتفظ بها العميل', 'Retained by customer'),
  };
  const statusTone = {
    requested: 'reserved',
    promised: 'in_transit',
    received: 'received',
    rejected: 'refused',
    retained: 'completed',
  };
  const reasons = {
    customer_preference: t('رغبة العميل', 'Customer preference'),
    store_error: t('خطأ من المتجر', 'Store error'),
    arrival_damage: t('تلف عند الوصول', 'Damaged on arrival'),
    customer_damage: t('تلف من العميل', 'Customer damage'),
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
          <RefusalCount count={item.customer.no_defect_refusals} />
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
          <span>{t('إجمالي ما دُفع للعميل في الفروع', 'Total refunded at branches')}</span>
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
        <ProductLine item={{ ...item.product, unit_price: item.gross_unit_amount }}>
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
          <Button variant="outline" disabled={saving !== null} onClick={() => setConfirming(true)}>
            {t('احتفظ بها العميل (إغلاق)', 'Customer kept piece')}
          </Button>
        ) : (
          <div className="ret-confirm-inline">
            <small>{t('تأكيد أن العميل احتفظ بالقطعة ولن يُرجعها؟', 'Confirm customer kept this piece?')}</small>
            <div className="od-actions">
              <Button variant="outline" disabled={saving !== null} onClick={() => setConfirming(false)}>
                {t('تراجع', 'Cancel')}
              </Button>
              <Button
                icon={CheckCircle2}
                disabled={saving !== null}
                onClick={() => onClose(item.id)}
              >
                {t('تأكيد الإغلاق', 'Confirm closure')}
              </Button>
            </div>
          </div>
        )}
      </div>
    </article>
  );
}

export default function ReturnFollowupsPage() {
  const { request } = useStoreManager();
  const { t, english, theme, query, change, Button, money, showToast } = useDesk();
  const [result, setResult] = useState(null);
  const [saving, setSaving] = useState(null);
  const [search, setSearch] = useState(query.find ?? '');
  const [version, setVersion] = useState(0);
  const refresh = useCallback(() => setVersion((v) => v + 1), []);
  const settlementKey = useRef(null);
  const refused = useRefusedParcels();
  const pendingParcels = refused.parcels.filter((parcel) => !parcel.received_at).length;
  useEffect(() => {
    const controller = new AbortController();
    Promise.all([
      request('returnRequests', query.find, controller.signal),
      request('settlements', controller.signal),
    ])
      .then(([requestsResult, settlementsResult]) => {
        if (!controller.signal.aborted) {
          setResult({ find: query.find, version, data: requestsResult, settlementsData: settlementsResult });
        }
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        console.error('ReturnFollowupsPage.load', { status: err.status });
        setResult({ find: query.find, version, error: err });
      });
    return () => controller.abort();
  }, [request, query.find, version]);

  async function closePromise(id) {
    setSaving(id);
    try {
      await request(
        'closeReturnFollowup',
        id,
        t('أكد العميل احتفاظه بالقطعة.', 'Customer confirmed keeping the piece.'),
      );
      showToast({
        type: 'success',
        message: t('أُغلقت متابعة القطعة الموعودة.', 'Promised piece follow-up closed.'),
      });
      refresh();
    } catch (err) {
      console.error('ReturnFollowupsPage.closePromise', { id, status: err.status });
      showToast({
        type: 'error',
        message: apiErrorMessage(err, { lang: english ? 'en' : 'ar' }),
      });
    } finally {
      setSaving(null);
    }
  }

  async function sendSettlement(branchStoreId, amount) {
    // One key per operation (ADR 0012): a retry after a timeout must reuse it, or a send the server
    // already committed would go out twice. A new branch or amount is a new operation.
    const operation = `${branchStoreId}:${amount}`;
    if (settlementKey.current?.operation !== operation)
      settlementKey.current = { operation, key: generateIdempotencyKey('ret-send') };
    try {
      await request('sendSettlement', {
        branch_store_id: branchStoreId,
        amount: String(amount),
        idempotency_key: settlementKey.current.key,
      });
      settlementKey.current = null;
      showToast({
        type: 'success',
        message: isolateMoney(t(`أُرسلت دفعة تسديد بقيمة ${money(amount)}.`, `Settlement of ${money(amount)} sent.`)),
      });
      refresh();
    } catch (err) {
      console.error('ReturnFollowupsPage.sendSettlement', { branchStoreId, status: err.status });
      showToast({
        type: 'error',
        message: apiErrorMessage(err, { lang: english ? 'en' : 'ar' }),
      });
      throw err;
    }
  }

  const loading = result?.find !== query.find || result?.version !== version;
  const { data, settlementsData, error } = result ?? {};
  const requests = data?.requests ?? [];
  const promises = data?.open_promises ?? [];
  const branches = settlementsData?.branches ?? [];
  const totalAccrued = branches.reduce((sum, branch) => sum + Number(branch.accrued_amount ?? 0), 0);
  const totalOwed = branches.reduce((sum, branch) => sum + branchDueAmount(branch), 0);
  const totalInTransit = branches.reduce((sum, branch) => sum + Number(branch.in_transit_amount ?? 0), 0);
  const receivables = branches.map((branch) => ({
    store_id: branch.id,
    store_name: branch.name,
    receivable_amount: branch.receivable_amount ?? 0,
    available_amount: branch.available_amount ?? 0,
    in_transit_amount: branch.in_transit_amount ?? 0,
    under_review_amount: branch.shortage_amount ?? 0,
  }));
  const pages = {
    parcels: t('طرود المندوب', 'Courier parcels'),
    requests: t('طلبات الإرجاع', 'Return requests'),
    promises: t('قطع موعودة', 'Promised pieces'),
    totals: t('المبالغ المدفوعة', 'Branch receivables'),
  };
  // Owner 2026-12-18: the online returns tab opens on its return requests; the parcels section stays one tap away.
  const section = Object.hasOwn(pages, query.section) ? query.section : 'requests';
  const sectionMeta = {
    parcels: pendingParcels
      ? t(`${pendingParcels} بانتظار الاستلام`, `${pendingParcels} awaiting`)
      : refused.loading || refused.error ? '—' : countWords('parcel', refused.parcels.length, english ? 'en' : 'ar'),
    requests: countWords('request', requests.length, english ? 'en' : 'ar'),
    promises: countWords('piece', promises.length, english ? 'en' : 'ar'),
    totals: (
      <>
        {t('مستحق', 'Owed')} <bdi dir="ltr">{money(totalOwed)}</bdi>
      </>
    ),
  };

  const panels = {
    parcels: (
      <Resource loading={refused.loading} error={refused.error} retry={refused.reload}>
        <Parcels
          location="online"
          parcels={refused.parcels}
          search={query.find ?? ''}
          receive={refused.receive}
          pending={refused.pending}
        />
      </Resource>
    ),
    requests: (
      <section className="od-section-card ret-panel">
        <header className="od-card-head">
          <div className="od-card-head-title">
            <h2>
              {pages.requests} <small>({requests.length})</small>
            </h2>
            <p className="od-card-desc">
              {t(
                'طلبات إرجاع أرسلها العملاء من حساباتهم قبل زيارة الفرع: تتابع هنا قرار الفرع على كل قطعة وما دُفع للعميل فعلياً.',
                'Return requests submitted by customers before visiting a branch: track each branch decision and confirmed payout here.',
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
                'قطع لم يُحضرها العميل خلال زيارته للفرع ووعد بإحضارها لاحقاً: إذا تراجع العميل واحتفظ بالقطعة، أغلق المتابعة من هنا.',
                'Pieces a customer promised to bring to a branch later: if they decide to keep a piece, close its follow-up here.',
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
                'ما صرفته الفروع نقداً للعملاء مقابل مرتجعات الأونلاين، وما تمّت تسويته، والمستحق المتبقي الذي يجب إرساله لكل فرع.',
                'Online-return refunds paid out by each branch, amounts already settled, and the remaining balance owed to each branch.',
              )}
            </p>
          </div>
          <BranchReceivablesButton
            icons={RECEIVABLES_ICONS}
            receivables={receivables}
            language={english ? 'en' : 'ar'}
            theme={theme}
            onSendSettlement={sendSettlement}
          />
        </header>
        <div className="ret-panel-body ret-payouts-body">
          <div className="ret-payout-stats">
            <div className="ret-stat-box">
              <span>{t('ما دفعته الفروع للعملاء (الزيارات المؤكدة)', 'Paid to customers by branches')}</span>
              <strong>
                <bdi dir="ltr">{money(totalAccrued)}</bdi>
              </strong>
            </div>
            <div className="ret-stat-box" data-accent="true">
              <span>{t('إجمالي المستحق المتبقي للفروع', 'Total still owed to branches')}</span>
              <strong>
                <bdi dir="ltr">{money(totalOwed)}</bdi>
              </strong>
            </div>
            <div className="ret-stat-box">
              <span>{t('دفعات بالطريق', 'Settlements in transit')}</span>
              <strong>
                <bdi dir="ltr">{money(totalInTransit)}</bdi>
              </strong>
            </div>
          </div>
          <div className="od-profile-orders">
            <div className="ret-settlement-head">
              <h3>{t('مستحقات الإرجاع حسب الفرع', 'Return receivables by branch')}</h3>
            </div>
            {!branches.length ? (
              <p className="od-muted">{t('لا توجد فروع نشطة لعرض مستحقاتها.', 'No active branches to display.')}</p>
            ) : (
              <div className="od-profile-table-wrap">
                <table className={`${table.table} od-profile-table ret-settlement-table`}>
                  <thead>
                    <tr>
                      <th>{t('الفرع', 'Branch')}</th>
                      <th className="od-col-end">{t('المدفوع للعملاء', 'Paid to customers')}</th>
                      <th className="od-col-end">{t('المستحق المتبقي', 'Still owed')}</th>
                      <th className="od-col-end">{t('بالطريق', 'In transit')}</th>
                      <th className="od-col-end">{t('تم تسويته', 'Already settled')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {branches.map((branch) => (
                      <tr key={branch.id}>
                        <td>
                          <div className="ret-branch-cell">
                            <strong>
                              <bdi>{locationLabel(t, branch.name)}</bdi>
                            </strong>
                            {Number(branch.shortage_amount ?? 0) > 0 ? (
                              <small>
                                {t('فرق قيد التحقق:', 'Shortage under review:')}{' '}
                                <bdi dir="ltr">{money(branch.shortage_amount)}</bdi>
                              </small>
                            ) : null}
                          </div>
                        </td>
                        <td className="od-col-end">
                          <bdi dir="ltr">{money(branch.accrued_amount ?? 0)}</bdi>
                        </td>
                        <td className="od-col-end">
                          <strong className={branchDueAmount(branch) > 0 ? 'ret-owed-strong' : undefined}>
                            <bdi dir="ltr">{money(branchDueAmount(branch))}</bdi>
                          </strong>
                        </td>
                        <td className="od-col-end">
                          <bdi dir="ltr">{money(branch.in_transit_amount ?? 0)}</bdi>
                        </td>
                        <td className="od-col-end">
                          <bdi dir="ltr">{money(branch.received_amount ?? 0)}</bdi>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      </section>
    ),
  };

  return (
    <div className="od-stack od-followups">
      <h2 className="visually-hidden">{t('المرتجعات', 'Returns')}</h2>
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
        <Button type="submit">
          {t('بحث', 'Search')}
        </Button>
      </form>
      <Resource loading={loading} error={error} retry={refresh}>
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
                  {/* totals mixes a word with an amount that has its own LTR <bdi> (ADR 0039). */}
                  {id === 'totals' ? sectionMeta[id] : <bdi dir="auto">{sectionMeta[id]}</bdi>}
                </small>
              </button>
            ))}
          </nav>
          {panels[section]}
        </div>
      </Resource>
    </div>
  );
}

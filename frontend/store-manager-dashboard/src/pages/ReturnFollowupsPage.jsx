import { useCallback, useEffect, useRef, useState } from 'react';
import { CheckCircle2, PackageOpen, Undo2 } from 'lucide-react';
import { apiErrorMessage } from '../../../shared/apiErrorMessages.mjs';
import { countWords } from '../../../shared/countWords.mjs';
import { generateIdempotencyKey } from '../../../shared/dailyWorkbenchHelpers.mjs';
import { isolateMoney } from '../../../shared/inlineValue.jsx';
import { branchDueAmount } from '../../../shared/reports/receivablesModel.js';
import { Resource } from '../../../shared/staff-orders/Desk.jsx';
import { useDesk } from '../../../shared/staff-orders/deskContext.js';
import { locationLabel } from '../../../shared/staff-orders/labels.js';
import { Parcels } from '../../../shared/staff-orders/Parcels.jsx';
import { ProductPhoto } from '../../../shared/staff-orders/ProductLine.jsx';
import { RefusalCount } from '../../../shared/staff-orders/Refusals.jsx';
import Hint from '../../../shared/ui/Hint.jsx';
import SearchInput from '../../../shared/ui/SearchInput.jsx';
import Tabs from '../../../shared/ui/Tabs.jsx';
import { BranchReceivablesButton } from '../../../shared/WorkbenchPopups.jsx';
import EmptyState from '../components/ui/EmptyState.jsx';
import { useStoreManager } from '../context/StoreManagerContext.jsx';
import styles from './ReturnFollowupsPage.module.css';
import useRefusedParcels from './useRefusedParcels.js';

function Panel({ title, about, action, children }) {
  const { t } = useDesk();
  return (
    <section className={styles.card} aria-label={title}>
      <header className={styles.head}>
        <h2>{title}</h2>
        <Hint label={`${t('شرح', 'About')} ${title}`}><p>{about}</p></Hint>
        {action}
      </header>
      {children}
    </section>
  );
}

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
    <article className={styles.request} aria-label={`${t('طلب الإرجاع', 'Return request')} ${item.reference_code}`}>
      <div className={styles.who}>
        <h3><bdi dir="ltr">{item.reference_code}</bdi></h3>
        <span className="od-status" data-status={item.status === 'open' ? 'reserved' : 'completed'}>
          {item.status === 'open' ? t('قيد المتابعة', 'Open') : t('مغلق', 'Closed')}
        </span>
        <p>{t('الطلب', 'Order')} <bdi dir="ltr">{item.order?.order_number}</bdi> · <bdi dir="ltr">{date(item.submitted_at)}</bdi></p>
        {item.customer ? (
          <div className={styles.customer}>
            <strong><bdi>{item.customer.name}</bdi></strong>
            {item.customer.phone ? <bdi dir="ltr">{item.customer.phone}</bdi> : null}
            {item.customer.email ? <bdi dir="ltr">{item.customer.email}</bdi> : null}
            <RefusalCount count={item.customer.no_defect_refusals} />
          </div>
        ) : null}
      </div>
      <div className={styles.what}>
        <ul>
          {item.items.map((unit) => (
            <li key={unit.id}>
              <ProductPhoto item={unit.product} />
              <div className={styles.words}>
                <strong><bdi>{unit.product.product_name ?? unit.product.name}</bdi></strong>
                <span>{t('القطعة', 'Piece')} {unit.unit_ordinal} · {reasons[unit.reason] || unit.reason}</span>
                {unit.note ? <p dir="auto">{unit.note}</p> : null}
              </div>
              <span className="od-status" data-status={statusTone[unit.status] || 'reserved'}>{status[unit.status] || unit.status}</span>
            </li>
          ))}
        </ul>
        <div className={styles.paid}>
          <span>{t('إجمالي ما دُفع للعميل في الفروع', 'Total refunded at branches')}</span>
          <strong><bdi dir="ltr">{money(item.total_actual_paid ?? 0)}</bdi></strong>
          {item.visits?.length > 0 ? item.visits.map((visit) => (
            <small key={visit.id}><bdi>{visit.store?.name}</bdi> · <bdi dir="ltr">{money(visit.actual_paid)}</bdi> · <bdi dir="ltr">{date(visit.confirmed_at)}</bdi></small>
          )) : <small>{t('لم تُؤكّد زيارة صرف في فرع بعد.', 'No confirmed branch payout yet.')}</small>}
        </div>
      </div>
    </article>
  );
}

function PromiseRow({ item, saving, onClose }) {
  const { t, Button } = useDesk();
  const [confirming, setConfirming] = useState(false);
  return (
    <article className={styles.promise}>
      <ProductPhoto item={item.product} />
      <div className={styles.words}>
        <strong><bdi>{item.product.product_name ?? item.product.name}</bdi></strong>
        <span>
          {t('القطعة', 'Piece')} {item.unit_ordinal} · <bdi dir="ltr">{item.order?.order_number}</bdi>
          {item.return_request?.reference_code ? <> · <bdi dir="ltr">{item.return_request.reference_code}</bdi></> : null}
        </span>
        {item.note ? <p dir="auto">{item.note}</p> : null}
      </div>
      <span className={styles.place}>
        {item.store?.name ? <>{t('سُجّل الوعد في:', 'Recorded at:')} <bdi>{locationLabel(t, item.store.name)}</bdi></> : null}
      </span>
      {!confirming ? (
        <Button variant="outline" disabled={saving !== null} onClick={() => setConfirming(true)}>
          {t('احتفظ بها العميل (إغلاق)', 'Customer kept piece')}
        </Button>
      ) : (
        <div className={styles.sure}>
          <span>{t('تأكيد أن العميل احتفظ بالقطعة ولن يُرجعها؟', 'Confirm customer kept this piece?')}</span>
          <Button variant="ghost" disabled={saving !== null} onClick={() => setConfirming(false)}>{t('تراجع', 'Cancel')}</Button>
          <Button icon={CheckCircle2} loading={saving === item.id} disabled={saving !== null} onClick={() => onClose(item.id)}>{t('تأكيد الإغلاق', 'Confirm closure')}</Button>
        </div>
      )}
    </article>
  );
}

export default function ReturnFollowupsPage() {
  const { request } = useStoreManager();
  const { t, english, theme, query, change, money, showToast } = useDesk();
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

  const find = (text) => change({ find: text.trim() || null, open: null });

  const loading = result?.find !== query.find || result?.version !== version;
  const { data, settlementsData, error } = result ?? {};
  const requests = data?.requests ?? [];
  const promises = data?.open_promises ?? [];
  const requestsTotal = data?.requests_total ?? requests.length;
  const promisesTotal = data?.open_promises_total ?? promises.length;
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
  // Owner 2026-12-18: the online returns tab opens on its return requests; the parcels section stays one tap away.
  const section = ['parcels', 'promises', 'totals'].includes(query.section) ? query.section : 'requests';
  const words = (kind, count) => countWords(kind, count, english ? 'en' : 'ar');
  const tabs = [
    {
      id: 'parcels', label: t('طرود المندوب', 'Courier parcels'), count: refused.loading || refused.error ? '—' : pendingParcels, alert: pendingParcels > 0,
      countLabel: pendingParcels ? t(`${pendingParcels} بانتظار الاستلام`, `${pendingParcels} awaiting`) : undefined,
    },
    { id: 'requests', label: t('طلبات الإرجاع', 'Return requests'), count: loading ? '—' : requestsTotal, countLabel: loading ? undefined : words('request', requestsTotal) },
    { id: 'promises', label: t('قطع موعودة', 'Promised pieces'), count: loading ? '—' : promisesTotal, countLabel: loading ? undefined : words('piece', promisesTotal) },
    { id: 'totals', label: t('المبالغ المدفوعة', 'Branch receivables'), count: loading || !totalOwed ? null : `${t('مستحق', 'Owed')} \u2066${money(totalOwed)}\u2069` },
  ];

  const panels = {
    requests: (
      <Panel title={t('طلبات الإرجاع', 'Return requests')} about={t(
        'طلبات إرجاع أرسلها العملاء من حساباتهم قبل زيارة الفرع: تتابع هنا قرار الفرع على كل قطعة وما دُفع للعميل فعلياً.',
        'Return requests submitted by customers before visiting a branch: track each branch decision and confirmed payout here.',
      )}>
        {requests.length ? requests.map((item) => <Request key={item.id} item={item} />)
          : <EmptyState icon={Undo2} title={t('لا توجد طلبات إرجاع بعد', 'No return requests yet')} />}
        {requestsTotal > requests.length ? <p className={styles.more}>{t(
          `تظهر أحدث ${requests.length} من ${requestsTotal}. للوصول إلى الأقدم ابحث بمرجع الإرجاع أو رقم الطلب أو الاسم.`,
          `The latest ${requests.length} of ${requestsTotal} are shown. Search by return, order or name for the older ones.`,
        )}</p> : null}
      </Panel>
    ),
    promises: (
      <Panel title={t('قطع موعودة', 'Promised pieces')} about={t(
        'قطع لم يُحضرها العميل خلال زيارته للفرع ووعد بإحضارها لاحقاً: إذا تراجع العميل واحتفظ بالقطعة، أغلق المتابعة من هنا.',
        'Pieces a customer promised to bring to a branch later: if they decide to keep a piece, close its follow-up here.',
      )}>
        {promises.length ? promises.map((item) => <PromiseRow key={item.id} item={item} saving={saving} onClose={closePromise} />)
          : <EmptyState icon={PackageOpen} title={t('لا قطع ينتظرها الفرع الآن', 'No promised pieces are awaited now')} />}
        {promisesTotal > promises.length ? <p className={styles.more}>{t(
          `تظهر أقدم ${promises.length} من ${promisesTotal}. للوصول إلى الأحدث ابحث بمرجع الإرجاع أو رقم الطلب.`,
          `The oldest ${promises.length} of ${promisesTotal} are shown. Search by return or order for the newer ones.`,
        )}</p> : null}
      </Panel>
    ),
    totals: (
      <>
        <dl className={styles.figures}>
          <div data-lead><dt>{t('إجمالي المستحق المتبقي للفروع', 'Total still owed to branches')}</dt><dd><bdi dir="ltr">{money(totalOwed)}</bdi></dd></div>
          <div><dt>{t('ما دفعته الفروع للعملاء (الزيارات المؤكدة)', 'Paid to customers by branches')}</dt><dd><bdi dir="ltr">{money(totalAccrued)}</bdi></dd></div>
          <div><dt>{t('دفعات بالطريق', 'Settlements in transit')}</dt><dd><bdi dir="ltr">{money(totalInTransit)}</bdi></dd></div>
        </dl>
        <Panel title={t('مستحقات الإرجاع حسب الفرع', 'Return receivables by branch')} about={t(
          'ما صرفته الفروع نقداً للعملاء مقابل مرتجعات الأونلاين، وما تمّت تسويته، والمستحق المتبقي الذي يجب إرساله لكل فرع.',
          'Online-return refunds paid out by each branch, amounts already settled, and the remaining balance owed to each branch.',
        )} action={(
          <BranchReceivablesButton
            receivables={receivables}
            language={english ? 'en' : 'ar'}
            theme={theme}
            onSendSettlement={sendSettlement}
          />
        )}>
          {branches.length ? (
            <div className={styles.scroll}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th>{t('الفرع', 'Branch')}</th>
                    <th>{t('المدفوع للعملاء', 'Paid to customers')}</th>
                    <th>{t('المستحق المتبقي', 'Still owed')}</th>
                    <th>{t('بالطريق', 'In transit')}</th>
                    <th>{t('تم تسويته', 'Already settled')}</th>
                  </tr>
                </thead>
                <tbody>
                  {branches.map((branch) => (
                    <tr key={branch.id}>
                      <th scope="row">
                        <bdi>{locationLabel(t, branch.name)}</bdi>
                        {Number(branch.shortage_amount ?? 0) > 0 ? (
                          <small className={styles.short}>{t('فرق قيد التحقق:', 'Shortage under review:')} <bdi dir="ltr">{money(branch.shortage_amount)}</bdi></small>
                        ) : null}
                      </th>
                      <td><bdi dir="ltr">{money(branch.accrued_amount ?? 0)}</bdi></td>
                      <td className={branchDueAmount(branch) > 0 ? styles.owed : undefined}><bdi dir="ltr">{money(branchDueAmount(branch))}</bdi></td>
                      <td><bdi dir="ltr">{money(branch.in_transit_amount ?? 0)}</bdi></td>
                      <td><bdi dir="ltr">{money(branch.received_amount ?? 0)}</bdi></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : <EmptyState title={t('لا توجد فروع نشطة لعرض مستحقاتها.', 'No active branches to display.')} />}
        </Panel>
      </>
    ),
  };

  return (
    <div className={styles.page}>
      <h2 className="visually-hidden">{t('المرتجعات', 'Returns')}</h2>
      <div className={styles.top}>
        <Tabs small tabs={tabs} activeTab={section} label={t('أقسام المرتجعات', 'Return sections')} onChange={(id) => change({ section: id, open: null })}
          panelId={() => 'followups-panel'} tabId={(id) => `followups-tab-${id}`} />
        <form role="search" onSubmit={(event) => { event.preventDefault(); find(search); }}>
          <SearchInput value={search} onChange={(text) => { setSearch(text); if (!text) find(''); }} name="find" lang={english ? 'en' : 'ar'}
            label={t('بحث', 'Search')} placeholder={t('مرجع الإرجاع، الطلب، الاسم أو الهاتف…', 'Return, order, name or phone…')} />
          <button type="submit" className={styles.go}>{t('بحث', 'Search')}</button>
        </form>
      </div>
      <div role="tabpanel" id="followups-panel" className={styles.panel} aria-labelledby={`followups-tab-${section}`}>
        {section === 'parcels' ? (
          <Resource loading={refused.loading} error={refused.error} retry={refused.reload}>
            <Parcels
              location="online"
              parcels={refused.parcels}
              search={query.find ?? ''}
              receive={refused.receive}
              pending={refused.pending}
            />
          </Resource>
        ) : <Resource loading={loading} error={error} retry={refresh}>{panels[section]}</Resource>}
      </div>
    </div>
  );
}

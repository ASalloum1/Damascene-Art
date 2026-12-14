import { useCallback, useEffect, useRef, useState } from 'react';
import { AlertTriangle, Check, RefreshCw, Search, WalletCards } from 'lucide-react';
import Button from '../components/ui/Button.jsx';
import EmptyState from '../components/ui/EmptyState.jsx';
import { useStoreManager } from '../context/StoreManagerContext.jsx';
import { formatCurrency, formatDate, toLatinNum } from '../utils/formatters.js';
import styles from './ReturnFollowupsPage.module.css';

const ITEM_STATUS = {
  requested: 'بانتظار مراجعة الفرع',
  promised: 'بانتظار إحضار القطعة',
  received: 'استلمها الفرع',
  rejected: 'لم تُقبل في الفرع',
  retained: 'أُغلقت، احتفظ بها الزبون',
};

const REQUEST_REASON = {
  customer_preference: 'رغبة الزبون',
  store_error: 'خطأ من المتجر',
  arrival_damage: 'تلف عند الوصول',
  customer_damage: 'تلف من الزبون',
  other: 'سبب آخر',
};

export default function ReturnFollowupsPage() {
  const { request } = useStoreManager();
  const [search, setSearch] = useState('');
  const [activeSearch, setActiveSearch] = useState('');
  const [data, setData] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [savingId, setSavingId] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const loadController = useRef(null);

  const load = useCallback(async (query) => {
    const controller = new AbortController();
    loadController.current?.abort();
    loadController.current = controller;
    setIsLoading(true);
    setError('');
    try {
      const result = await request('returnRequests', query, controller.signal);
      if (loadController.current === controller) setData(result);
    } catch (loadError) {
      if (loadError?.name === 'AbortError' || loadController.current !== controller) return;
      console.error('ReturnFollowupsPage.load: failed to load return requests and branch balances', {
        status: loadError?.status,
        message: loadError?.message,
      });
      setError('تعذّر تحميل طلبات الإرجاع. أعد المحاولة.');
    } finally {
      if (loadController.current === controller) {
        loadController.current = null;
        setIsLoading(false);
      }
    }
  }, [request]);

  useEffect(() => {
    load(activeSearch);
    return () => {
      loadController.current?.abort();
      loadController.current = null;
    };
  }, [activeSearch, load]);

  async function closePromise(promise) {
    setSavingId(promise.id);
    setError('');
    setNotice('');
    try {
      await request('closeReturnFollowup', promise.id, 'أكد الزبون احتفاظه بالقطعة.');
      setNotice(`أُغلقت متابعة القطعة ${toLatinNum(promise.unit_ordinal)} في الطلب ${promise.order?.order_number}.`);
      await load(activeSearch);
    } catch (closeError) {
      console.error('ReturnFollowupsPage.closePromise: failed to close retained follow-up', {
        visitItemId: promise.id,
        status: closeError?.status,
        message: closeError?.message,
      });
      setError(closeError?.status === 409
        ? 'حُسمت هذه المتابعة في فرع. حدّث القائمة لمراجعة حالتها.'
        : 'تعذّر إغلاق المتابعة. أعد المحاولة.');
    } finally {
      setSavingId(null);
    }
  }

  function submitSearch(event) {
    event.preventDefault();
    setActiveSearch(search.trim());
    setNotice('');
  }

  const requests = data?.requests ?? [];
  const promises = data?.open_promises ?? [];
  const treasury = data?.treasury_by_store ?? [];

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div className={styles.headerMark} aria-hidden="true"><WalletCards size={24} /></div>
        <div>
          <h1>متابعة الإرجاع والمستحقات</h1>
          <p>ابحث بمرجع الإرجاع أو رقم الطلب أو بيانات الحساب، ثم تابع القطع الموعودة وتسويات الفروع.</p>
        </div>
        <Button variant="outline" icon={RefreshCw} onClick={() => load(activeSearch)} disabled={isLoading}>تحديث القائمة</Button>
      </header>

      <form className={styles.searchForm} onSubmit={submitSearch}>
        <label htmlFor="return-followup-search">بحث عن طلب إرجاع</label>
        <div>
          <input
            dir="auto"
            id="return-followup-search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="مرجع الإرجاع، رقم الطلب، الاسم أو الهاتف"
          />
          <Button type="submit" icon={Search}>بحث</Button>
        </div>
        <small>يمكنك العثور على الطلب عند فقد مرجع الإرجاع، ثم مشاركة المرجع الظاهر مع الفرع.</small>
      </form>

      {error ? <p className={styles.error} role="alert"><AlertTriangle size={18} />{error}</p> : null}
      {notice ? <p className={styles.notice} role="status"><Check size={18} />{notice}</p> : null}

      <section className={styles.summary} aria-labelledby="branch-cash-heading">
        <div className={styles.summaryLead}>
          <h2 id="branch-cash-heading">حركة الإرجاع والخزائن</h2>
          <p>مستحق الفرع يساوي ما دفعه فعلياً في الزيارات المؤكدة. الاستلام بصفر لا ينشئ مستحقاً.</p>
        </div>
        <div className={styles.summaryTotal}>
          <span>ما دفعته الفروع في النتائج</span>
          <strong>{formatCurrency(data?.total_actual_paid ?? 0)}</strong>
        </div>
        <div className={styles.treasuryList} aria-label="أرصدة الخزائن الحالية">
          {treasury.map((entry) => (
            <div className={styles.treasuryRow} key={entry.store.id}>
              <span><bdi>{entry.store.name}</bdi></span>
              <strong>{formatCurrency(entry.balance)}</strong>
            </div>
          ))}
        </div>
      </section>

      <section className={styles.followups} aria-labelledby="open-promises-heading">
        <div className={styles.sectionHeading}>
          <div><h2 id="open-promises-heading">قطع موعودة لم تصل بعد</h2><p>يبقى الوعد قابلاً للتسليم في أي فرع. أغلق المتابعة فقط إذا احتفظ الزبون بالقطعة.</p></div>
          <span>{toLatinNum(promises.length)}</span>
        </div>
        {isLoading ? <p className={styles.loading} role="status">جارٍ تحميل المتابعات...</p> : null}
        {!isLoading && promises.length === 0 ? <p className={styles.emptyInline}>لا توجد قطع موعودة مفتوحة في النتائج الحالية.</p> : null}
        {promises.map((promise) => (
          <article className={styles.promise} key={promise.id}>
            <div className={styles.promiseProduct}>
              {promise.product?.image ? <img src={promise.product.image} alt={promise.product.name ?? ''} /> : null}
              <div>
                <h3><bdi>{promise.product?.name ?? 'قطعة من الطلب'}</bdi> · القطعة {toLatinNum(promise.unit_ordinal)}</h3>
                <p>الطلب <bdi dir="ltr">{promise.order?.order_number}</bdi> · الفرع <bdi>{promise.store?.name}</bdi></p>
                {promise.return_request ? <small>مرجع الإرجاع <bdi dir="ltr">{promise.return_request.reference_code}</bdi></small> : null}
                {promise.note ? <p dir="auto" className={styles.note}>{promise.note}</p> : null}
              </div>
            </div>
            <Button
              variant="outline"
              size="sm"
              loading={savingId === promise.id}
              disabled={savingId !== null}
              onClick={() => closePromise(promise)}
            >
              إغلاق المتابعة، احتفظ بها الزبون
            </Button>
          </article>
        ))}
      </section>

      <section className={styles.requests} aria-labelledby="customer-requests-heading">
        <div className={styles.sectionHeading}>
          <div><h2 id="customer-requests-heading">طلبات الزبائن</h2><p>يمكن للفرع بدء الإرجاع حتى إذا لم يسبق للزبون إنشاء طلب هنا.</p></div>
          <span>{toLatinNum(requests.length)}</span>
        </div>
        {isLoading ? <p className={styles.loading} role="status">جارٍ تحميل الطلبات...</p> : null}
        {!isLoading && requests.length === 0 ? (
          <EmptyState icon={WalletCards} title="لا توجد طلبات مطابقة" description={activeSearch ? 'جرّب رقم الطلب أو بيانات العميل بدلاً من المرجع.' : 'ستظهر الطلبات المفتوحة هنا عندما يحدد الزبون القطع من حسابه.'} />
        ) : null}
        {requests.map((returnRequest) => (
          <article className={styles.request} key={returnRequest.id}>
            <header className={styles.requestHeader}>
              <div>
                <h3><bdi dir="ltr">{returnRequest.reference_code}</bdi></h3>
                <p>طلب الأونلاين <bdi dir="ltr">{returnRequest.order?.order_number}</bdi> · أُرسل {formatDate(returnRequest.submitted_at)}</p>
              </div>
              <span className={styles.status} data-open={returnRequest.status === 'open'}>{returnRequest.status === 'open' ? 'قيد المتابعة' : 'مغلق'}</span>
            </header>
            {returnRequest.customer ? (
              <p className={styles.customer}><strong><bdi>{returnRequest.customer.name}</bdi></strong><bdi dir="ltr">{returnRequest.customer.phone}</bdi><bdi dir="ltr">{returnRequest.customer.email}</bdi></p>
            ) : null}
            <ul className={styles.requestItems}>
              {returnRequest.items.map((item) => (
                <li key={item.id}>
                  <div><strong><bdi>{item.product?.name ?? 'قطعة من الطلب'}</bdi> · القطعة {toLatinNum(item.unit_ordinal)}</strong><span>{REQUEST_REASON[item.reason] ?? item.reason} · {ITEM_STATUS[item.status] ?? item.status}</span></div>
                  {item.note ? <p dir="auto">{item.note}</p> : null}
                </li>
              ))}
            </ul>
            <div className={styles.paidSummary}>
              <div><span>مجموع ما دُفع عن هذا الطلب</span><strong>{formatCurrency(returnRequest.total_actual_paid)}</strong></div>
              {returnRequest.visits.map((visit) => <small key={visit.id}><bdi>{visit.store?.name}</bdi>: {formatCurrency(visit.actual_paid)} · {formatDate(visit.confirmed_at)}</small>)}
            </div>
          </article>
        ))}
      </section>
    </div>
  );
}

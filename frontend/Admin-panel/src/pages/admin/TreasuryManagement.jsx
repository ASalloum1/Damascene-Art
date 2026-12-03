import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, ArrowDownToLine, RefreshCw, WalletCards } from 'lucide-react';
import { ApiError, createTreasuryCashCount, createTreasuryWithdrawal, describeApiError, fetchManagementTreasury } from '../../api/adminApi.js';
import Button from '../../components/ui/Button.jsx';
import Modal from '../../components/ui/Modal.jsx';
import { useAuthPreferences } from '../../../../shared/authPreferencesContext.js';
import styles from './TreasuryManagement.module.css';

const COPY = {
  ar: {
    title: 'إدارة الخزائن',
    intro: 'اسحب النقد المستلم من خزائن الفروع أو نقد الدفع عند التسليم من المتجر الإلكتروني إلى خزينة الإدارة.',
    managementBalance: 'رصيد خزينة الإدارة',
    sitesBalance: 'نقد المتاجر المتاح للسحب',
    sitesTab: (count) => `خزائن المتاجر (${count})`,
    ledgerTab: 'سجل خزينة الإدارة',
    store: 'المتجر / الفرع',
    cashKind: 'نوع النقد',
    balance: 'الرصيد المحسوب',
    action: 'الإجراء',
    withdraw: 'سحب نقد',
    onlineCash: 'نقد الدفع عند التسليم (COD)',
    branchCash: 'نقد الفرع',
    reference: 'المرجع',
    amount: 'المبلغ',
    destinationBalance: 'رصيد الإدارة بعد الحركة',
    recordedBy: 'سجّله',
    date: 'التاريخ',
    noWithdrawals: 'لا توجد سحوبات مسجلة بعد.',
    noSites: 'لا توجد خزائن متاجر نشطة.',
    noCount: 'تعذّر تحميل أرصدة الخزائن.',
    retry: 'إعادة المحاولة',
    full: 'تصفير كامل',
    partial: 'سحب جزئي (مع عهدة)',
    dialogPrefix: 'سحب من',
    calculated: 'الرصيد المحسوب الآن',
    withdrawAmount: 'المبلغ المستلم',
    partialAmount: 'مبلغ السحب',
    note: 'ملاحظة (اختياري)',
    countSummary: 'تسجيل العدّ الفعلي (اختياري)',
    actualCash: 'النقد الفعلي قبل السحب',
    countHint: 'يُحفظ العدّ كسجل تدقيق مستقل. لا يسوّي السحب فرق العدّ.',
    remaining: 'الرصيد الدفتري بعد السحب',
    discrepancy: 'فرق العدّ يبقى ظاهراً في الرصيد الدفتري، ولا يُسوّى بهذا الإجراء.',
    countAboveBalance: 'العدّ أكبر من رصيد الدفتر. اختر سحباً جزئياً حتى الرصيد المتاح، أو عالج الفرق في مساره المخصص.',
    countSaved: 'تم حفظ العدّ كسجل تدقيق. سيستخدم السحب هذا السجل، ويمكن إعادة محاولة السحب دون تكرار العدّ.',
    countOnlySuccess: 'تم تسجيل العدّ الفعلي، ولم يُسجّل أي سحب.',
    countStale: 'تغير رصيد الدفتر. احتفظنا بالقيمة المدخلة، راجع الرصيد وأعد تأكيد العدّ.',
    withdrawalStale: 'تم حفظ العدّ كسجل تدقيق، لكن تغير رصيد الدفتر قبل السحب. راجع الرصيد وأعد العدّ قبل سحب جديد.',
    countSavedFailure: 'تم حفظ العدّ كسجل تدقيق. لم يكتمل السحب، أعد المحاولة لمتابعة السحب باستخدام السجل نفسه.',
    recordCount: 'تسجيل العدّ فقط',
    partialCountError: 'مبلغ السحب أكبر من النقد الذي عُدّ.',
    noPositiveCash: 'لا يوجد مبلغ نقدي موجب للسحب.',
    amountExceeds: 'المبلغ يتجاوز الرصيد المتاح.',
    cancel: 'إلغاء',
    confirm: 'أقر باستلام المبلغ المعروض',
    saving: 'جارٍ حفظ السحب…',
    success: 'تم تسجيل السحب وتحديث رصيد الخزانتين.',
    stale: 'تغير رصيد الخزينة. حدّث الأرصدة ثم راجع المبلغ وأعد التأكيد.',
    requestError: 'تعذّر تسجيل السحب. راجع البيانات وحاول مجدداً.',
    currency: '$',
    ledgerTitle: 'حركات خزينة الإدارة',
  },
  en: {
    title: 'Treasury Management',
    intro: 'Withdraw received cash from physical stores or online cash on delivery into the management treasury.',
    managementBalance: 'Management treasury balance',
    sitesBalance: 'Store cash available to withdraw',
    sitesTab: (count) => `Store treasuries (${count})`,
    ledgerTab: 'Management treasury ledger',
    store: 'Store / branch',
    cashKind: 'Cash type',
    balance: 'Calculated balance',
    action: 'Action',
    withdraw: 'Withdraw cash',
    onlineCash: 'Cash on delivery (COD)',
    branchCash: 'Branch cash',
    reference: 'Reference',
    amount: 'Amount',
    destinationBalance: 'Management balance after',
    recordedBy: 'Recorded by',
    date: 'Date',
    noWithdrawals: 'No withdrawals have been recorded.',
    noSites: 'There are no active store treasuries.',
    noCount: 'Treasury balances could not be loaded.',
    retry: 'Try again',
    full: 'Withdraw full balance',
    partial: 'Partial withdrawal (leave cash)',
    dialogPrefix: 'Withdraw from',
    calculated: 'Current calculated balance',
    withdrawAmount: 'Cash received',
    partialAmount: 'Withdrawal amount',
    note: 'Note (optional)',
    countSummary: 'Record a cash count (optional)',
    actualCash: 'Physical cash before withdrawal',
    countHint: 'The count is saved as a separate audit record. The withdrawal does not reconcile a variance.',
    remaining: 'Book balance after withdrawal',
    discrepancy: 'The count difference remains visible in the book balance. This action does not reconcile it.',
    countAboveBalance: 'The physical count is above the book balance. Choose a partial withdrawal up to the available book balance, or resolve the difference through its supported flow.',
    countSaved: 'The count is saved as a separate audit record. Withdrawal retries use this record without duplicating it.',
    countOnlySuccess: 'Cash count recorded. No withdrawal was made.',
    countStale: 'The book balance changed. Your entered count is retained; review the balance and confirm the count again.',
    withdrawalStale: 'The count is saved as an audit record, but the book balance changed before withdrawal. Review the balance and recount before a new withdrawal.',
    countSavedFailure: 'The count is saved as an audit record. The withdrawal did not finish; retry to continue using the same count.',
    recordCount: 'Record count only',
    partialCountError: 'The withdrawal amount exceeds the cash counted.',
    noPositiveCash: 'There is no positive cash amount to withdraw.',
    amountExceeds: 'The amount exceeds the available balance.',
    cancel: 'Cancel',
    confirm: 'I received the amount shown',
    saving: 'Saving withdrawal…',
    success: 'Withdrawal recorded. Both treasury balances are updated.',
    stale: 'The treasury balance changed. Refresh, review the amount, and confirm again.',
    requestError: 'The withdrawal could not be recorded. Review the details and try again.',
    currency: '$',
    ledgerTitle: 'Management treasury movements',
  },
};

function cents(value) {
  const amount = Number(value);
  return Number.isFinite(amount) ? Math.round(amount * 100) : 0;
}

function money(value, currency) {
  const valueCents = cents(value);
  const whole = Math.trunc(Math.abs(valueCents) / 100);
  const fraction = String(Math.abs(valueCents) % 100).padStart(2, '0');
  const prefix = valueCents < 0 ? '-' : '';
  return `${prefix}${whole}.${fraction} ${currency}`;
}

function decimal(centsValue) {
  const prefix = centsValue < 0 ? '-' : '';
  const absolute = Math.abs(centsValue);
  return `${prefix}${Math.trunc(absolute / 100)}.${String(absolute % 100).padStart(2, '0')}`;
}

function newIdempotencyKey() {
  return globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

export default function TreasuryManagementPage() {
  const { preferences } = useAuthPreferences();
  const english = preferences.language === 'en';
  const copy = COPY[english ? 'en' : 'ar'];
  const [tab, setTab] = useState('sites');
  const [data, setData] = useState(null);
  const [loadState, setLoadState] = useState('loading');
  const [loadRevision, setLoadRevision] = useState(0);
  const [selectedSite, setSelectedSite] = useState(null);
  const [mode, setMode] = useState('full');
  const [partialAmount, setPartialAmount] = useState('');
  const [actualAmount, setActualAmount] = useState('');
  const [savedCount, setSavedCount] = useState(null);
  const [note, setNote] = useState('');
  const [saveState, setSaveState] = useState({ loading: false, error: '', success: '' });
  const idempotencyKeys = useRef({ count: newIdempotencyKey(), withdrawal: newIdempotencyKey() });
  const currency = copy.currency;

  useEffect(() => {
    const body = document.body;
    const previous = body.dataset.adminTheme;
    body.dataset.adminTheme = preferences.theme;
    return () => {
      if (previous === undefined) delete body.dataset.adminTheme;
      else body.dataset.adminTheme = previous;
    };
  }, [preferences.theme]);

  useEffect(() => {
    const controller = new AbortController();
    fetchManagementTreasury({ signal: controller.signal }).then((result) => {
      if (!controller.signal.aborted) {
        setData(result);
        setLoadState('ready');
      }
    }).catch((error) => {
      if (!controller.signal.aborted) {
        console.error('TreasuryManagementPage: failed to load management treasury', { status: error?.status, message: error?.message });
        setLoadState('error');
      }
    });
    return () => controller.abort();
  }, [loadRevision]);

  const sites = data?.sites || [];
  const totalSitesBalance = sites.reduce((sum, site) => sum + cents(site.balance), 0) / 100;
  const expectedCents = cents(selectedSite?.balance);
  const countIsProvided = actualAmount.trim() !== '';
  const countCents = countIsProvided ? cents(actualAmount) : null;
  const partialCents = partialAmount.trim() === '' ? 0 : cents(partialAmount);
  const withdrawalCents = mode === 'full'
    ? (countCents === null ? expectedCents : countCents)
    : partialCents;
  const remainingCents = expectedCents - withdrawalCents;
  const countBelowWithdrawal = mode === 'partial' && countCents !== null && partialCents > countCents;
  const countAboveLedger = mode === 'full' && countCents !== null && countCents > expectedCents;
  const countOnly = countIsProvided && countCents === 0;
  const amountInvalid = !countOnly && (withdrawalCents <= 0 || withdrawalCents > expectedCents || countBelowWithdrawal || countAboveLedger);

  const openWithdrawal = (site) => {
    setSelectedSite(site);
    setMode('full');
    setPartialAmount('');
    setActualAmount('');
    setSavedCount(null);
    setNote('');
    setSaveState({ loading: false, error: '', success: '' });
    idempotencyKeys.current = { count: newIdempotencyKey(), withdrawal: newIdempotencyKey() };
  };

  const closeWithdrawal = () => {
    if (saveState.loading) return;
    setSelectedSite(null);
  };

  const refresh = () => {
    setLoadState('loading');
    setLoadRevision((value) => value + 1);
  };

  const submitWithdrawal = async (event) => {
    event.preventDefault();
    if (!selectedSite || (!countOnly && amountInvalid) || saveState.loading) return;
    setSaveState({ loading: true, error: '', success: '' });
    let countForWithdrawal = savedCount;
    try {
      if (countIsProvided && !countForWithdrawal) {
        const result = await createTreasuryCashCount({
          store_id: selectedSite.store.id,
          actual_amount: decimal(countCents),
          expected_balance: selectedSite.balance,
          idempotency_key: idempotencyKeys.current.count,
        });
        countForWithdrawal = result.count;
        setSavedCount(result.count);
      }

      if (countOnly) {
        setSaveState({ loading: false, error: '', success: copy.countOnlySuccess });
        setSelectedSite(null);
        refresh();
        return;
      }

      await createTreasuryWithdrawal({
        store_id: selectedSite.store.id,
        mode,
        expected_balance: selectedSite.balance,
        idempotency_key: idempotencyKeys.current.withdrawal,
        ...(mode === 'partial' ? { amount: decimal(partialCents) } : {}),
        ...(countForWithdrawal ? { cash_count_id: countForWithdrawal.id } : {}),
        ...(note.trim() ? { note: note.trim() } : {}),
      });
      setSaveState({ loading: false, error: '', success: copy.success });
      setSelectedSite(null);
      refresh();
    } catch (error) {
      console.error('TreasuryManagementPage.submitWithdrawal: failed to record withdrawal', { status: error?.status, message: error?.message });
      const conflict = error instanceof ApiError && error.status === 409;
      let errorMessage = conflict
        ? (countForWithdrawal ? copy.withdrawalStale : copy.countStale)
        : describeApiError(error, copy.requestError);

      if (conflict) {
        try {
          const refreshed = await fetchManagementTreasury();
          setData(refreshed);
          const refreshedSite = refreshed.sites.find((site) => site.store.id === selectedSite.store.id);
          if (refreshedSite) setSelectedSite(refreshedSite);
        } catch (refreshError) {
          console.error('TreasuryManagementPage.submitWithdrawal: failed to refresh after conflict', { status: refreshError?.status, message: refreshError?.message });
        }
        setSavedCount(null);
        idempotencyKeys.current = { count: newIdempotencyKey(), withdrawal: newIdempotencyKey() };
      } else if (countForWithdrawal) {
        errorMessage = `${copy.countSavedFailure} ${errorMessage}`;
      }

      setSaveState({ loading: false, error: errorMessage, success: '' });
    }
  };

  return (
    <div className={styles.page} lang={english ? 'en' : 'ar'} dir={english ? 'ltr' : 'rtl'}>
      <header className={styles.header}>
        <div className={styles.titleGroup}>
          <span className={styles.headerIcon}><WalletCards size={22} aria-hidden="true" /></span>
          <div><h1>{copy.title}</h1><p>{copy.intro}</p></div>
        </div>
        <Button variant="outline" icon={RefreshCw} onClick={refresh}>{copy.retry}</Button>
      </header>

      <section className={styles.summary} aria-label={copy.title}>
        <article className={styles.managementBalance}>
          <span>{copy.managementBalance}</span>
          <strong>{data ? money(data.management.balance, currency) : '—'}</strong>
        </article>
        <article className={styles.siteBalance}>
          <span>{copy.sitesBalance}</span>
          <strong>{data ? money(totalSitesBalance, currency) : '—'}</strong>
        </article>
      </section>

      <nav className={styles.tabs} role="tablist" aria-label={copy.title}>
        <button id="treasury-sites-tab" type="button" role="tab" aria-selected={tab === 'sites'} aria-controls="treasury-sites-panel" tabIndex={tab === 'sites' ? 0 : -1} onClick={() => setTab('sites')} onKeyDown={(event) => { if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') { setTab('ledger'); document.getElementById('management-ledger-tab')?.focus(); } }}>{copy.sitesTab(sites.length)}</button>
        <button id="management-ledger-tab" type="button" role="tab" aria-selected={tab === 'ledger'} aria-controls="management-ledger-panel" tabIndex={tab === 'ledger' ? 0 : -1} onClick={() => setTab('ledger')} onKeyDown={(event) => { if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') { setTab('sites'); document.getElementById('treasury-sites-tab')?.focus(); } }}>{copy.ledgerTab}</button>
      </nav>

      {saveState.success ? <p className={styles.success} role="status">{saveState.success}</p> : null}
      {loadState === 'loading' ? <p className={styles.loading} role="status">{english ? 'Loading treasury balances…' : 'جارٍ تحميل أرصدة الخزائن…'}</p> : null}
      {loadState === 'error' ? <p className={styles.error} role="alert"><AlertTriangle size={18} aria-hidden="true" />{copy.noCount}<button type="button" onClick={refresh}>{copy.retry}</button></p> : null}

      {loadState === 'ready' && tab === 'sites' ? <section id="treasury-sites-panel" role="tabpanel" aria-labelledby="treasury-sites-tab" className={styles.tableSection}>
        <h2>{copy.sitesTab(sites.length)}</h2>
        {sites.length ? <div className={styles.tableWrap}>
          <table className={styles.table}>
            <thead><tr><th scope="col">{copy.store}</th><th scope="col">{copy.cashKind}</th><th scope="col">{copy.balance}</th><th scope="col">{copy.action}</th></tr></thead>
            <tbody>{sites.map((site) => <tr key={site.store.id}>
              <th scope="row">{site.store.name}</th>
              <td>{site.store.cash_type === 'cod' ? copy.onlineCash : copy.branchCash}</td>
              <td className={styles.number}>{money(site.balance, currency)}</td>
              <td><Button size="sm" variant="outline" icon={ArrowDownToLine} onClick={() => openWithdrawal(site)} disabled={cents(site.balance) <= 0}>{copy.withdraw}</Button></td>
            </tr>)}</tbody>
          </table>
        </div> : <p className={styles.empty}>{copy.noSites}</p>}
      </section> : null}

      {loadState === 'ready' && tab === 'ledger' ? <section id="management-ledger-panel" role="tabpanel" aria-labelledby="management-ledger-tab" className={styles.tableSection}>
        <h2>{copy.ledgerTitle}</h2>
        {data.withdrawals?.length ? <div className={styles.tableWrap}>
          <table className={styles.table}>
            <thead><tr><th scope="col">{copy.reference}</th><th scope="col">{copy.store}</th><th scope="col">{copy.amount}</th><th scope="col">{copy.destinationBalance}</th><th scope="col">{copy.recordedBy}</th><th scope="col">{copy.date}</th></tr></thead>
            <tbody>{data.withdrawals.map((withdrawal) => <tr key={withdrawal.id}>
              <th scope="row"><bdi>{withdrawal.reference}</bdi></th>
              <td>{withdrawal.source_store?.name || '—'}</td>
              <td className={styles.number}>{money(withdrawal.amount, currency)}</td>
              <td className={styles.number}>{money(withdrawal.management_balance_after, currency)}</td>
              <td>{withdrawal.withdrawn_by || '—'}</td>
              <td><time dateTime={withdrawal.posted_at}>{new Intl.DateTimeFormat(english ? 'en-US' : 'en-GB', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(withdrawal.posted_at))}</time></td>
            </tr>)}</tbody>
          </table>
        </div> : <p className={styles.empty}>{copy.noWithdrawals}</p>}
      </section> : null}

      <Modal
        isOpen={Boolean(selectedSite)}
        onClose={closeWithdrawal}
        title={selectedSite ? `${copy.dialogPrefix} ${selectedSite.store.name}` : ''}
        closeLabel={english ? 'Close' : 'إغلاق'}
        theme={preferences.theme}
        size="md"
        closeOnBackdrop={!saveState.loading}
        footer={(
          <>
            <Button variant="ghost" onClick={closeWithdrawal} disabled={saveState.loading}>{copy.cancel}</Button>
            <Button type="submit" form="treasury-withdrawal-form" loading={saveState.loading} disabled={!countOnly && amountInvalid}>{countOnly ? copy.recordCount : copy.confirm}</Button>
          </>
        )}
      >
        {selectedSite ? <form id="treasury-withdrawal-form" className={styles.withdrawalForm} onSubmit={submitWithdrawal}>
          <p className={styles.currentBalance}><span>{copy.calculated}</span><strong>{money(selectedSite.balance, currency)}</strong></p>
          <fieldset className={styles.modeOptions}>
            <legend>{english ? 'Withdrawal amount' : 'مقدار السحب'}</legend>
            <label className={`${styles.modeCard} ${mode === 'full' ? styles.selectedMode : ''}`}>
              <input type="radio" name="withdrawal-mode" value="full" checked={mode === 'full'} onChange={() => { setMode('full'); idempotencyKeys.current.withdrawal = newIdempotencyKey(); }} />
              <span><strong>{copy.full}</strong><small>{money(selectedSite.balance, currency)}</small></span>
            </label>
            <label className={`${styles.modeCard} ${mode === 'partial' ? styles.selectedMode : ''}`}>
              <input type="radio" name="withdrawal-mode" value="partial" checked={mode === 'partial'} onChange={() => { setMode('partial'); idempotencyKeys.current.withdrawal = newIdempotencyKey(); }} />
              <span><strong>{copy.partial}</strong><small>{english ? 'Set an amount and leave a cash balance' : 'حدّد مبلغاً واترك عهدة في الصندوق'}</small></span>
            </label>
          </fieldset>

          {mode === 'partial' ? <label className={styles.field}>
            <span>{copy.partialAmount}</span>
            <input aria-label={copy.partialAmount} lang="en" dir="ltr" type="number" min="0.01" max={selectedSite.balance} step="0.01" inputMode="decimal" value={partialAmount} onChange={(event) => { setPartialAmount(event.target.value); idempotencyKeys.current.withdrawal = newIdempotencyKey(); }} />
          </label> : null}

          <details className={styles.countDetails}>
            <summary>{copy.countSummary}</summary>
            <label className={styles.field}>
              <span>{copy.actualCash}</span>
              <input aria-label={copy.actualCash} lang="en" dir="ltr" type="number" min="0" step="0.01" inputMode="decimal" value={actualAmount} disabled={Boolean(savedCount)} onChange={(event) => { setActualAmount(event.target.value); idempotencyKeys.current.count = newIdempotencyKey(); }} />
            </label>
            <p>{savedCount ? copy.countSaved : copy.countHint}</p>
          </details>

          <label className={styles.field}>
            <span>{copy.note}</span>
            <textarea aria-label={copy.note} maxLength={500} rows={1} value={note} onChange={(event) => { setNote(event.target.value); idempotencyKeys.current.withdrawal = newIdempotencyKey(); }} />
          </label>

          <dl className={styles.preview}>
            <div><dt>{copy.withdrawAmount}</dt><dd>{money(withdrawalCents / 100, currency)}</dd></div>
            <div><dt>{copy.remaining}</dt><dd>{money(remainingCents / 100, currency)}</dd></div>
          </dl>
          {countCents !== null && countCents !== expectedCents ? <p className={styles.discrepancy} role="note">{copy.discrepancy}</p> : null}
          {countAboveLedger ? <p className={styles.validation} role="alert">{copy.countAboveBalance}</p> : null}
          {countBelowWithdrawal ? <p className={styles.validation} role="alert">{copy.partialCountError}</p> : null}
          {withdrawalCents <= 0 ? <p className={styles.validation} role="alert">{copy.noPositiveCash}</p> : null}
          {withdrawalCents > expectedCents ? <p className={styles.validation} role="alert">{copy.amountExceeds}</p> : null}
          {saveState.error ? <p className={styles.validation} role="alert">{saveState.error}</p> : null}
        </form> : null}
      </Modal>
    </div>
  );
}

import { useEffect, useRef, useState } from 'react';
import { storeDisplayName } from '../../../../shared/storeDisplayName.mjs';
import {
  AlertTriangle,
  ArrowDownToLine,
  ArrowUpFromLine,
  ChevronDown,
  ChevronUp,
  Eye,
  PlusCircle,
  RefreshCw,
  Scale,
  Send,
  Undo2,
  WalletCards,
  X,
} from 'lucide-react';
import { fetchDashboard, fetchManagementTreasury } from '../../api/adminApi.js';
import Button from '../../components/ui/Button.jsx';
import { useAuthPreferences } from '../../../../shared/authPreferencesContext.js';
import { SiteAuditDialog } from '../../../../shared/DailyWorkbench.jsx';
import { treasuryMovementLabel } from '../../../../shared/treasuryMovementLabels.mjs';
import { CountStatusPill, ReverseMovementDialog, TypePill, VarianceAdjustmentDialog } from './TreasuryCorrections.jsx';
import { ManagementOperationDialog, WithdrawalDialog } from './TreasuryDialogs.jsx';
import { adjustmentReversalTarget, CORRECTION_COPY, hasOpenVariance, movementNote, reversalTarget } from './treasuryCorrectionsModel.js';
import { SPENDING_CATEGORIES, TREASURY_COPY } from './treasuryCopy.js';
import { cents, formatDateTime, money } from './treasuryMoney.js';
import styles from './TreasuryManagement.module.css';
import { useAdminTreasuryTheme } from './useAdminTreasuryTheme.js';

const TAB_IDS = ['sites', 'ledger', 'summary'];
const TAB_ELEMENT_IDS = { sites: 'treasury-sites-tab', ledger: 'management-ledger-tab', summary: 'spending-summary-tab' };
const AUDIT_ICONS = { ArrowDownToLine, ChevronDown, ChevronUp, Send, Undo2, X };
const CLOSED_STATEMENT = { siteId: null, status: 'idle', sites: [], businessDate: '' };

export default function TreasuryManagementPage({ navigationOptions = {} }) {
  const { preferences } = useAuthPreferences();
  const english = preferences.language === 'en';
  const lang = english ? 'en' : 'ar';
  const copy = TREASURY_COPY[lang];
  const correctionCopy = CORRECTION_COPY[lang];
  const [tab, setTab] = useState(() => (TAB_IDS.includes(navigationOptions.tab) ? navigationOptions.tab : 'sites'));
  const [data, setData] = useState(null);
  const [loadState, setLoadState] = useState('loading');
  const [loadRevision, setLoadRevision] = useState(0);
  const [successMessage, setSuccessMessage] = useState('');
  const [withdrawRequest, setWithdrawRequest] = useState(null);
  const [operationRequest, setOperationRequest] = useState(null);
  const [reverseTarget, setReverseTarget] = useState(null);
  const [adjustSite, setAdjustSite] = useState(null);
  // The «كشف» popup: idle, loading, ready or error for one site (#243).
  const [statement, setStatement] = useState(CLOSED_STATEMENT);
  const statementRequest = useRef(null);
  const currency = copy.currency;

  useAdminTreasuryTheme(preferences.theme);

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

  // The statement popup is the home workbench's site audit popup, fed by the same dashboard payload. Each «كشف»
  // click loads it afresh, so a click after a failure tries again (#243).
  useEffect(() => () => statementRequest.current?.abort(), []);

  const openStatement = async (siteId) => {
    statementRequest.current?.abort();
    const controller = new AbortController();
    statementRequest.current = controller;
    setStatement({ ...CLOSED_STATEMENT, siteId, status: 'loading' });
    try {
      const result = await fetchDashboard({ signal: controller.signal });
      if (controller.signal.aborted) return;
      const workbench = result?.workbench || {};
      setStatement({ siteId, status: 'ready', sites: workbench.sites || [], businessDate: workbench.business_date || result?.business_date || '' });
    } catch (error) {
      if (controller.signal.aborted) return;
      console.error('TreasuryManagementPage.openStatement: failed to load the store audit statement', { storeId: siteId, status: error?.status });
      setStatement({ ...CLOSED_STATEMENT, siteId, status: 'error' });
    }
  };

  const closeStatement = () => {
    statementRequest.current?.abort();
    setStatement(CLOSED_STATEMENT);
  };

  const sites = data?.sites || [];
  const managementBalance = data?.management?.balance ?? '0.00';
  const ledgerMovements = data?.movements ?? (data?.withdrawals || []).map((withdrawal) => ({
    ...withdrawal,
    type: 'treasury_withdrawal',
    amount: withdrawal.amount,
    signed_amount: withdrawal.amount,
    balance_after: withdrawal.management_balance_after,
    store: withdrawal.source_store,
    recorded_by: withdrawal.withdrawn_by,
  }));
  const spendingSummary = data?.spending_summary || { by_category: {}, total: '0.00' };
  const totalSitesBalance = sites.reduce((sum, site) => sum + cents(site.balance), 0) / 100;
  const siteById = (storeId) => sites.find((site) => site.store.id === storeId) ?? null;

  const refresh = () => {
    setLoadState('loading');
    setLoadRevision((value) => value + 1);
  };

  const posted = (message) => {
    setSuccessMessage(message);
    refresh();
  };

  const reloadAfterConflict = async () => {
    try {
      const refreshed = await fetchManagementTreasury();
      setData(refreshed);
      setLoadState('ready');
      setAdjustSite((current) => current ? refreshed.sites.find((site) => site.store.id === current.store.id) ?? current : current);
    } catch (error) {
      console.error('TreasuryManagementPage.reloadAfterConflict: failed to refresh balances', { status: error?.status, message: error?.message });
    }
  };

  const finishCorrection = (message) => {
    setReverseTarget(null);
    setAdjustSite(null);
    posted(message);
  };

  const openWithdrawal = (site) => {
    setSuccessMessage('');
    setWithdrawRequest({ id: Date.now(), site });
  };

  const openOperation = (type) => {
    setSuccessMessage('');
    setOperationRequest({ id: Date.now(), type, site: null });
  };

  const handleTabKeyDown = (event) => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    const currentIndex = TAB_IDS.indexOf(tab);
    const movesForward = english ? event.key === 'ArrowRight' : event.key === 'ArrowLeft';
    const next = TAB_IDS[(currentIndex + (movesForward ? 1 : -1) + TAB_IDS.length) % TAB_IDS.length];
    setTab(next);
    document.getElementById(TAB_ELEMENT_IDS[next])?.focus();
  };

  const ledgerLabel = (movement) => {
    if (movement.type === 'movement_reversal') return <TypePill type="movement_reversal" english={english} />;
    if (movement.type === 'management_treasury_spending') return copy.categories[movement.category];
    return treasuryMovementLabel(movement.type, lang);
  };

  return (
    <div className={styles.page} lang={lang} dir={english ? 'ltr' : 'rtl'}>
      <header className={styles.header}>
        <div className={styles.titleGroup}>
          <span className={styles.headerIcon}><WalletCards size={22} aria-hidden="true" /></span>
          <div><h1>{copy.title}</h1><p>{copy.intro}</p></div>
        </div>
        <div className={styles.headerActions}>
          <Button variant="ghost" icon={RefreshCw} onClick={refresh}>{copy.retry}</Button>
        </div>
      </header>

      <section className={styles.summary} aria-label={copy.title}>
        <div className={styles.summaryBalances}>
          <article className={styles.managementBalance}>
            <span>{copy.managementBalance}</span>
            <strong>{data ? money(data.management.balance, currency) : '—'}</strong>
            <small>{copy.managementBalanceHint}</small>
          </article>
          <article className={styles.siteBalance}>
            <span>{copy.sitesBalance(sites.length)}</span>
            <strong>{data ? money(totalSitesBalance, currency) : '—'}</strong>
            <small>{copy.sitesBalanceHint}</small>
          </article>
        </div>
        <div className={styles.summaryActions}>
          <Button icon={ArrowDownToLine} onClick={() => openWithdrawal(null)}>{copy.withdrawFromStore}</Button>
          <Button variant="outline" icon={ArrowUpFromLine} onClick={() => openOperation('spending')}>{copy.spendAction}</Button>
          <Button variant="outline" icon={Send} onClick={() => openOperation('funding')}>{copy.fundAction}</Button>
          <Button variant="outline" icon={PlusCircle} onClick={() => openOperation('deposit')}>{copy.depositAction}</Button>
        </div>
      </section>

      <nav className={styles.tabs} role="tablist" aria-label={copy.title}>
        <button id="treasury-sites-tab" type="button" role="tab" aria-selected={tab === 'sites'} aria-controls="treasury-sites-panel" tabIndex={tab === 'sites' ? 0 : -1} onClick={() => setTab('sites')} onKeyDown={handleTabKeyDown}>{copy.sitesTab(sites.length)}</button>
        <button id="management-ledger-tab" type="button" role="tab" aria-selected={tab === 'ledger'} aria-controls="management-ledger-panel" tabIndex={tab === 'ledger' ? 0 : -1} onClick={() => setTab('ledger')} onKeyDown={handleTabKeyDown}>{copy.ledgerTab}</button>
        <button id="spending-summary-tab" type="button" role="tab" aria-selected={tab === 'summary'} aria-controls="spending-summary-panel" tabIndex={tab === 'summary' ? 0 : -1} onClick={() => setTab('summary')} onKeyDown={handleTabKeyDown}>{copy.summaryTab}</button>
      </nav>

      {successMessage ? <p className={styles.success} role="status">{successMessage}</p> : null}
      {loadState === 'loading' ? <p className={styles.loading} role="status">{english ? 'Loading treasury balances…' : 'جارٍ تحميل أرصدة الخزائن…'}</p> : null}
      {loadState === 'error' ? <p className={styles.error} role="alert"><AlertTriangle size={18} aria-hidden="true" />{copy.noCount}<button type="button" onClick={refresh}>{copy.retry}</button></p> : null}
      {/* A load failure stays in place as a card like the page's others, with a retry (owner decisions 17.3, Q52). */}
      {statement.status === 'error' ? <section className={styles.loadFailure} role="alert">
        <AlertTriangle size={20} className={styles.loadFailureIcon} aria-hidden="true" />
        <p>
          {english
            ? <>The statement of <bdi>{storeDisplayName(siteById(statement.siteId)?.store, true) || 'the store'}</bdi> could not be loaded.</>
            : <>تعذّر تحميل كشف <bdi>{siteById(statement.siteId)?.store.name ?? 'المتجر'}</bdi>.</>}
        </p>
        <Button size="sm" variant="outline" icon={RefreshCw} onClick={() => openStatement(statement.siteId)}>{copy.retry}</Button>
      </section> : null}

      {loadState === 'ready' && tab === 'sites' ? <section id="treasury-sites-panel" role="tabpanel" aria-labelledby="treasury-sites-tab" className={styles.tableSection}>
        <h2>{copy.sitesTab(sites.length)}</h2>
        {sites.length ? <div className={styles.tableWrap}>
          <table className={styles.table}>
            <thead><tr><th scope="col">{copy.store}</th><th scope="col">{copy.cashKind}</th><th scope="col">{copy.balance}</th><th scope="col">{correctionCopy.countColumn}</th><th scope="col">{copy.action}</th></tr></thead>
            <tbody>{sites.map((site) => <tr key={site.store.id} data-testid={`treasury-site-${site.store.id}`}>
              <th scope="row"><bdi>{storeDisplayName(site.store, english)}</bdi></th>
              <td>{site.store.cash_type === 'cod' ? copy.onlineCash : copy.branchCash}</td>
              <td className={styles.number}>{money(site.balance, currency)}</td>
              <td><CountStatusPill site={site} copy={correctionCopy} currency={currency} /></td>
              <td><div className={styles.rowActions}>
                <Button size="sm" variant="outline" icon={ArrowDownToLine} onClick={() => openWithdrawal(site)} disabled={cents(site.balance) <= 0}>{copy.withdraw}</Button>
                <Button size="sm" variant="ghost" icon={Eye} loading={statement.status === 'loading' && statement.siteId === site.store.id} onClick={() => openStatement(site.store.id)}>{correctionCopy.statement}</Button>
                {hasOpenVariance(site) ? <Button size="sm" variant="outline" icon={Scale} onClick={() => setAdjustSite(site)}>{correctionCopy.adjustVariance}</Button> : null}
                {site.latest_count?.adjustment?.movement_id ? <Button size="sm" variant="outline" icon={Undo2} onClick={() => { setSuccessMessage(''); setReverseTarget(adjustmentReversalTarget(site)); }}>{correctionCopy.reverseAdjustment}</Button> : null}
              </div></td>
            </tr>)}</tbody>
          </table>
        </div> : <p className={styles.empty}>{copy.noSites}</p>}
      </section> : null}

      {loadState === 'ready' && tab === 'ledger' ? <section id="management-ledger-panel" role="tabpanel" aria-labelledby="management-ledger-tab" className={styles.tableSection}>
        <h2>{copy.ledgerTitle}</h2>
        {ledgerMovements.length ? <div className={styles.tableWrap}>
          <table className={styles.table}>
            <thead><tr><th scope="col">{copy.reference}</th><th scope="col">{copy.movement}</th><th scope="col">{copy.store}</th><th scope="col">{copy.amount}</th><th scope="col">{copy.destinationBalance}</th><th scope="col">{copy.recordedBy}</th><th scope="col">{copy.noteColumn}</th><th scope="col">{copy.date}</th><th scope="col">{copy.action}</th></tr></thead>
            <tbody>{ledgerMovements.map((movement) => <tr key={`${movement.type}-${movement.id}`} data-testid={`ledger-row-${movement.reference}`}>
              <th scope="row"><bdi dir="ltr">{movement.reference}</bdi></th>
              <td>{ledgerLabel(movement)}
                {movement.reversed_by ? <> <span className={`${styles.pill} ${styles.pillNeutral}`}>{correctionCopy.reversedLabel} (<bdi>{movement.reversed_by}</bdi>)</span></> : null}</td>
              <td><bdi>{storeDisplayName(movement.store ?? movement.source_store, english) || '—'}</bdi></td>
              <td className={styles.number}>{money(movement.signed_amount ?? movement.amount, currency)}</td>
              <td className={styles.number}>{money(movement.balance_after ?? movement.management_balance_after, currency)}</td>
              <td><bdi>{movement.recorded_by || movement.withdrawn_by || '—'}</bdi></td>
              <td dir={movement.reverses_reference || movement.type === 'movement_reversal' ? undefined : 'auto'}>{movementNote(movement, english)}</td>
              <td><time dateTime={movement.posted_at}>{formatDateTime(movement.posted_at, english)}</time></td>
              <td>{movement.type !== 'movement_reversal' && !movement.reversed_by && movement.movement_id
                ? <button type="button" className={styles.reverseButton} onClick={() => setReverseTarget(reversalTarget(movement, 'management'))}><Undo2 size={12} aria-hidden="true" /><span>{correctionCopy.reverse}</span></button>
                : <span className={styles.mutedLabel}>{movement.reversed_by ? (english ? 'Reversed' : 'معكوسة') : movement.type === 'movement_reversal' ? correctionCopy.reversalEntry : '—'}</span>}</td>
            </tr>)}</tbody>
          </table>
        </div> : <p className={styles.empty}>{copy.noMovements}</p>}
      </section> : null}

      {loadState === 'ready' && tab === 'summary' ? <section id="spending-summary-panel" role="tabpanel" aria-labelledby="spending-summary-tab" className={styles.tableSection}>
        <h2>{copy.summaryTitle}</h2>
        <div className={styles.tableWrap}>
          <table className={styles.table}>
            <thead><tr><th scope="col">{copy.category}</th><th scope="col">{copy.amount}</th></tr></thead>
            <tbody>
              {SPENDING_CATEGORIES.map((category) => <tr key={category}>
                <th scope="row">{copy.categories[category]}</th>
                <td className={styles.number}>{money(spendingSummary.by_category?.[category] || '0.00', currency)}</td>
              </tr>)}
              <tr className={styles.totalRow}><th scope="row">{copy.total}</th><td className={styles.number}>{money(spendingSummary.total, currency)}</td></tr>
            </tbody>
          </table>
        </div>
        <p className={styles.summaryHint}>{copy.summaryHint}</p>
      </section> : null}

      <WithdrawalDialog
        key={withdrawRequest ? `withdraw-${withdrawRequest.id}` : 'withdraw-closed'}
        request={withdrawRequest}
        sites={sites}
        managementBalance={managementBalance}
        english={english}
        theme={preferences.theme}
        onClose={() => setWithdrawRequest(null)}
        onPosted={(message) => { setWithdrawRequest(null); posted(message); }}
        onDataRefreshed={setData}
      />
      <ManagementOperationDialog
        key={operationRequest ? `operation-${operationRequest.id}` : 'operation-closed'}
        request={operationRequest}
        sites={sites}
        managementBalance={managementBalance}
        english={english}
        theme={preferences.theme}
        onClose={() => setOperationRequest(null)}
        onPosted={(message) => { setOperationRequest(null); posted(message); }}
        onDataRefreshed={setData}
      />
      {statement.status === 'ready' ? <SiteAuditDialog
        icons={AUDIT_ICONS}
        sites={statement.sites}
        siteId={statement.siteId}
        businessDate={statement.businessDate}
        language={lang}
        theme={preferences.theme}
        onSwitchSite={(siteId) => setStatement((current) => ({ ...current, siteId }))}
        onClose={closeStatement}
        onWithdrawSite={(storeId) => { closeStatement(); openWithdrawal(siteById(storeId)); }}
        onReverseMovement={(movement, site) => {
          closeStatement();
          setReverseTarget(reversalTarget({ ...movement, store: { id: site.store_id, name: site.store_name } }, 'store'));
        }}
      /> : null}
      <VarianceAdjustmentDialog
        key={adjustSite ? `adjust-${adjustSite.store.id}-${adjustSite.latest_count?.id}` : 'adjust-closed'}
        site={adjustSite}
        english={english}
        theme={preferences.theme}
        onClose={() => setAdjustSite(null)}
        onPosted={finishCorrection}
        onConflict={reloadAfterConflict}
      />
      <ReverseMovementDialog
        key={reverseTarget ? `reverse-${reverseTarget.movementId}` : 'reverse-closed'}
        target={reverseTarget}
        sites={sites}
        managementBalance={managementBalance}
        english={english}
        theme={preferences.theme}
        onClose={() => setReverseTarget(null)}
        onPosted={finishCorrection}
        onConflict={reloadAfterConflict}
      />
    </div>
  );
}

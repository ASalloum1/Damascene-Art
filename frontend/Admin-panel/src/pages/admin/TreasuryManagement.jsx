import { useEffect, useRef, useState } from 'react';
import { isolateMoney } from '../../../../shared/inlineValue.jsx';
import { storeDisplayName } from '../../../../shared/storeDisplayName.mjs';
import { ArrowDownToLine, ArrowUpFromLine, Loader2, PlusCircle, Scale, Undo2 } from 'lucide-react';
import SendIcon from '../../../../shared/SendIcon.jsx';
import { describeApiError, fetchDashboard, fetchManagementTreasury } from '../../api/adminApi.js';
import Button from '../../components/ui/Button.jsx';
import { useAuthPreferences } from '../../../../shared/authPreferencesContext.js';
import LoadFailure from '../../../../shared/LoadFailure.jsx';
import { pressedRow } from '../../../../shared/pressedRow.mjs';
import TillPanel from '../../../../shared/treasury/TillPanel.jsx';
import Badge from '../../../../shared/ui/Badge.jsx';
import Hint from '../../../../shared/ui/Hint.jsx';
import f from '../../../../shared/ui/figures.module.css';
import { Pages } from '../../../../shared/ui/DataTable.jsx';
import t from '../../../../shared/ui/table.module.css';
import Tabs from '../../components/ui/Tabs.jsx';
import { treasuryMovementLabel } from '../../../../shared/treasuryMovementLabels.mjs';
import { ReverseMovementDialog, VarianceAdjustmentDialog } from './TreasuryCorrections.jsx';
import { ManagementOperationDialog } from './TreasuryDialogs.jsx';
import WithdrawalDialog from './WithdrawalDialog.jsx';
import { adjustmentReversalTarget, CORRECTION_COPY, hasOpenVariance, movementNote, reversalTarget, siteCount } from './treasuryCorrectionsModel.js';
import { SPENDING_CATEGORIES, TREASURY_COPY } from './treasuryCopy.js';
import { cents, formatDateTime, money, signedMoneyCents } from './treasuryMoney.js';
import styles from './TreasuryManagement.module.css';
import { useAdminTreasuryTheme } from './useAdminTreasuryTheme.js';
import PageHead from '../../../../shared/staffShell/PageHead.jsx';

const TABS = [
  { id: 'sites', label: 'sitesTab', panel: 'treasury-sites-panel' },
  { id: 'ledger', label: 'ledgerTab', panel: 'management-ledger-panel' },
  { id: 'summary', label: 'summaryTab', panel: 'spending-summary-panel' },
];
const panelId = (id) => TABS.find((tab) => tab.id === id).panel;
const CLOSED_STATEMENT = { siteId: null, status: 'idle', sites: [], businessDate: '' };

export default function TreasuryManagementPage({ navigationOptions, onFilterChange }) {
  const { preferences } = useAuthPreferences();
  const english = preferences.language === 'en';
  const lang = english ? 'en' : 'ar';
  const copy = TREASURY_COPY[lang];
  const correctionCopy = CORRECTION_COPY[lang];
  // An unknown tab in the address opens the first one.
  const tab = TABS.some(({ id }) => id === navigationOptions.tab) ? navigationOptions.tab : 'sites';
  const [data, setData] = useState(null);
  const [loadState, setLoadState] = useState('loading');
  const [loadError, setLoadError] = useState(null);
  // What to load: a page of the log beside the balances. Each request is a new object, so the same page loads again too.
  const [asked, setAsked] = useState({});
  const [successMessage, setSuccessMessage] = useState('');
  const [withdrawRequest, setWithdrawRequest] = useState(null);
  const [operationRequest, setOperationRequest] = useState(null);
  const [reverseTarget, setReverseTarget] = useState(null);
  const [adjustSite, setAdjustSite] = useState(null);
  // The open till: idle, loading, ready or error for one site (#243).
  const [statement, setStatement] = useState(CLOSED_STATEMENT);
  const statementRequest = useRef(null);

  useAdminTreasuryTheme(preferences.theme);

  useEffect(() => {
    const controller = new AbortController();
    fetchManagementTreasury({ query: asked, signal: controller.signal }).then((result) => {
      if (!controller.signal.aborted) {
        setData(result);
        setLoadError(null);
        setLoadState('ready');
      }
    }).catch((error) => {
      if (!controller.signal.aborted) {
        console.error('TreasuryManagementPage: failed to load management treasury', { status: error?.status, message: error?.message });
        setLoadError(error);
        // Another page of the log that does not come leaves the balances and the page before it in place.
        setLoadState((state) => (state === 'ready' ? state : 'error'));
      }
    });
    return () => controller.abort();
  }, [asked]);

  // The till's panel is the homes' own, fed by the same dashboard payload. Each press on a till loads it afresh, so a
  // press after a failure tries again (#243).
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
  const siteTotal = data ? sites.length : '—';
  const counts = sites.map((site) => siteCount(site, lang));
  const wrongCounts = counts.filter((count) => count.wrong).length;
  const missingCounts = counts.filter((count) => count.state === 'none').length;
  const managementBalance = data?.management.balance;
  const ledgerMovements = data?.movements ?? [];
  const ledgerPage = data?.movements_page;
  const spendingSummary = data?.spending_summary || { by_category: {}, total: '0.00' };
  const openTill = statement.status === 'ready' ? statement.sites.find((site) => site.store_id === statement.siteId) : null;
  // ‹ and › in the panel follow the table; the server lists the tills of a day in an order of its own.
  const tills = sites.map((site) => statement.sites.find((till) => till.store_id === site.store.id)).filter(Boolean);
  const siteById = (storeId) => sites.find((site) => site.store.id === storeId) ?? null;

  const refresh = () => {
    setLoadState('loading');
    setAsked({});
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

  const ledgerLabel = (movement) => {
    if (movement.type === 'management_treasury_spending') return copy.categories[movement.category];
    return treasuryMovementLabel(movement.type, lang);
  };

  return (
    <div className={styles.page} lang={lang} dir={english ? 'ltr' : 'rtl'}>
      <PageHead help={copy.intro} />

      {/* Where the cash is, whether it was counted, and what the management holds already. */}
      <section aria-label={copy.title}>
        <dl className={f.strip}>
          <div className={f.figure}>
            <dt>{copy.sitesBalance(siteTotal)} <Hint label={copy.aboutFigure}>{copy.sitesBalanceHint}</Hint></dt>
            <dd><bdi dir="ltr">{data?.sites_total == null ? '—' : money(data.sites_total)}</bdi></dd>
            {/* What is done with this cash stands under it. The forms start from the balances, so they wait for them. */}
            <dd className={f.actions}>
              <Button size="sm" icon={ArrowDownToLine} disabled={!data} onClick={() => openWithdrawal(null)}>{copy.withdrawFromStore}</Button>
              <Button size="sm" variant="outline" icon={SendIcon} disabled={!data} onClick={() => openOperation('funding')}>{copy.fundAction}</Button>
            </dd>
          </div>
          <div className={f.figure} data-quiet={wrongCounts === 0 || undefined}>
            <dt>{correctionCopy.wrongCounts}</dt>
            <dd>{data ? wrongCounts : '—'}</dd>
            {missingCounts ? <small>{correctionCopy.missingCounts(missingCounts)}</small> : null}
          </div>
          <div className={f.figure}>
            <dt>{copy.managementBalance} <Hint label={copy.aboutFigure}>{copy.managementBalanceHint}</Hint></dt>
            <dd><bdi dir="ltr">{data ? money(data.management.balance) : '—'}</bdi></dd>
            <dd className={f.actions}>
              <Button size="sm" variant="outline" icon={PlusCircle} disabled={!data} onClick={() => openOperation('deposit')}>{copy.depositAction}</Button>
              <Button size="sm" variant="outline" icon={ArrowUpFromLine} disabled={!data} onClick={() => openOperation('spending')}>{copy.spendAction}</Button>
            </dd>
          </div>
        </dl>
      </section>

      <Tabs
        tabs={TABS.map(({ id, label }) => ({ id, label: copy[label], count: id === 'sites' ? siteTotal : null }))}
        activeTab={tab}
        onChange={(id) => onFilterChange({ tab: id === 'sites' ? undefined : id })}
        panelId={panelId}
        tabId={(id) => `${panelId(id)}-tab`}
        label={copy.title}
      />

      {successMessage ? <p className={styles.success} role="status">{isolateMoney(successMessage)}</p> : null}
      {/* A load failure stays in place as a card like the page's others, with a retry (owner decisions 17.3, Q52). */}
      {statement.status === 'error' ? <LoadFailure
        compact
        title={english
          ? <>The statement of <bdi>{storeDisplayName(siteById(statement.siteId)?.store, true) || 'the store'}</bdi> could not be loaded</>
          : <>تعذّر تحميل كشف <bdi>{siteById(statement.siteId)?.store.name ?? 'المتجر'}</bdi></>}
        onRetry={() => openStatement(statement.siteId)}
      /> : null}

      <section id={panelId(tab)} role="tabpanel" aria-labelledby={`${panelId(tab)}-tab`} className={loadState === 'ready' ? `${t.card} ${tab === 'summary' ? styles.narrow : ''}` : undefined}>
        {loadState === 'loading' ? <p className={styles.loading} role="status">{english ? 'Loading treasury balances…' : 'جارٍ تحميل أرصدة الخزائن…'}</p> : null}
        {loadState === 'error' ? <LoadFailure title={copy.loadFailed} cause={describeApiError(loadError, undefined, lang)} onRetry={refresh} /> : null}
        {loadState === 'ready' && loadError ? <LoadFailure compact title={copy.loadFailed} cause={describeApiError(loadError, undefined, lang)} onRetry={() => setAsked((before) => ({ ...before }))} /> : null}

        {loadState === 'ready' && tab === 'sites' ? (sites.length ? <div className={t.scroll}>
          <table className={`${t.table} ${t.sticky} ${t.opens} ${styles.sites}`} data-num="2 3">
            <thead><tr>
              <th scope="col">{copy.store}</th>
              <th scope="col">{copy.balance}</th>
              <th scope="col">{correctionCopy.countedCash}</th>
              <th scope="col">{correctionCopy.lastCount}</th>
              <th scope="col">{correctionCopy.difference}</th>
              <th scope="col"><span className="visually-hidden">{copy.action}</span></th>
            </tr></thead>
            <tbody>{sites.map((site, index) => {
              const id = site.store.id;
              const count = counts[index];
              const opening = statement.status === 'loading' && statement.siteId === id;
              return <tr key={id} data-testid={`treasury-site-${id}`} data-selected={statement.siteId === id && statement.status !== 'error' ? true : undefined}
                onClick={(event) => { if (pressedRow(event)) openStatement(id); }}>
                <th scope="row">
                  <button type="button" className={t.open} data-till={id} aria-busy={opening} onClick={() => openStatement(id)}><bdi>{storeDisplayName(site.store, english)}</bdi></button>
                  {opening ? <Loader2 size={14} className={styles.opening} aria-hidden="true" /> : null}
                  {site.store.cash_type === 'cod' ? <small className={styles.kind}>{copy.onlineCash}</small> : null}
                </th>
                <td><strong className={styles.balance}><bdi dir="ltr">{money(site.balance)}</bdi></strong></td>
                <td>
                  <bdi dir="ltr">{count.counted == null ? '—' : money(count.counted)}</bdi>
                  {count.expected ? <small className={styles.kind}>{correctionCopy.expectedThen} <bdi dir="ltr">{money(count.expected)}</bdi></small> : null}
                </td>
                <td>{count.at ? <time dateTime={count.at}>{formatDateTime(count.at, english)}</time> : <span className={styles.none}>—</span>}</td>
                <td><Badge variant={count.badge} text={count.closedBy ? <>{correctionCopy.closedLabel} · <bdi dir="ltr">{count.closedBy}</bdi></> : isolateMoney(count.label)} /></td>
                <td className={t.edge}><span className={t.actions}>
                  {hasOpenVariance(site) ? <Button size="sm" variant="outline" icon={Scale} onClick={() => setAdjustSite(site)}>{correctionCopy.adjustVariance}</Button> : null}
                  {site.latest_count?.adjustment?.movement_id ? <Button size="sm" variant="ghost" icon={Undo2} onClick={() => { setSuccessMessage(''); setReverseTarget(adjustmentReversalTarget(site)); }}>{correctionCopy.reverseAdjustment}</Button> : null}
                  <Button size="sm" variant="outline" icon={ArrowDownToLine} onClick={() => openWithdrawal(site)} disabled={cents(site.balance) <= 0}>{copy.withdraw}</Button>
                </span></td>
              </tr>;
            })}</tbody>
          </table>
        </div> : <p className={styles.empty}>{copy.noSites}</p>) : null}

        {loadState === 'ready' && tab === 'ledger' ? (ledgerMovements.length ? <div className={t.scroll}>
          <table className={`${t.table} ${t.sticky} ${styles.ledger}`} data-num="6 7">
            <thead><tr>
              <th scope="col">{copy.date}</th>
              <th scope="col">{copy.movement}</th>
              <th scope="col">{copy.store}</th>
              <th scope="col">{copy.noteColumn}</th>
              <th scope="col">{copy.recordedBy}</th>
              <th scope="col">{copy.amount}</th>
              <th scope="col">{copy.balanceAfter}</th>
              <th scope="col"><span className="visually-hidden">{copy.action}</span></th>
            </tr></thead>
            <tbody>{ledgerMovements.map((movement) => {
              const signed = cents(movement.signed_amount);
              return <tr key={`${movement.type}-${movement.id}`} data-testid={`ledger-row-${movement.reference}`}>
                <td className={styles.when}><time dateTime={movement.posted_at}>{formatDateTime(movement.posted_at, english)}</time></td>
                <th scope="row">
                  <span className={styles.what}>
                    {ledgerLabel(movement)}
                    {movement.type === 'movement_reversal' ? <Badge text={correctionCopy.reversalEntry} /> : null}
                    {movement.reversed_by ? <Badge text={<>{correctionCopy.reversedLabel} (<bdi dir="ltr">{movement.reversed_by}</bdi>)</>} /> : null}
                  </span>
                  <small className={styles.kind}><bdi dir="ltr">{movement.reference}</bdi></small>
                </th>
                <td className={styles.name}><bdi>{storeDisplayName(movement.store, english) || '—'}</bdi></td>
                <td className={styles.why} dir={!movement.note || movement.type === 'movement_reversal' ? undefined : 'auto'}>{movementNote(movement, english)}</td>
                <td className={styles.name}><bdi>{movement.recorded_by || '—'}</bdi></td>
                <td><bdi dir="ltr" className={signed < 0 ? styles.amountOut : styles.amountIn}>{signedMoneyCents(signed)}</bdi></td>
                <td><bdi dir="ltr">{money(movement.balance_after)}</bdi></td>
                <td className={t.edge}>{movement.type !== 'movement_reversal' && !movement.reversed_by && movement.movement_id
                  ? <Button size="sm" variant="ghost" icon={Undo2} onClick={() => setReverseTarget(reversalTarget(movement, 'management'))}>{correctionCopy.reverse}</Button>
                  : null}</td>
              </tr>;
            })}</tbody>
          </table>
        </div> : <p className={styles.empty}>{copy.noMovements}</p>) : null}
        {loadState === 'ready' && tab === 'ledger' && ledgerPage?.total ? <Pages
          page={ledgerPage.page} pageSize={ledgerPage.per_page} total={ledgerPage.total} english={english}
          onPageChange={(page) => setAsked({ page, per_page: ledgerPage.per_page })}
          onPageSizeChange={(size) => setAsked({ per_page: size })}
        /> : null}

        {loadState === 'ready' && tab === 'summary' ? <>
          <table className={t.table} data-num="2">
            <caption className="visually-hidden">{copy.summaryTitle}</caption>
            <thead><tr><th scope="col">{copy.category}</th><th scope="col">{copy.amount}</th></tr></thead>
            <tbody>
              {SPENDING_CATEGORIES.map((category) => <tr key={category}>
                <th scope="row">{copy.categories[category]}</th>
                <td><bdi dir="ltr">{money(spendingSummary.by_category?.[category] || '0.00')}</bdi></td>
              </tr>)}
            </tbody>
            <tfoot><tr><th scope="row">{copy.total}</th><td><bdi dir="ltr">{money(spendingSummary.total)}</bdi></td></tr></tfoot>
          </table>
          <p className={t.foot}>{copy.summaryHint}</p>
        </> : null}
      </section>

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
      {openTill ? <TillPanel
        site={openTill}
        sites={tills}
        lang={lang}
        theme={preferences.theme}
        businessDate={statement.businessDate}
        onSelect={(siteId) => setStatement((current) => ({ ...current, siteId }))}
        onClose={closeStatement}
        onWithdraw={(storeId) => { closeStatement(); openWithdrawal(siteById(storeId)); }}
        onReverse={(movement, site) => {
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

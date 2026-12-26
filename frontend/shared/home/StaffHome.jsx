import { useMemo, useState } from 'react';
import { formatMoney, formatNum, toCents } from '../dailyWorkbenchHelpers.mjs';
import { isolateMoney } from '../inlineValue.jsx';
import LoadFailure from '../LoadFailure.jsx';
import { branchDueCents } from '../reports/receivablesModel.js';
import PageHead from '../staffShell/PageHead.jsx';
import { timeText } from '../staffDateTime.mjs';
import t from '../ui/table.module.css';
import Button from '../ui/Button.jsx';
import { HomePopups } from '../WorkbenchPopups.jsx';
import { HomeContext } from './homeContext.js';
import HomeSkeleton from './HomeSkeleton.jsx';
import { countedRight, workGroups } from './homeModel.mjs';
import ManagementCash from './ManagementCash.jsx';
import { BranchDues, CardHead, Cents, CountState, FigureLink, OwedToBranch, TillButtons, TillLines } from './Money.jsx';
import SalesPace from './SalesPace.jsx';
import StoresTable from './StoresTable.jsx';
import { useHomeWork } from './useHomeWork.js';
import { editedWork, KindFilter, useWorkRows, Verdict, WorkGroup } from './WorkList.jsx';
import s from './Home.module.css';

export default function StaffHome({
  role, data, isLoading, error, errorMessage, preferences, onRefresh, onNavigate, actions = {}, notify, imageUrl,
  managementTreasury = null, managementTreasuryError = '', onRetryManagementTreasury, treasuryActions = null,
}) {
  const lang = preferences?.language === 'en' ? 'en' : 'ar';
  const workbench = data?.workbench ?? null;
  const say = (ar, en) => (lang === 'en' ? en : ar);
  const home = useMemo(() => ({
    lang, t: (ar, en) => (lang === 'en' ? en : ar), now: workbench?.as_of ?? null, open: onNavigate, imageUrl,
  }), [lang, workbench?.as_of, onNavigate, imageUrl]);
  const work = useHomeWork({ role, english: lang === 'en', workbench, actions, onRefresh, notify });
  const kinds = useMemo(() => workGroups(role, workbench), [role, workbench]);
  const { groups, boxProps } = useWorkRows(kinds, workbench, work.finished, work.release);
  const sites = role === 'admin' ? workbench?.sites ?? [] : workbench?.site ? [workbench.site] : [];
  const parts = {
    role, workbench, lang, sites, site: sites[0], groups, boxProps, say,
    edited: editedWork(kinds, work.drafts),
    work: { ...work, audit: (siteId) => work.openModal({ type: 'site', siteId }) },
    openCount: (siteId) => work.openModal({ type: 'cashCount', siteId }),
    openStatement: (siteId) => work.openModal({ type: 'site', siteId }),
    payBranch: (siteId) => work.openModal({ type: 'receivables', focusSiteId: siteId }),
    openSales: () => onNavigate('financial-reports', { tab: 'sales', filters: { date: workbench?.business_date } }),
    openDues: () => onNavigate(role === 'admin' ? 'branch-settlements' : 'settlements'),
    management: { treasury: managementTreasury, error: managementTreasuryError, onRetry: onRetryManagementTreasury, actions: treasuryActions },
    withdraw: treasuryActions?.withdrawSite,
  };
  const Arrangement = role === 'admin' ? AdminHome : ManagerHome;

  return (
    <HomeContext value={home}>
      <div className={s.home} data-role={role} data-testid="daily-workbench" lang={lang} dir={lang === 'en' ? 'ltr' : 'rtl'}>
        <PageHead scope={role === 'admin' && sites.length ? say(`جميع المتاجر (${formatNum(sites.length)})`, `All stores (${formatNum(sites.length)})`) : null} />
        {error && !workbench ? (
          <LoadFailure title={say('تعذّر تحميل الرئيسية', 'Could not load the home')} cause={errorMessage || undefined} onRetry={onRefresh} />
        ) : !workbench ? <HomeSkeleton role={role} label={isLoading ? say('جارٍ تحميل الرئيسية…', 'Loading the home…') : ''} /> : (
          <>
            {error ? (
              <p className={s.stale} role="status">
                <span>{say(`تعذّر تحديث الأرقام. هذه أرقام الساعة ${timeText(workbench.as_of, false, workbench.timezone)}.`, `Could not refresh. These are the figures of ${timeText(workbench.as_of, true, workbench.timezone)}.`)}</span>
                <Button size="sm" variant="outline" onClick={onRefresh}>{say('إعادة المحاولة', 'Try again')}</Button>
              </p>
            ) : null}
            <Arrangement {...parts} />
          </>
        )}
        <HomePopups
          modal={work.modal} error={work.modalError} busy={work.pending === 'popup'} onClose={work.closeModal} role={role} lang={lang} theme={preferences?.theme}
          businessDate={workbench?.business_date ?? ''} sites={sites} receivables={workbench?.receivables ?? []}
          onSwitchSite={parts.openStatement} onSaveCashCount={work.saveCount} onSendSettlement={work.payBranch}
          onWithdrawSite={parts.withdraw ? (siteId) => { work.closeModal(); parts.withdraw(siteId); } : undefined}
          onReverseMovement={treasuryActions?.reverseMovement ? (movement, site) => { work.closeModal(); treasuryActions.reverseMovement(movement, site); } : undefined}
        />
      </div>
    </HomeContext>
  );
}

function WorkCard({ role, groups, boxProps, work, edited }) {
  // Kept with this entry of the browser's history, so Back from an opened record finds the same kind. It is not in the
  // address: a new address asks about typed text, and a filter leaves that text where it is.
  const [kind, setKind] = useState(() => window.history.state?.homeWork ?? 'all');
  function choose(next) {
    setKind(next);
    window.history.replaceState({ ...window.history.state, homeWork: next }, '');
  }
  const shown = groups.some((group) => group.key === kind) ? kind : 'all';
  const visible = shown === 'all' ? groups : groups.filter((group) => group.key === shown);
  return (
    <section className={t.card} aria-labelledby="home-work" data-edited={edited}>
      <div className={s.workHead}>
        <Verdict role={role} groups={groups} />
        <KindFilter groups={groups} value={shown} onChange={choose} />
      </div>
      <div {...boxProps}>{visible.map((group, i) => <WorkGroup key={group.key} group={group} first={i === 0} work={work} />)}</div>
    </section>
  );
}

function Pace({ workbench, openSales, ...rest }) {
  return <SalesPace pace={workbench.sales_pace} asOf={workbench.as_of} timeZone={workbench.timezone} onOpen={openSales} {...rest} />;
}

/* A manager's home: the work leads and takes the width, and the money of the day stands beside it. */
function ManagerHome({ role, site, workbench, say, lang, openCount, openStatement, payBranch, openSales, ...work }) {
  const branch = role === 'branch';
  const goTo = (id) => document.getElementById(id).scrollIntoView({ block: 'center' });
  return (
    <div className={s.split}>
      {/* Where the money stands under the work, its two figures stay in sight above it. */}
      <div className={s.glance}>
        <button type="button" onClick={() => goTo('home-sales')}><span>{say('صافي المبيعات', 'Net sales')}</span><b><bdi dir="ltr">{formatMoney(workbench.sales_pace?.today_amount)}</bdi></b></button>
        <button type="button" onClick={() => goTo('home-till')}><span>{say('في الخزينة', 'In the till')}</span><b><bdi dir="ltr">{formatMoney(site.treasury?.calculated_balance)}</bdi></b></button>
      </div>
      <WorkCard role={role} {...work} />
      <div className={s.side}>
        <section className={`${t.card} ${s.pad}`} id="home-sales">
          <Pace workbench={workbench} openSales={openSales} label={branch ? say('صافي مبيعات الفرع اليوم', 'Branch net sales today') : say('صافي مبيعات الأونلاين اليوم', 'Online net sales today')}
            testId={branch ? 'dashboard-metric-today_pos_sales' : 'dashboard-metric-today_online_sales'} />
        </section>
        <section className={`${t.card} ${s.pad}`} aria-labelledby="home-till">
          <CardHead id="home-till" title={branch ? say('خزينة الفرع', 'Branch till') : say('خزينة الأونلاين', 'Online till')}><CountState site={site} testId="rail-cash-count-pill" /></CardHead>
          <TillLines site={site} lang={lang} />
          <TillButtons site={site} onCount={openCount} onStatement={openStatement} />
        </section>
        {branch ? (
          <section className={`${t.card} ${s.pad}`}><OwedToBranch receivables={site.receivables} /></section>
        ) : (
          <section className={t.card} aria-labelledby="home-dues">
            <CardHead id="home-dues" title={say('مستحقات الفروع', 'Owed to branches')} />
            <BranchDues receivables={workbench.receivables} onPay={payBranch} />
          </section>
        )}
      </div>
    </div>
  );
}

/* The admin's home: the figures of the day in one strip, what needs a decision, then every store. */
function AdminHome({ sites, workbench, say, openStatement, withdraw, openSales, openDues, management, ...work }) {
  const { totals, receivables } = workbench;
  const counted = sites.filter(countedRight).length;
  return (
    <>
      <section className={s.strip} aria-label={say('أرقام اليوم', 'Figures of the day')}>
        <div className={s.figure}>
          <Pace workbench={workbench} openSales={openSales} testId="dashboard-metric-today_online_sales" label={say('صافي المبيعات اليوم', 'Net sales today')}>
            <p className={s.note}>
              {say('أونلاين', 'Online')} <bdi dir="ltr">{formatMoney(totals.online_net_sales)}</bdi>{' · '}
              {say('الفروع', 'Branches')} <bdi dir="ltr">{formatMoney(totals.branch_pos_net_sales)}</bdi>
            </p>
          </Pace>
        </div>
        <div className={s.figure}>
          <h2 className={s.figureName}>{say('نقد المتاجر الآن', 'Cash in the stores')}</h2>
          <p className={s.keySmall} data-testid="rail-calculated-treasury"><bdi dir="ltr">{formatMoney(totals.combined_treasury)}</bdi></p>
          <p className={s.note}>{counted === 0 ? say('لا عدّ مطابق بعد', 'No matching count yet') : say(`العدّ مطابق في ${formatNum(counted)} من ${formatNum(sites.length)}`, `Count matches in ${formatNum(counted)} of ${formatNum(sites.length)}`)}</p>
        </div>
        <div className={s.figure}>
          <h2 className={s.figureName}><FigureLink onClick={openDues}>{say('للفروع عند الأونلاين', 'Online owes the branches')}</FigureLink></h2>
          <p className={s.keySmall}><Cents>{receivables.reduce((sum, branch) => sum + branchDueCents(branch), 0)}</Cents></p>
          <p className={s.note}>
            {isolateMoney(say(`دُفع اليوم ${formatMoney(totals.online_paid_to_branches_today)}`, `${formatMoney(totals.online_paid_to_branches_today)} paid today`))}
            {toCents(totals.total_receivable_in_transit) > 0 ? isolateMoney(say(`، بالطريق ${formatMoney(totals.total_receivable_in_transit)}`, `, ${formatMoney(totals.total_receivable_in_transit)} on its way`)) : null}
          </p>
        </div>
        <ManagementCash {...management} />
      </section>
      <WorkCard {...work} />
      <StoresTable sites={sites} onAudit={openStatement} onWithdraw={withdraw} />
    </>
  );
}

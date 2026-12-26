import { useMemo, useState } from 'react';
import { ArrowDownToLine } from 'lucide-react';
import { formatNum, formatMoney, formatSignedMoney, toCents } from '../dailyWorkbenchHelpers.mjs';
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
import { centsText, tillSum, workGroups } from './homeModel.mjs';
import ManagementCash from './ManagementCash.jsx';
import { BranchDues, CardHead, Cents, CountState, OwedToBranch, TillButtons, TillLines } from './Money.jsx';
import SalesPace from './SalesPace.jsx';
import StoresTable from './StoresTable.jsx';
import { useHomeWork } from './useHomeWork.js';
import { editedWork, KindFilter, useWorkRows, Verdict, WorkGroup } from './WorkList.jsx';
import s from './Home.module.css';

const VARIANT = () => new URLSearchParams(window.location.search).get('variant') === 'b' ? 'b' : 'a';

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
  const Arrangement = ARRANGEMENTS[role][VARIANT()];

  return (
    <HomeContext value={home}>
      <div className={s.home} data-testid="daily-workbench" lang={lang} dir={lang === 'en' ? 'ltr' : 'rtl'}>
        <PageHead scope={role === 'admin' && sites.length ? say(`جميع المتاجر (${formatNum(sites.length)})`, `All stores (${formatNum(sites.length)})`) : null}>
          {role === 'admin' && !managementTreasuryError ? (
            <Button variant="outline" icon={ArrowDownToLine} data-testid="open-withdraw-dialog" disabled={!sites.length || !parts.withdraw} onClick={() => parts.withdraw(null)}>
              {say('سحب نقد من متجر', 'Withdraw cash from a store')}
            </Button>
          ) : null}
        </PageHead>
        {error && !workbench ? (
          <LoadFailure title={say('تعذّر تحميل الرئيسية', 'Could not load the home')} cause={errorMessage || undefined} onRetry={onRefresh} />
        ) : !workbench ? <HomeSkeleton label={isLoading ? say('جارٍ تحميل الرئيسية…', 'Loading the home…') : ''} /> : (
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

const ARRANGEMENTS = {
  branch: { a: BranchA, b: BranchB },
  online: { a: OnlineA, b: OnlineB },
  admin: { a: AdminA, b: AdminB },
};

function WorkCard({ role, groups, boxProps, work, edited, wide }) {
  const [kind, setKind] = useState('all');
  const shown = groups.some((group) => group.key === kind) ? kind : 'all';
  const visible = shown === 'all' ? groups : groups.filter((group) => group.key === shown);
  return (
    <section className={t.card} aria-labelledby="home-work" data-edited={edited} data-wide={wide}>
      <div className={s.workHead}>
        <Verdict role={role} groups={groups} />
        <KindFilter groups={groups} value={shown} onChange={setKind} />
      </div>
      <div {...boxProps}>{visible.map((group, i) => <WorkGroup key={group.key} group={group} first={i === 0} work={work} />)}</div>
    </section>
  );
}

function Pace({ role, workbench, openSales, say, children }) {
  return (
    <SalesPace pace={workbench.sales_pace} asOf={workbench.as_of} timeZone={workbench.timezone} onOpen={openSales}
      testId={role === 'branch' ? 'dashboard-metric-today_pos_sales' : 'dashboard-metric-today_online_sales'}
      label={role === 'branch' ? say('مبيعات الفرع اليوم', 'Branch sales today') : role === 'online' ? say('مبيعات الأونلاين اليوم', 'Online sales today') : say('مبيعات اليوم', 'Sales today')}>
      {children}
    </SalesPace>
  );
}

/* A: the work leads and takes the width; the money of the day stands beside it. */
function BranchA(p) {
  return (
    <div className={s.split}>
      <WorkCard {...p} />
      <div className={s.side}>
        <section className={`${t.card} ${s.pad}`}><Pace {...p} /></section>
        <section className={`${t.card} ${s.pad}`} aria-labelledby="home-till">
          <CardHead id="home-till" title={p.say('خزينة الفرع', 'Branch till')}><CountState site={p.site} testId="rail-cash-count-pill" /></CardHead>
          <TillLines site={p.site} lang={p.lang} />
          <TillButtons site={p.site} onCount={p.openCount} onStatement={p.openStatement} />
        </section>
        <section className={`${t.card} ${s.pad}`}><OwedToBranch receivables={p.site.receivables} /></section>
      </div>
    </div>
  );
}

function OnlineA(p) {
  return (
    <div className={s.split}>
      <WorkCard {...p} />
      <div className={s.side}>
        <section className={`${t.card} ${s.pad}`}><Pace {...p} /></section>
        <section className={`${t.card} ${s.pad}`} aria-labelledby="home-till">
          <CardHead id="home-till" title={p.say('خزينة الأونلاين', 'Online till')}><CountState site={p.site} testId="rail-cash-count-pill" /></CardHead>
          <TillLines site={p.site} lang={p.lang} />
          <TillButtons site={p.site} onCount={p.openCount} onStatement={p.openStatement} />
        </section>
        <section className={t.card} aria-labelledby="home-dues">
          <CardHead id="home-dues" title={p.say('مستحقات الفروع', 'Owed to branches')} />
          <BranchDues receivables={p.workbench.receivables} onPay={p.payBranch} />
        </section>
      </div>
    </div>
  );
}

function AdminA(p) {
  const { totals } = p.workbench;
  return (
    <>
      <div className={s.split}>
        <WorkCard {...p} />
        <div className={s.side}>
          <section className={`${t.card} ${s.pad}`}><Pace {...p}><Split totals={totals} say={p.say} /></Pace></section>
          <section className={`${t.card} ${s.strip}`}>
            <ShopsCash {...p} /><Dues {...p} /><ManagementCash {...p.management} />
          </section>
        </div>
      </div>
      <StoresTable sites={p.sites} onAudit={p.openStatement} onWithdraw={p.withdraw} />
    </>
  );
}

function Split({ totals, say }) {
  return (
    <p className={s.note}>
      {say('أونلاين', 'Online')} <bdi dir="ltr">{formatMoney(totals.online_direct_net_sales)}</bdi>{' · '}
      {say('الفروع', 'Branches')} <bdi dir="ltr">{formatMoney(totals.branch_pos_net_sales)}</bdi>
    </p>
  );
}

function ShopsCash({ workbench, say }) {
  return (
    <div className={s.figure}>
      <h2 className={s.figureName}>{say('نقد المتاجر الآن', 'Cash in the stores')}</h2>
      <p className={s.keySmall} data-testid="rail-calculated-treasury"><bdi dir="ltr">{formatMoney(workbench.totals.combined_treasury)}</bdi></p>
    </div>
  );
}

function Dues({ workbench, say, openDues }) {
  const total = workbench.receivables.reduce((sum, branch) => sum + branchDueCents(branch), 0);
  const { totals } = workbench;
  return (
    <div className={s.figure}>
      <h2 className={s.figureName}><button type="button" onClick={openDues}>{say('مستحقات الفروع على الأونلاين', 'Online owes the branches')}</button></h2>
      <p className={s.keySmall}><Cents>{total}</Cents></p>
      <p className={s.note}>{isolateMoney(say(`دُفع اليوم ${formatMoney(totals.online_paid_to_branches_today)}`, `${formatMoney(totals.online_paid_to_branches_today)} paid today`))}
        {toCents(totals.total_receivable_in_transit) > 0 ? isolateMoney(say(`، بالطريق ${formatMoney(totals.total_receivable_in_transit)}`, `, ${formatMoney(totals.total_receivable_in_transit)} on its way`)) : null}</p>
    </div>
  );
}

/* B: the money of the day is one strip on top; the work stands under it, side by side. */
function TillFigure({ site, name, onCount, onStatement, say }) {
  const { total, lines } = tillSum(site, 'ar');
  const opening = lines.find((line) => line.key === 'opening')?.cents ?? 0;
  const moves = lines.filter((line) => line.key !== 'opening');
  const came = moves.filter((line) => line.cents > 0).reduce((sum, line) => sum + line.cents, 0);
  const went = moves.filter((line) => line.cents < 0).reduce((sum, line) => sum + line.cents, 0);
  return (
    <div className={s.figure}>
      <div className={s.figureTop}><h2 className={s.figureName}>{name}</h2><span className={s.figureMenu}><CountState site={site} testId="rail-cash-count-pill" /></span></div>
      <p className={s.keySmall} data-testid="rail-calculated-treasury"><Cents>{total}</Cents></p>
      <p className={s.note}><bdi dir="ltr">{centsText(opening)}</bdi> {say('أول اليوم', 'at opening')}، <bdi dir="ltr">{formatSignedMoney(came / 100)}</bdi> {say('دخل', 'in')}، <bdi dir="ltr">{formatSignedMoney(went / 100)}</bdi> {say('خرج', 'out')}</p>
      <TillButtons site={site} onCount={onCount} onStatement={onStatement} />
    </div>
  );
}

function Lanes({ role, groups, boxProps, work, edited }) {
  return (
    <section aria-labelledby="home-work" data-edited={edited} className={s.lanesBox}>
      <Verdict role={role} groups={groups} />
      <div className={s.lanes} {...boxProps}>
        {groups.map((group, i) => <div key={group.key} className={`${t.card} ${s.lane}`}><WorkGroup group={group} first={i === 0} work={work} /></div>)}
      </div>
    </section>
  );
}

function BranchB(p) {
  return (
    <>
      <section className={`${t.card} ${s.strip}`}>
        <div className={`${s.figure} ${s.wideFigure}`}><Pace {...p} /></div>
        <TillFigure site={p.site} name={p.say('خزينة الفرع', 'Branch till')} onCount={p.openCount} onStatement={p.openStatement} say={p.say} />
        <div className={s.figure}><OwedToBranch receivables={p.site.receivables} /></div>
      </section>
      <Lanes {...p} />
    </>
  );
}

function OnlineB(p) {
  return (
    <>
      <section className={`${t.card} ${s.strip}`}>
        <div className={`${s.figure} ${s.wideFigure}`}><Pace {...p} /></div>
        <TillFigure site={p.site} name={p.say('خزينة الأونلاين', 'Online till')} onCount={p.openCount} onStatement={p.openStatement} say={p.say} />
        <div className={`${s.figure} ${s.flush}`}><BranchDues receivables={p.workbench.receivables} onPay={p.payBranch} /></div>
      </section>
      <Lanes {...p} />
    </>
  );
}

function AdminB(p) {
  return (
    <>
      <section className={`${t.card} ${s.strip}`}>
        <div className={`${s.figure} ${s.wideFigure}`}><Pace {...p}><Split totals={p.workbench.totals} say={p.say} /></Pace></div>
        <ShopsCash {...p} /><Dues {...p} /><ManagementCash {...p.management} />
      </section>
      <WorkCard {...p} />
      <StoresTable sites={p.sites} onAudit={p.openStatement} onWithdraw={p.withdraw} />
    </>
  );
}

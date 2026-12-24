import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import {
  describeCashCountStatus,
  formatBusinessDate,
  formatMoney,
  formatNum,
  formatSignedMoney,
  resolveEffectiveTheme,
  sortMovementsChronologically,
  toCents,
} from './dailyWorkbenchHelpers.mjs';
import { apiErrorMessage, serverMessageOf } from './apiErrorMessages.mjs';
import { countWords } from './countWords.mjs';
import LoadFailure from './LoadFailure.jsx';
import { isMoneyAmount, moneyAmountMessage } from './moneyAmount.mjs';
import { timeText } from './staffDateTime.mjs';
import look from './tabLook.module.css';
import { useUnsavedChanges } from './unsavedChanges.js';
import { storeDisplayName } from './storeDisplayName.mjs';
import { forgetTask, isTaskEdited, taskField, typeInTask } from './taskDrafts.mjs';
import { managementMovementMeta } from './treasuryMovementLabels.mjs';
import { branchDueAmount } from './reports/receivablesModel.js';
import { isolateMoney } from './inlineValue.jsx';
import styles from './DailyWorkbench.module.css';
import StaffDialogClose from './StaffDialogClose.jsx';
import ShippingPriceField from './ShippingPriceField.jsx';

const ROLE_COPY = {
  branch: {
    ar: {
      scopeNote: 'مهام الفرع ومؤشراته وكشف خزينته اليومية',
      tasksTitle: 'بانتظارك',
      tasksHint: 'اضغط على أي مهمة لتوسيع تفاصيلها وتنفيذ الإجراء مباشرة داخل القائمة.',
      summaryTitle: 'ملخّص الفرع اليوم',
    },
    en: {
      scopeNote: 'Branch tasks, daily indicators, and treasury reconciliation',
      tasksTitle: 'Waiting for You',
      tasksHint: 'Select any task to expand its details and act inline without leaving the queue.',
      summaryTitle: 'Branch Summary Today',
    },
  },
  online: {
    ar: {
      scopeNote: 'مهام المتجر الإلكتروني وحساباته اليومية ومستحقات الفروع',
      tasksTitle: 'بانتظارك',
      tasksHint: 'اضغط على أي مهمة لتوسيع تفاصيلها وتنفيذ الإجراء مباشرة داخل القائمة.',
      summaryTitle: 'ملخّص وحسابات الأونلاين اليوم',
    },
    en: {
      scopeNote: 'Online store tasks, daily accounts, and branch receivables',
      tasksTitle: 'Waiting for You',
      tasksHint: 'Select any task to expand its details and act inline without leaving the queue.',
      summaryTitle: 'Online Daily Accounts & Summary',
    },
  },
  admin: {
    ar: {
      scopeNote: 'حالات التدخل المفتوحة ومؤشرات القنوات وتدقيق كل متجر',
      tasksTitle: 'بحاجة لمتابعتك',
      tasksHint: 'الفروقات وحالات التدخل المفتوحة أولاً، تليها مهام الإدارة الجارية.',
      summaryTitle: 'ملخّص اليوم حسب القناة والمتاجر',
    },
    en: {
      scopeNote: 'Open interventions, channel KPIs, and individual store auditing',
      tasksTitle: 'Needs Your Attention',
      tasksHint: 'Open discrepancies and interventions first, followed by active admin tasks.',
      summaryTitle: 'Today by Channel & Stores',
    },
  },
};

function TaskGlyph({ icons, category, size = 18 }) {
  const { AlertTriangle, ReceiptText, Truck, PackageCheck, ClipboardCheck } = icons;
  if (category === 'intervention') return <AlertTriangle size={size} aria-hidden="true" />;
  if (category === 'settlement') return <ReceiptText size={size} aria-hidden="true" />;
  if (category === 'transfer') return <Truck size={size} aria-hidden="true" />;
  if (category === 'shipping' || category === 'fulfillment' || category === 'incoming') {
    return <PackageCheck size={size} aria-hidden="true" />;
  }
  return <ClipboardCheck size={size} aria-hidden="true" />;
}

function DirectionalArrow({ icons, isEn, size = 14 }) {
  const { ArrowRight, ArrowLeft } = icons;
  return isEn ? <ArrowRight size={size} aria-hidden="true" /> : <ArrowLeft size={size} aria-hidden="true" />;
}

function taskToneFor(task) {
  if (task.priority === 'urgent') return 'danger';
  if (task.priority === 'high') return 'warning';
  return 'info';
}

function pillClass(tone) {
  if (tone === 'danger') return styles.pillDanger;
  if (tone === 'warning') return styles.pillWarning;
  if (tone === 'success') return styles.pillSuccess;
  if (tone === 'info') return styles.pillInfo;
  if (tone === 'gold') return styles.pillGold;
  return styles.pillNeutral;
}

function usePrefersDark() {
  const [prefersDark, setPrefersDark] = useState(() => (
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-color-scheme: dark)').matches
      : false
  ));

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return undefined;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = (event) => setPrefersDark(event.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  return prefersDark;
}

function EmptyQueueState({ icons, role, isEn }) {
  const { CheckCircle2 } = icons;
  return (
    <div className={styles.emptyQueue}>
      <div className={styles.emptyGlyph} aria-hidden="true">
        <CheckCircle2 size={24} />
      </div>
      <h3>
        {role === 'admin'
          ? (isEn ? 'No open discrepancies or escalations' : 'لا توجد فروقات أو حالات تدخل مفتوحة الآن')
          : (isEn ? 'All caught up for now' : 'لا توجد مهام مفتوحة بانتظارك الآن')}
      </h3>
      <p>
        {role === 'admin'
          ? (isEn ? 'All transfers, branch settlements, and physical cash counts are currently reconciled.' : 'جميع التحويلات ودفعات الفروع وعدّ الخزائن مطابقة حالياً، ويمكنك تدقيق أي متجر من الجدول أدناه.')
          : (isEn ? 'New transfers, settlement payments, or order tasks assigned to your scope will appear here automatically.' : 'أي تحويل جديد أو دفعة تسديد أو مهمة تجهيز ضمن نطاقك ستظهر هنا فور صدورها.')}
      </p>
    </div>
  );
}

const calculatedBalance = (site) => site?.treasury?.calculated_balance;
/** The calculated balance as money, or a dash while the server did not send one: it is not $0. */
const balanceText = (site, lang) => (calculatedBalance(site) == null ? '—' : formatMoney(calculatedBalance(site), lang));
const isCount = (value) => isMoneyAmount(value, { zero: true });

/** The amount field, with our own message under it while the typed amount is not allowed. */
function AmountInput({ id, name, value, limits, untouched = value === '', isEn, busy, onChange, testId }) {
  const invalid = !untouched && !isMoneyAmount(value, limits);
  return (
    <>
      <input
        id={id}
        name={name}
        autoComplete="off"
        inputMode="decimal"
        data-testid={testId}
        type="number"
        min={limits.zero ? '0' : '0.01'}
        max={limits.max}
        step="0.01"
        className={styles.input}
        value={value}
        disabled={busy}
        aria-invalid={invalid}
        aria-describedby={invalid ? `${id}-error` : undefined}
        onChange={(event) => onChange(event.target.value)}
      />
      {invalid ? (
        <span className={styles.priceError} id={`${id}-error`} role="status">{isolateMoney(moneyAmountMessage(isEn, limits))}</span>
      ) : null}
    </>
  );
}

function SaveCountButton({ site, value, isEn, busy, onSave }) {
  return (
    <button
      type="button"
      className={styles.primaryBtn}
      data-testid={`cash-count-submit-${site.store_id}`}
      disabled={busy || !isCount(value) || calculatedBalance(site) == null}
      onClick={() => onSave(value, calculatedBalance(site))}
    >
      {busy
        ? (isEn ? 'Saving…' : 'جارٍ الحفظ…')
        : (isEn ? 'Save Count' : 'حفظ العدّ الفعلي')}
    </button>
  );
}

/** Opens empty, so the count is never the calculated balance by default (ADR 0013). Without `onSave` the popup's footer saves. */
function CashCountForm({ site, value, onChange, lang, isEn, busy, onSave }) {
  const calculatedCents = toCents(calculatedBalance(site));
  const calculatedText = balanceText(site, lang);
  const diffCents = isCount(value) && calculatedCents !== null ? toCents(value) - calculatedCents : null;

  return (
    <div className={styles.stack10}>
      <div className={styles.formRow}>
        <div className={styles.field}>
          <label htmlFor={`cash-count-${site.store_id}`}>
            {isEn ? <>Physical Cash Counted (<bdi>{storeDisplayName(site, true)}</bdi>)</> : <>المبلغ المعدود فعلياً (<bdi>{site.store_name}</bdi>)</>}
          </label>
          <AmountInput
            id={`cash-count-${site.store_id}`}
            name="actual_amount"
            testId={`cash-count-input-${site.store_id}`}
            value={value}
            limits={{ zero: true }}
            isEn={isEn}
            busy={busy}
            onChange={onChange}
          />
        </div>
        {onSave ? <SaveCountButton site={site} value={value} isEn={isEn} busy={busy} onSave={onSave} /> : null}
      </div>

      {diffCents !== null ? (
        <div className={`${styles.varianceNotice} ${diffCents === 0 ? styles.varianceMatch : styles.varianceDiff}`} role="status">
          {isolateMoney(diffCents === 0 ? (
            isEn
              ? `Matches calculated balance (${calculatedText}). Saving records this count silently without alerting the Stores Manager.`
              : `مطابق تماماً للرصيد المحسوب (${calculatedText}). يُحفظ في السجل دون إرسال إشعار لمدير المتاجر.`
          ) : (
            isEn
              ? `Variance detected before saving: ${diffCents < 0 ? `${formatMoney(Math.abs(diffCents) / 100, lang)} shortage` : `${formatMoney(diffCents / 100, lang)} surplus`} vs calculated ${calculatedText}. You may recount, or save to notify the Stores Manager.`
              : `فرق قبل الحفظ: ${diffCents < 0 ? `نقص ${formatMoney(Math.abs(diffCents) / 100, lang)}` : `زيادة ${formatMoney(diffCents / 100, lang)}`} عن المحسوب (${calculatedText}). يمكنك إعادة العدّ أو الحفظ مع إشعار مدير المتاجر.`
          ))}
        </div>
      ) : null}
    </div>
  );
}

// Conditional section from the approved #95/#99 prototype: shown only on days with management movements.
function ManagementMovementsStatementSection({ movements, netImpact, lang, isEn }) {
  if (!movements.length) return null;

  return (
    <div className={`${styles.acctSection} ${styles.acctSectionAdmin}`} data-testid="conditional-admin-section">
      <div className={`${styles.acctSectionHead} ${styles.acctSectionHeadAdmin}`}>
        <h3>{isEn ? 'Management Treasury Movements Today' : 'حركات الإدارة على الخزينة اليوم'}</h3>
        <span className={`${styles.pill} ${styles.pillGold}`}>
          {isEn ? 'Applied before final balance' : 'تُضاف وتُطرح قبل الناتج النهائي'}
        </span>
      </div>
      <div className={`${styles.kvList} ${styles.kvListFlush}`}>
        {movements.map((mv) => {
          const meta = managementMovementMeta(mv.type) || { ar: mv.type, en: mv.type, tone: 'neutral' };
          const signed = Number(mv.signed_amount || 0);
          return (
            <div key={mv.id} className={styles.kvRow} data-testid={`management-movement-${mv.reference}`}>
              <div className={styles.adminMovementBody}>
                <div className={styles.adminMovementTitle}>
                  <span className={`${styles.pill} ${pillClass(meta.tone)}`}>{isEn ? meta.en : meta.ar}</span>
                  <span className={styles.adminMovementRef}><bdi dir="ltr">{mv.reference}</bdi> · {timeText(mv.time, isEn)}</span>
                  {mv.reversed_by ? (
                    <span className={`${styles.pill} ${styles.pillNeutral}`}>
                      {isEn ? 'Reversed' : 'معكوسة'} (<bdi>{mv.reversed_by}</bdi>)
                    </span>
                  ) : null}
                </div>
                <div className={styles.movementMeta}>
                  {mv.reverses_reference ? <>{isEn ? 'Reverses' : 'عكس'} <bdi dir="ltr">{mv.reverses_reference}</bdi>: </> : null}
                  {mv.note ? <bdi>{mv.note}</bdi> : null}
                  {mv.note && mv.recorded_by ? ' · ' : null}
                  {mv.recorded_by ? <bdi>{mv.recorded_by}</bdi> : null}
                </div>
              </div>
              <strong className={signed >= 0 ? styles.amountIn : styles.amountOut}>
                {formatSignedMoney(signed, lang)}
              </strong>
            </div>
          );
        })}
        <div className={`${styles.kvRow} ${styles.kvRowSubtotal}`}>
          <span>{isEn ? 'Net Management Movements Today' : 'صافي حركات الإدارة اليوم'}</span>
          <strong className={netImpact < 0 ? styles.amountOut : netImpact > 0 ? styles.amountIn : ''}>
            {formatSignedMoney(netImpact, lang)}
          </strong>
        </div>
      </div>
    </div>
  );
}

function BranchAccountingBreakdown({ site, lang, isEn }) {
  const t = site.treasury || {};
  const cashStatus = describeCashCountStatus(site, lang);
  const netOnline = Number(t.net_online_impact || 0);
  const otherIn = Number(t.other_branch_inflows || 0);
  const otherOut = Number(t.other_branch_outflows || 0);
  const managementMovements = t.management_movements || [];
  const netManagement = Number(t.net_management_impact || 0);
  const hasManagementMovements = managementMovements.length > 0;

  return (
    <>
      <div className={styles.acctSection} data-testid="branch-treasury-section-1">
        <div className={styles.acctSectionHead}>
          <h3>{isEn ? '1. Branch Own Daily Accounts' : '1. الحسابات اليومية للفرع نفسه'}</h3>
          <span className={`${styles.pill} ${styles.pillInfo}`}>
            {isolateMoney(isEn
              ? `Net Branch Sales: ${formatMoney(t.net_pos_sales, lang)}`
              : `صافي مبيعات الفرع: ${formatMoney(t.net_pos_sales, lang)}`)}
          </span>
        </div>
        <div className={`${styles.kvList} ${styles.kvListFlush}`}>
          <div className={styles.kvRow}>
            <span>{isEn ? 'Opening Branch Treasury Balance' : 'رصيد أول اليوم في خزينة الفرع'}</span>
            <strong>{formatMoney(t.opening_balance, lang)}</strong>
          </div>
          <div className={styles.kvRow}>
            <span>
              {isEn
                ? `Today's In-Store POS Sales (${countWords('invoice', site.sales?.orders_count ?? 0, 'en')})`
                : `مبيعات الفرع الحضورية اليوم (${countWords('invoice', site.sales?.orders_count ?? 0, 'ar')})`}
            </span>
            <strong className={styles.amountIn}>+{formatMoney(t.pos_sales, lang)}</strong>
          </div>
          {otherIn > 0 ? (
            <div className={styles.kvRow}>
              <span>{isEn ? 'Other Recorded Branch Cash Inflows' : 'مقبوضات نقدية أخرى مسجّلة للفرع'}</span>
              <strong className={styles.amountIn}>+{formatMoney(otherIn, lang)}</strong>
            </div>
          ) : null}
          <div className={styles.kvRow}>
            <span>{isEn ? 'Branch In-Store Returns Today' : 'مرتجعات الفرع الحضورية اليوم'}</span>
            <strong className={Number(t.pos_returns || 0) > 0 ? styles.amountOut : ''}>
              {Number(t.pos_returns || 0) > 0 ? `−${formatMoney(t.pos_returns, lang)}` : formatMoney(0, lang)}
            </strong>
          </div>
          <div className={styles.kvRow}>
            <span>{isEn ? 'Branch Expenses & Vendor Payments Today' : 'مصاريف ودفعات الفرع اليوم'}</span>
            <strong className={Number(t.operating_expenses || 0) > 0 ? styles.amountOut : ''}>
              {Number(t.operating_expenses || 0) > 0 ? `−${formatMoney(t.operating_expenses, lang)}` : formatMoney(0, lang)}
            </strong>
          </div>
          {otherOut > 0 ? (
            <div className={styles.kvRow}>
              <span>{isEn ? 'Other Recorded Branch Outflows' : 'مدفوعات نقدية أخرى مسجّلة للفرع'}</span>
              <strong className={styles.amountOut}>−{formatMoney(otherOut, lang)}</strong>
            </div>
          ) : null}
          <div className={`${styles.kvRow} ${styles.kvRowSubtotal}`}>
            <span>{isEn ? 'Branch Treasury Subtotal (Before Online Movements)' : 'مجموع خزينة الفرع قبل حركات الأونلاين'}</span>
            <strong>{formatMoney(t.branch_subtotal_before_online, lang)}</strong>
          </div>
        </div>
      </div>

      <div className={styles.acctSection} data-testid="branch-treasury-section-2">
        <div className={styles.acctSectionHead}>
          <h3>{isEn ? '2. Online Movements with Branch Today' : '2. حركات الأونلاين مع الفرع اليوم'}</h3>
          <span className={`${styles.pill} ${styles.pillWarning}`}>
            {isEn ? 'Added & subtracted from Section 1' : 'تُضاف وتُطرح من القسم 1'}
          </span>
        </div>
        <div className={`${styles.kvList} ${styles.kvListFlush}`}>
          <div className={styles.kvRow}>
            <span>{isEn ? 'Received from Online Store Today (Return Settlements)' : 'مبالغ مستلمة من المتجر الإلكتروني اليوم (تسديدات مرتجعات)'}</span>
            <strong className={Number(t.online_settlements_received || 0) > 0 ? styles.amountIn : ''}>
              +{formatMoney(t.online_settlements_received, lang)}
            </strong>
          </div>
          <div className={styles.kvRow}>
            <span>{isEn ? 'Online Order Returns Paid from Branch Cash (Receivable on Online)' : 'مرتجعات طلبات الأونلاين المدفوعة من خزينة الفرع اليوم (مستحق على الأونلاين)'}</span>
            <strong className={Number(t.online_returns_paid || 0) > 0 ? styles.amountOut : ''}>
              {Number(t.online_returns_paid || 0) > 0 ? `−${formatMoney(t.online_returns_paid, lang)}` : formatMoney(0, lang)}
            </strong>
          </div>
          <div className={`${styles.kvRow} ${styles.kvRowSubtotal}`}>
            <span>{isEn ? 'Net Impact of Online Movements Today' : 'صافي أثر حركات الأونلاين على خزينة الفرع اليوم'}</span>
            <strong className={netOnline < 0 ? styles.amountOut : netOnline > 0 ? styles.amountIn : ''}>
              {formatSignedMoney(netOnline, lang)}
            </strong>
          </div>
        </div>
      </div>

      <ManagementMovementsStatementSection movements={managementMovements} netImpact={netManagement} lang={lang} isEn={isEn} />

      <div className={styles.acctFinalCard} data-testid="branch-treasury-section-3">
        <div className={styles.acctFinalTop}>
          <span className={styles.acctFinalLabel}>
            {isEn ? '3. Final Calculated Branch Treasury Now' : '3. الناتج النهائي لخزينة الفرع (الرصيد المحسوب الآن)'}
          </span>
          <span className={styles.acctFinalValue}>{balanceText(site, lang)}</span>
        </div>
        <div className={styles.acctFinalFormula}>
          {isolateMoney(hasManagementMovements
            ? (isEn
                ? `Section 1 (${formatMoney(t.branch_subtotal_before_online, lang)}) + Net Online (${formatSignedMoney(netOnline, lang)}) + Net Management (${formatSignedMoney(netManagement, lang)}) = ${balanceText(site, lang)}`
                : `مجموع القسم 1 (${formatMoney(t.branch_subtotal_before_online, lang)}) + صافي الأونلاين (${formatSignedMoney(netOnline, lang)}) + صافي حركات الإدارة (${formatSignedMoney(netManagement, lang)}) = ${balanceText(site, lang)}`)
            : (isEn
                ? `Section 1 (${formatMoney(t.branch_subtotal_before_online, lang)}) + Net Online (${formatSignedMoney(netOnline, lang)}) = ${balanceText(site, lang)} · (Inflows +${formatMoney(t.total_inflows, lang)} / Outflows −${formatMoney(t.total_outflows, lang)})`
                : `مجموع القسم 1 (${formatMoney(t.branch_subtotal_before_online, lang)}) + صافي حركات الأونلاين (${formatSignedMoney(netOnline, lang)}) = ${balanceText(site, lang)} · (الداخل +${formatMoney(t.total_inflows, lang)} / الخارج −${formatMoney(t.total_outflows, lang)})`))}
        </div>
        <div className={`${styles.railRow} ${styles.railRowGoldRule}`}>
          <span className={styles.textSmInk}>
            {isEn ? 'Latest Physical Cash Count Status' : 'حالة آخر عدّ فعلي للخزينة'}
          </span>
          <span className={`${styles.pill} ${pillClass(cashStatus.tone)}`} data-testid="popup-cash-count-status">
            {isolateMoney(cashStatus.detail)}
          </span>
        </div>
      </div>
    </>
  );
}

function OnlineAccountingBreakdown({ site, lang, isEn }) {
  const t = site.treasury || {};
  const cashStatus = describeCashCountStatus(site, lang);
  const payments = t.settlement_payments_today || [];
  const otherOut = Number(t.other_non_settlement_outflows || 0);
  const managementMovements = t.management_movements || [];
  const netManagement = Number(t.net_management_impact || 0);
  const hasManagementMovements = managementMovements.length > 0;

  return (
    <>
      <div className={styles.acctSection} data-testid="online-treasury-section-1">
        <div className={styles.acctSectionHead}>
          <h3>{isEn ? '1. Online Daily Accounts (Before Branch Settlements)' : '1. الحسابات اليومية الخاصة بمدير المتجر الإلكتروني'}</h3>
          <span className={`${styles.pill} ${styles.pillInfo}`}>
            {isEn ? 'Direct shipping refunds only' : 'مرتجعات الشحن المباشرة فقط'}
          </span>
        </div>
        <div className={`${styles.kvList} ${styles.kvListFlush}`}>
          <div className={styles.kvRow}>
            <span>{isEn ? 'Opening Online Treasury Balance' : 'رصيد أول اليوم في خزينة الأونلاين'}</span>
            <strong>{formatMoney(t.opening_balance, lang)}</strong>
          </div>
          <div className={styles.kvRow}>
            <span>{isEn ? 'Recorded Online Cash Inflows Today (Ledger)' : 'المقبوضات النقدية المسجّلة للأونلاين اليوم'}</span>
            <strong className={Number(t.recorded_cash_inflows || 0) > 0 ? styles.amountIn : ''}>
              +{formatMoney(t.recorded_cash_inflows, lang)}
            </strong>
          </div>
          <div className={styles.kvRow}>
            <span>{isEn ? 'Direct Shipping Return Refunds (deducted from daily total)' : 'مرتجعات الأونلاين المباشرة عن طريق الشحن (تُخصم من اليومي)'}</span>
            <strong className={Number(t.direct_shipping_refunds || 0) > 0 ? styles.amountOut : ''}>
              {Number(t.direct_shipping_refunds || 0) > 0 ? `−${formatMoney(t.direct_shipping_refunds, lang)}` : formatMoney(0, lang)}
            </strong>
          </div>
          <div className={styles.kvRow}>
            <span>{isEn ? 'Online Daily Operating Expenses' : 'مصاريف الأونلاين اليوم'}</span>
            <strong className={Number(t.operating_expenses || 0) > 0 ? styles.amountOut : ''}>
              {Number(t.operating_expenses || 0) > 0 ? `−${formatMoney(t.operating_expenses, lang)}` : formatMoney(0, lang)}
            </strong>
          </div>
          {otherOut > 0 ? (
            <div className={styles.kvRow}>
              <span>{isEn ? 'Other Recorded Online Outflows' : 'مدفوعات نقدية أخرى مسجّلة للأونلاين'}</span>
              <strong className={styles.amountOut}>−{formatMoney(otherOut, lang)}</strong>
            </div>
          ) : null}
          <div className={`${styles.kvRow} ${styles.kvRowSubtotal}`}>
            <span>{isEn ? 'Online Daily Subtotal (Before Branch Settlements)' : 'مجموع خزينة الأونلاين قبل تسديدات الفروع'}</span>
            <strong>{formatMoney(t.subtotal_before_branch_settlements, lang)}</strong>
          </div>
        </div>
      </div>

      <div className={styles.acctSection} data-testid="online-treasury-section-2">
        <div className={styles.acctSectionHead}>
          <h3>{isEn ? '2. Online Settlements Paid to Branches Today' : '2. تسديدات الأونلاين المدفوعة للفروع اليوم'}</h3>
          <span className={`${styles.pill} ${styles.pillWarning}`}>
            {isEn ? 'Subtracted from Section 1' : 'تُطرح من مجموع القسم 1'}
          </span>
        </div>
        <div className={`${styles.kvList} ${styles.kvListFlush}`}>
          {payments.length > 0 ? (
            payments.map((payment) => (
              <div key={payment.id} className={styles.kvRow}>
                <span>
                  {isEn
                    ? <><bdi>{payment.branch_name}</bdi> · <bdi dir="ltr">{payment.reference}</bdi> ({timeText(payment.time, isEn)})</>
                    : <><bdi>{payment.branch_name}</bdi> · دفعة <bdi dir="ltr">{payment.reference}</bdi> ({timeText(payment.time, isEn)})</>}
                </span>
                <strong className={styles.amountOut}>−{formatMoney(payment.amount, lang)}</strong>
              </div>
            ))
          ) : (
            <div className={styles.kvRow}>
              <span>{isEn ? 'No settlement payments dispatched to branches today.' : 'لم تُدفع أي تسديدات للفروع اليوم بعد.'}</span>
              <strong>{formatMoney(0, lang)}</strong>
            </div>
          )}
          <div className={`${styles.kvRow} ${styles.kvRowSubtotal}`}>
            <span>{isEn ? 'Total Paid to Branches Today' : 'إجمالي المدفوع للفروع اليوم'}</span>
            <strong className={Number(t.paid_to_branches_today || 0) > 0 ? styles.amountOut : ''}>
              {Number(t.paid_to_branches_today || 0) > 0 ? `−${formatMoney(t.paid_to_branches_today, lang)}` : formatMoney(0, lang)}
            </strong>
          </div>
        </div>
      </div>

      <ManagementMovementsStatementSection movements={managementMovements} netImpact={netManagement} lang={lang} isEn={isEn} />

      <div className={styles.acctFinalCard} data-testid="online-treasury-section-3">
        <div className={styles.acctFinalTop}>
          <span className={styles.acctFinalLabel}>
            {isEn ? '3. Final Calculated Online Treasury Balance' : '3. الناتج النهائي لخزينة الأونلاين (الرصيد المحسوب النهائي)'}
          </span>
          <span className={styles.acctFinalValue}>{balanceText(site, lang)}</span>
        </div>
        <div className={styles.acctFinalFormula}>
          {isolateMoney(hasManagementMovements
            ? (isEn
                ? `Section 1 (${formatMoney(t.subtotal_before_branch_settlements, lang)}) - Paid to Branches (${formatMoney(t.paid_to_branches_today, lang)}) + Net Management (${formatSignedMoney(netManagement, lang)}) = ${balanceText(site, lang)}`
                : `مجموع القسم 1 (${formatMoney(t.subtotal_before_branch_settlements, lang)}) - المدفوع للفروع (${formatMoney(t.paid_to_branches_today, lang)}) + صافي حركات الإدارة (${formatSignedMoney(netManagement, lang)}) = ${balanceText(site, lang)}`)
            : (isEn
                ? `Section 1 Subtotal (${formatMoney(t.subtotal_before_branch_settlements, lang)}) - Total Paid to Branches Today (${formatMoney(t.paid_to_branches_today, lang)}) = ${balanceText(site, lang)}`
                : `مجموع القسم 1 (${formatMoney(t.subtotal_before_branch_settlements, lang)}) - إجمالي المدفوع للفروع اليوم (${formatMoney(t.paid_to_branches_today, lang)}) = ${balanceText(site, lang)}`))}
        </div>
        <div className={`${styles.railRow} ${styles.railRowGoldRule}`}>
          <span className={styles.textSmInk}>
            {isEn ? 'Latest Physical Cash Count Status' : 'حالة آخر عدّ فعلي للخزينة'}
          </span>
          <span className={`${styles.pill} ${pillClass(cashStatus.tone)}`} data-testid="popup-cash-count-status">
            {isolateMoney(cashStatus.detail)}
          </span>
        </div>
      </div>
    </>
  );
}

function CashMovementsAccordion({ icons, site, lang, isEn, onReverse }) {
  const { ChevronUp, ChevronDown, Undo2 } = icons;
  const [open, setOpen] = useState(false);
  const orderedMovements = useMemo(
    () => sortMovementsChronologically(site?.movements || []),
    [site?.movements],
  );
  const managementById = useMemo(
    () => new Map((site?.treasury?.management_movements || []).map((mv) => [mv.id, mv])),
    [site?.treasury?.management_movements],
  );

  return (
    <div className={styles.movementsSection}>
      <button
        type="button"
        className={`${styles.cashLogToggle} ${open ? styles.cashLogToggleOpen : ''}`}
        aria-expanded={open}
        data-testid="cash-movements-toggle"
        onClick={() => setOpen((current) => !current)}
      >
        <div>
          <div className={styles.cashLogTitleRow}>
            <span className={styles.cashLogTitle}>
              {isEn ? "Today's Cash Treasury Movements" : 'حركات الخزينة النقدية اليوم'}
            </span>
            <span className={`${styles.pill} ${styles.pillNeutral} ${styles.num}`}>
              {formatNum(orderedMovements.length)}
            </span>
          </div>
          <div className={styles.cashLogSub}>
            {isEn
              ? 'Chronological oldest-to-newest cash inflows and outflows behind treasury balance (separate from the inventory Daily Log)'
              : 'حركة النقد الداخلة والخارجة من الأقدم إلى الأحدث لتفسير رصيد الخزينة وفروقات العدّ (مستقلة عن «السجل اليومي» للمخزون)'}
          </div>
        </div>
        {open ? <ChevronUp size={18} aria-hidden="true" /> : <ChevronDown size={18} aria-hidden="true" />}
      </button>

      {open ? (
        <div className={styles.cashLogBody} data-testid="cash-movements-list">
          {orderedMovements.length > 0 ? orderedMovements.map((mv) => {
            const managementMeta = managementMovementMeta(mv.type);
            const management = managementMeta ? managementById.get(`${mv.type}-${mv.source_id}`) : null;
            const description = isEn ? mv.description_en : mv.description_ar;
            // Admin only (prototype CashMovementsAccordion): reverse an unreversed management operation in place.
            const canReverse = typeof onReverse === 'function'
              && Boolean(management?.movement_id)
              && !management?.reversed_by
              && management?.type !== 'movement_reversal';
            return (
              <div key={mv.id} className={styles.movementItem} data-testid="cash-movement-item">
                <div className={styles.adminMovementBody}>
                  {managementMeta ? (
                    <div className={styles.adminMovementTitle}>
                      <span className={`${styles.pill} ${pillClass(managementMeta.tone)}`}>
                        {isEn ? managementMeta.en : managementMeta.ar}
                      </span>
                      {management?.reversed_by ? (
                        <span className={`${styles.pill} ${styles.pillNeutral}`}>
                          {isEn ? 'Reversed' : 'معكوسة'} · <bdi>{management.reversed_by}</bdi>
                        </span>
                      ) : null}
                    </div>
                  ) : null}
                  <div className={styles.movementDesc} dir={management?.note ? 'auto' : undefined}>{management?.note || description}</div>
                  <div className={styles.movementMeta}>
                    <bdi dir="ltr">{mv.reference}</bdi> · {timeText(mv.time, isEn)}
                    {management?.recorded_by ? <> · <bdi>{management.recorded_by}</bdi></> : ''}
                  </div>
                </div>
                <div className={styles.movementSide}>
                  <span className={`${styles.movementAmount} ${mv.direction === 'incoming' ? styles.amountIn : styles.amountOut}`}>
                    {mv.direction === 'incoming' ? '+' : '−'}{formatMoney(mv.amount, lang)}
                  </span>
                  {canReverse ? (
                    <button
                      type="button"
                      className={styles.reverseBtn}
                      data-testid={`reverse-movement-${management.reference}`}
                      onClick={() => onReverse(management, site)}
                    >
                      <Undo2 size={12} aria-hidden="true" />
                      <span>{isEn ? 'Reverse' : 'عكس حركة'}</span>
                    </button>
                  ) : null}
                </div>
              </div>
            );
          }) : (
            <p className={styles.stateBox}>
              {isEn ? 'No cash movements recorded for this store today.' : 'لا توجد حركات نقدية مسجّلة لهذا المتجر اليوم.'}
            </p>
          )}
        </div>
      ) : null}
    </div>
  );
}

function BranchReceivablesTable({ icons, receivables, lang, isEn, onOpenReceivables }) {
  const { Store } = icons;
  return (
    <section className={styles.panel} aria-labelledby="online-rec-table-heading">
      <div className={styles.panelHead}>
        <div>
          <h2 id="online-rec-table-heading" className={styles.panelTitle}>
            {isEn ? 'Branch Receivables Breakdown' : 'تفصيل مستحقات الفروع على الأونلاين'}
          </h2>
          <p className={styles.panelHint}>
            {isEn
              ? 'Remaining receivables owed to each branch (kept separate from the Online treasury popup). Amounts under verification cannot be re-dispatched.'
              : 'المستحقات المتبقية لكل فرع على الأونلاين (منفصلة عن معادلة خزينة اليوم). المبالغ الظاهرة «قيد التحقق» لا يمكن إعادة إرسالها حتى قرار مدير المتاجر.'}
          </p>
        </div>
      </div>
      <div className={styles.tableWrap}>
        <table className={`${styles.dataTable} ${styles.receivablesTable}`} data-testid="branch-receivables-table">
          <thead>
            <tr>
              <th>{isEn ? 'Branch' : 'الفرع'}</th>
              <th>{isEn ? 'Total Receivable' : 'إجمالي المستحق'}</th>
              <th>{isEn ? 'Available to Settle' : 'متاح للتسديد'}</th>
              <th>{isEn ? 'In Transit' : 'بالطريق'}</th>
              <th>{isEn ? 'Under Verification' : 'قيد التحقق'}</th>
              <th>{isEn ? 'Action' : 'إجراء'}</th>
            </tr>
          </thead>
          <tbody>
            {receivables.length > 0 ? receivables.map((b) => (
              <tr key={b.store_id}>
                <td>
                  <div className={styles.siteNameInner}>
                    <Store size={15} aria-hidden="true" />
                    <span><bdi>{b.store_name}</bdi></span>
                  </div>
                </td>
                <td><strong className={styles.num}>{formatMoney(branchDueAmount(b), lang)}</strong></td>
                <td><bdi dir="ltr" className={styles.num}>{formatMoney(b.available_amount, lang)}</bdi></td>
                <td>
                  {Number(b.in_transit_amount || 0) > 0
                    ? <span className={`${styles.pill} ${styles.pillInfo} ${styles.num}`}>{formatMoney(b.in_transit_amount, lang)}</span>
                    : formatMoney(0, lang)}
                </td>
                <td>
                  {Number(b.under_review_amount || 0) > 0
                    ? <span className={`${styles.pill} ${styles.pillWarning} ${styles.num}`}>{formatMoney(b.under_review_amount, lang)}</span>
                    : formatMoney(0, lang)}
                </td>
                <td>
                  <button
                    type="button"
                    className={`${styles.secondaryBtn} ${styles.smallBtn}`}
                    disabled={Number(b.available_amount || 0) <= 0}
                    onClick={() => onOpenReceivables(b.store_id)}
                  >
                    {isEn ? 'Send Payment' : 'إرسال دفعة'}
                  </button>
                </td>
              </tr>
            )) : (
              <tr>
                <td colSpan={6} className={styles.stateBox}>
                  {isEn ? 'No physical branches registered.' : 'لا توجد فروع حضورية مسجّلة.'}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function SitesAuditTable({ icons, sites, lang, isEn, onAuditSite, onWithdrawSite }) {
  const { Store, Eye, ArrowDownToLine } = icons;
  const canWithdraw = typeof onWithdrawSite === 'function';
  return (
    <section className={styles.panel} aria-labelledby="admin-sites-heading">
      <div className={styles.panelHead}>
        <div>
          <h2 id="admin-sites-heading" className={styles.panelTitle}>
            {isEn
              ? `Stores Comparison & Audit (${formatNum(sites.length)})`
              : `مقارنة المتاجر والأفرع وتدقيق حركتها (${formatNum(sites.length)})`}
          </h2>
          <p className={styles.panelHint}>
            {isEn
              ? 'Online COD cash and physical branches only. The Central Warehouse and Management Treasury are excluded. Select a figure to audit a store.'
              : 'خزينة الأونلاين النقدية والفروع الحضورية فقط، دون المستودع المركزي وخزينة الإدارة. اضغط على أي رقم أو زر «تدقيق» لعرض كشف المتجر.'}
          </p>
        </div>
      </div>
      <div className={styles.tableWrap}>
        <table className={`${styles.dataTable} ${styles.sitesAuditTable}`} data-testid="admin-sites-table">
          <thead>
            <tr>
              <th>{isEn ? 'Store / Branch' : 'المتجر / الفرع'}</th>
              <th>{isEn ? 'Today Sales' : 'مبيعات اليوم'}</th>
              <th>{isEn ? 'Direct Refunds' : 'الإرجاعات المباشرة'}</th>
              <th>{isEn ? 'Treasury' : 'الخزينة المحسوبة'}</th>
              <th>{isEn ? 'Cash Count' : 'العدّ الفعلي'}</th>
              <th>{isEn ? 'Receivable' : 'المستحق'}</th>
              <th>{canWithdraw ? (isEn ? 'Actions' : 'الإجراءات') : (isEn ? 'Audit' : 'التدقيق')}</th>
            </tr>
          </thead>
          <tbody>
            {sites.map((site) => {
              const cashStatus = describeCashCountStatus(site, lang);
              // «المستحق» = receivable less the payout in transit (owner 2026-12-18); a shortfall under review stays in it.
              const rec = branchDueAmount(site.receivables);
              const verify = Number(site.receivables?.under_review_amount || 0);
              const refunds = site.kind === 'online'
                ? site.treasury?.direct_shipping_refunds
                : (Number(site.treasury?.online_returns_paid || 0) + Number(site.treasury?.pos_returns || 0));
              return (
                <tr key={site.store_id} data-site-kind={site.kind} data-testid={`admin-site-row-${site.store_id}`}>
                  <td>
                    <div className={styles.siteNameInner}>
                      <Store size={15} aria-hidden="true" />
                      <span><bdi>{storeDisplayName(site, isEn)}</bdi></span>
                      {site.kind === 'online' ? (
                        <span className={`${styles.pill} ${styles.pillInfo}`}>{isEn ? 'COD Cash' : 'أونلاين COD'}</span>
                      ) : null}
                    </div>
                  </td>
                  <td>
                    <button type="button" className={styles.tableMetricBtn} onClick={() => onAuditSite(site.store_id)}>
                      {formatMoney(site.sales?.today_sales, lang)}
                    </button>
                  </td>
                  <td>
                    <button type="button" className={styles.tableMetricBtn} onClick={() => onAuditSite(site.store_id)}>
                      {formatMoney(refunds, lang)}
                    </button>
                  </td>
                  <td>
                    <button type="button" className={styles.tableMetricBtn} onClick={() => onAuditSite(site.store_id)}>
                      {balanceText(site, lang)}
                    </button>
                  </td>
                  <td>
                    <span className={`${styles.pill} ${pillClass(cashStatus.tone)}`}>
                      {isolateMoney(cashStatus.pill)}
                    </span>
                  </td>
                  <td>
                    {rec > 0 ? (
                      <div className={styles.cellInlineWrap}>
                        <strong className={styles.num}>{formatMoney(rec, lang)}</strong>
                        {verify > 0 ? (
                          <span className={`${styles.pill} ${styles.pillWarning}`}>
                            {isEn ? 'Verify' : 'تحقق'} <bdi dir="ltr">{formatMoney(verify, lang)}</bdi>
                          </span>
                        ) : null}
                      </div>
                    ) : <span className={styles.num}>{formatMoney(0, lang)}</span>}
                  </td>
                  <td>
                    <div className={styles.tableActionsRow}>
                      {canWithdraw ? (
                        <button
                          type="button"
                          className={`${styles.primaryBtn} ${styles.smallBtn}`}
                          data-testid={`withdraw-site-${site.store_id}`}
                          disabled={toCents(site.treasury?.calculated_balance) <= 0}
                          onClick={() => onWithdrawSite(site.store_id)}
                        >
                          <ArrowDownToLine size={13} aria-hidden="true" />
                          <span>{isEn ? 'Withdraw' : 'سحب نقد'}</span>
                        </button>
                      ) : null}
                      <button
                        type="button"
                        className={`${styles.secondaryBtn} ${styles.smallBtn}`}
                        data-testid={`audit-site-${site.store_id}`}
                        onClick={() => onAuditSite(site.store_id)}
                      >
                        <Eye size={13} aria-hidden="true" />
                        <span>{isEn ? 'Audit' : 'تدقيق'}</span>
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}

// SplitWorkbenchHome (R-HOME, fd5a5ef1). The page closes the active task after a successful operation.
function WorkbenchTasks({
  icons, role, lang, allTasks, expandedTaskId, setExpandedTaskId, drafts, onType, busy, onAction, onNavigate, onAuditSite,
}) {
  const { ChevronDown, ChevronUp } = icons;
  const isEn = lang === 'en';
  const roleCopy = ROLE_COPY[role][lang];
  // Not in the address: an address change asks about the text typed in the home's own fields.
  const [taskFilter, setTaskFilter] = useState('all');
  const filterCategories = useMemo(() => {
    const counts = allTasks.reduce((acc, item) => {
      acc[item.category] = (acc[item.category] || 0) + 1;
      return acc;
    }, {});
    if (role === 'branch') {
      return [
        { id: 'all', ar: 'الكل', en: 'All', count: allTasks.length },
        { id: 'settlement', ar: 'دفعات', en: 'Settlements', count: counts.settlement || 0 },
        { id: 'transfer', ar: 'تحويلات', en: 'Transfers', count: counts.transfer || 0 },
        { id: 'fulfillment', ar: 'تجهيز أونلاين', en: 'Online Handoff', count: counts.fulfillment || 0 },
      ];
    }
    if (role === 'online') {
      return [
        { id: 'all', ar: 'الكل', en: 'All', count: allTasks.length },
        { id: 'incoming', ar: 'قطع واردة', en: 'Incoming', count: counts.incoming || 0 },
        { id: 'shipping', ar: 'جاهز للشحن', en: 'Ready to Ship', count: counts.shipping || 0 },
        { id: 'review', ar: 'مراجعة منتجات', en: 'Product Reviews', count: counts.review || 0 },
        { id: 'settlement', ar: 'تسديد فروع', en: 'Settlements', count: counts.settlement || 0 },
      ];
    }
    return [
      { id: 'all', ar: 'الكل', en: 'All', count: allTasks.length },
      { id: 'intervention', ar: 'فروقات وتدخل', en: 'Discrepancies', count: counts.intervention || 0 },
      { id: 'operations', ar: 'مهام تشغيلية', en: 'Operations', count: counts.operations || 0 },
    ];
  }, [role, allTasks]);

  const scopedTasks = useMemo(() => {
    if (taskFilter === 'all') return allTasks;
    return allTasks.filter((t) => t.category === taskFilter);
  }, [allTasks, taskFilter]);

  const urgentTasks = role === 'admin' ? scopedTasks.filter((t) => t.category === 'intervention') : [];
  const otherTasks = role === 'admin' ? scopedTasks.filter((t) => t.category !== 'intervention') : scopedTasks;

  function renderExpandableTask(task) {
    const isOpen = expandedTaskId === task.id;
    const tone = taskToneFor(task);
    const tCopy = task[lang] || task.ar;
    return (
      <div key={task.id} className={styles.expandableItem} data-testid={`dashboard-task-${task.key}`}>
        <button
          type="button"
          className={`${styles.expandTrigger} ${isOpen ? styles.expandTriggerOpen : ''}`}
          aria-expanded={isOpen}
          data-testid={`dashboard-task-item-${task.item_id}`}
          onClick={() => setExpandedTaskId(isOpen ? null : task.id)}
        >
          <div className={styles.taskRowMain}>
            <span className={`${styles.taskIconBox} ${tone === 'danger' ? styles.taskIconUrgent : tone === 'warning' ? styles.taskIconHigh : ''}`}>
              <TaskGlyph icons={icons} category={task.category} size={17} />
            </span>
            <div className={styles.taskCopy}>
              <div className={styles.taskTopLine}>
                <span className={styles.taskRef}><bdi dir="ltr" translate="no">{task.ref}</bdi></span>
                <span className={`${styles.pill} ${pillClass(tone)}`}>{tCopy.type_label}</span>
                {task.time ? <bdi className={styles.taskTime}>{timeText(task.time, isEn)}</bdi> : null}
              </div>
              <div className={styles.taskTitle}><bdi>{isolateMoney(tCopy.title)}</bdi></div>
              <div className={styles.taskSub}><bdi>{isolateMoney(tCopy.subtitle)}</bdi></div>
            </div>
          </div>
          {isOpen ? <ChevronUp size={18} aria-hidden="true" /> : <ChevronDown size={18} aria-hidden="true" />}
        </button>

        {isOpen ? (
          <TaskExecutionControls
            task={task}
            lang={lang}
            isEn={isEn}
            icons={icons}
            drafts={drafts}
            onType={onType}
            busy={busy}
            onAction={(actionType, payload) => onAction(actionType, payload, task.id)}
            onNavigate={onNavigate}
            onAuditSite={onAuditSite}
          />
        ) : null}
      </div>
    );
  }

  return (
    // A folded task keeps its typed text, so the mark stands here and not on the open task.
    <section className={styles.panel} aria-labelledby="home-tasks-heading" data-edited={allTasks.some((task) => isTaskEdited(drafts, task))}>
      <div className={styles.panelHead}>
        <div>
          <div className={styles.panelTitleRow}>
            <h2 id="home-tasks-heading" className={styles.panelTitle}>{roleCopy.tasksTitle}</h2>
            <span className={`${styles.pill} ${styles.countPill} centred-digits ${scopedTasks.length > 0 ? (role === 'admin' && urgentTasks.length > 0 ? styles.pillDanger : styles.pillGold) : styles.pillSuccess} ${styles.num}`}>
              {formatNum(scopedTasks.length)}
            </span>
          </div>
          <p className={styles.panelHint}>{roleCopy.tasksHint}</p>
        </div>
        <div className={styles.filterChips} role="group" aria-label={isEn ? 'Filter tasks' : 'تصفية المهام'}>
          {filterCategories.map((cat) => (
            <button
              key={cat.id}
              type="button"
              className={`${look.chip} ${styles.chip}`}
              aria-pressed={taskFilter === cat.id}
              onClick={() => setTaskFilter(cat.id)}
            >
              <span>{isEn ? cat.en : cat.ar}</span>
              <span className={look.chipCount}>{formatNum(cat.count)}</span>
            </button>
          ))}
        </div>
      </div>

      {scopedTasks.length === 0 ? (
        <EmptyQueueState icons={icons} role={role} isEn={isEn} />
      ) : role === 'admin' ? (
        <div>
          {urgentTasks.length > 0 ? (
            <>
              <div className={styles.taskSectionLabel}>
                <span>{isEn ? 'Open Discrepancies & Escalations' : 'فروقات وحالات تدخل مفتوحة'}</span>
                <span className={`${styles.pill} ${styles.countPill} centred-digits ${styles.pillDanger} ${styles.num}`}>{formatNum(urgentTasks.length)}</span>
              </div>
              {urgentTasks.map(renderExpandableTask)}
            </>
          ) : null}
          {otherTasks.length > 0 ? (
            <>
              <div className={styles.taskSectionLabel}>
                <span>{isEn ? 'Operational Tasks Waiting for Management Action' : 'مهام تشغيلية بانتظار إجراء الإدارة'}</span>
                <span className={`${styles.pill} ${styles.countPill} centred-digits ${styles.pillNeutral} ${styles.num}`}>{formatNum(otherTasks.length)}</span>
              </div>
              {otherTasks.map(renderExpandableTask)}
            </>
          ) : null}
        </div>
      ) : (
        <div>{scopedTasks.map(renderExpandableTask)}</div>
      )}
    </section>
  );
}

function TaskExecutionControls({ icons, task, lang, isEn, drafts, onType, busy, onAction, onNavigate, onAuditSite }) {
  const { Send, Eye } = icons;
  const payload = task.action_payload || {};
  const countedCash = taskField(drafts, task, 'cash');
  const setCountedCash = (text) => onType(task, 'cash', text);

  return <div className={styles.inlineActionPane}>{controls()}</div>;

  function controls() {
    if (task.action_type === 'confirm_settlement_receipt') {
      const expected = Number(payload.outstanding_amount || payload.sent_amount || 0);
      const limits = { zero: true, max: expected };
      const counted = isMoneyAmount(countedCash, limits);
      const val = Number(countedCash) || 0;
      const shortfall = Math.max(0, expected - val);
      return (
        <>
          <div className={styles.formRow}>
            <div className={styles.field}>
              <label htmlFor={`recv-${task.id}`}>
                {isolateMoney(isEn ? `Actual Amount Counted (Remaining: ${formatMoney(expected, lang)})` : `المبلغ المعدود فعلياً (المتبقي: ${formatMoney(expected, lang)})`)}
              </label>
              <AmountInput id={`recv-${task.id}`} name="received_amount" value={countedCash} limits={limits} isEn={isEn} busy={busy} onChange={setCountedCash} />
            </div>
            <button
              type="button"
              className={styles.primaryBtn}
              disabled={busy || !counted}
              onClick={() => onAction('confirm_settlement_receipt', { settlementId: payload.settlement_id, amount: countedCash })}
            >
              {isEn ? 'Confirm Receipt' : 'تأكيد الاستلام'}
            </button>
            <button
              type="button"
              className={styles.secondaryBtn}
              onClick={() => onNavigate(task.destination, task.options)}
            >
              {isEn ? 'Open Record' : 'فتح السجل'}
            </button>
          </div>
          {!counted ? null : shortfall > 0 ? (
            <div className={`${styles.varianceNotice} ${styles.varianceDiff}`}>
              {isolateMoney(isEn
                ? `Shortfall of ${formatMoney(shortfall, lang)} will remain in Receivable as "Under Verification" and notify Stores Manager.`
                : `سيُضاف ${formatMoney(val, lang)} لداخل الخزينة ويبقى فرق ${formatMoney(shortfall, lang)} «قيد التحقق» مع إشعار مدير المتاجر.`)}
            </div>
          ) : (
            <div className={`${styles.varianceNotice} ${styles.varianceMatch}`}>
              {isolateMoney(isEn
                ? `Full match: ${formatMoney(val, lang)} will be added to branch inflows and reduce receivable.`
                : `مطابق للمبلغ المتبقي: سيُضاف ${formatMoney(val, lang)} إلى داخل خزينة الفرع وينخفض المستحق بالقيمة نفسها.`)}
            </div>
          )}
        </>
      );
    }

    if (task.action_type === 'send_settlement') {
      const maxAvail = Number(payload.available_amount || 0);
      return (
        <div className={styles.formRow}>
          <div className={styles.field}>
            <label htmlFor={`send-${task.id}`}>
              {isolateMoney(isEn ? `Payment Amount (Available: ${formatMoney(maxAvail, lang)})` : `قيمة الدفعة المدفوعة للفرع (المتاح: ${formatMoney(maxAvail, lang)})`)}
            </label>
            <AmountInput id={`send-${task.id}`} name="settlement_amount" value={countedCash} limits={{ max: maxAvail }} isEn={isEn} busy={busy} onChange={setCountedCash} />
          </div>
          <button
            type="button"
            className={styles.primaryBtn}
            disabled={busy || !isMoneyAmount(countedCash, { max: maxAvail })}
            onClick={() => onAction('send_settlement', { branchStoreId: payload.branch_store_id, amount: countedCash })}
          >
            <Send size={15} aria-hidden="true" />
            <span>{isEn ? 'Confirm Dispatch' : 'تأكيد دفع وإرسال الدفعة'}</span>
          </button>
        </div>
      );
    }

    if (task.action_type === 'resolve_settlement_shortfall') {
      const outstanding = payload.outstanding_amount || '0.00';
      const reason = taskField(drafts, task, 'reason');
      return (
        <div className={styles.stack10}>
          <p className={styles.textSmMuted}>
            {isolateMoney(isEn
              ? `If the missing ${formatMoney(outstanding, lang)} arrives later, confirm receipt on this payment. If it will not arrive, record the reason so Online can send a new payment.`
              : `إذا وصلت الدفعة الناقصة (${formatMoney(outstanding, lang)}) لاحقاً، أكّد استلامها على الدفعة نفسها. إذا ثبت أنها لن تصل، سجّل السبب لتصبح متاحة للتسديد بدفعة جديدة.`)}
          </p>
          <div className={styles.field}>
            <label htmlFor={`reason-${task.id}`}>
              {isEn ? 'Verification note (required if releasing shortfall)' : 'سبب التحقق (مطلوب عند تثبيت أن المبلغ لن يصل)'}
            </label>
            <input
              dir="auto"
              id={`reason-${task.id}`}
              name="reason"
              autoComplete="off"
              type="text"
              className={styles.input}
              value={reason}
              disabled={busy}
              placeholder={isEn ? 'e.g. Verified missing in transit…' : 'مثال: ثبت النقص بعد المراجعة…'}
              onChange={(e) => onType(task, 'reason', e.target.value)}
            />
          </div>
          <div className={styles.rowWrap8}>
            <button
              type="button"
              className={styles.primaryBtn}
              disabled={busy || !reason.trim()}
              onClick={() => onAction('resolve_settlement_shortfall', {
                settlementId: payload.settlement_id,
                outcome: 'not_arriving',
                amount: outstanding,
                reason: reason.trim(),
              })}
            >
              {isolateMoney(isEn ? `Will Not Arrive (Re-open ${formatMoney(outstanding, lang)})` : `ثبت أنها لن تصل (إتاحة ${formatMoney(outstanding, lang)})`)}
            </button>
            <button
              type="button"
              className={styles.secondaryBtn}
              disabled={busy}
              onClick={() => onAction('resolve_settlement_shortfall', {
                settlementId: payload.settlement_id,
                outcome: 'received_later',
                amount: outstanding,
              })}
            >
              {isolateMoney(isEn ? `Confirm Late Receipt (${formatMoney(outstanding, lang)})` : `تأكيد وصولها لاحقاً (${formatMoney(outstanding, lang)})`)}
            </button>
            <button
              type="button"
              className={styles.secondaryBtn}
              data-testid={`open-task-detail-${task.item_id}`}
              onClick={() => onNavigate(task.destination, task.options)}
            >
              {isEn ? 'Open Full Record' : 'فتح السجل الكامل'}
            </button>
          </div>
        </div>
      );
    }

    if (task.action_type === 'audit_site') {
      return (
        <div className={styles.rowWrap8}>
          <button
            type="button"
            className={styles.primaryBtn}
            onClick={() => onAuditSite(payload.store_id)}
          >
            <Eye size={15} aria-hidden="true" />
            <span>{task[lang].cta}</span>
          </button>
          <button
            type="button"
            className={styles.secondaryBtn}
            onClick={() => onNavigate(task.destination, task.options)}
          >
            {isEn ? 'Open Financial Reports' : 'فتح التقارير المالية'}
          </button>
        </div>
      );
    }

    if (task.action_type === 'receive_transfer') {
      const sentQty = Number(payload.sent_quantity || 1);
      const countedQty = taskField(drafts, task, 'quantity');
      return (
        <div className={styles.formRow}>
          <div className={styles.field}>
            <label htmlFor={`qty-${task.id}`}>
              {isEn ? `Counted Units (Sent: ${formatNum(sentQty)})` : `الكمية المعدودة فعلياً (المرسل: ${formatNum(sentQty)})`}
            </label>
            <input
              id={`qty-${task.id}`}
              name="received_quantity"
              autoComplete="off"
              inputMode="numeric"
              type="number"
              min="0"
              max={sentQty}
              className={styles.input}
              value={countedQty}
              disabled={busy}
              onChange={(e) => onType(task, 'quantity', e.target.value)}
            />
          </div>
          <button
            type="button"
            className={styles.primaryBtn}
            disabled={busy}
            onClick={() => onAction('receive_transfer', { transferId: payload.transfer_id, quantity: Number(countedQty) })}
          >
            {isEn ? 'Confirm Counted Receipt' : 'تأكيد العدّ والاستلام'}
          </button>
        </div>
      );
    }

    const isShipping = task.action_type === 'ship_order';
    const shippingText = taskField(drafts, task, 'shippingPrice');
    const agreedShippingPrice = isMoneyAmount(shippingText, { max: payload.max_agreed_shipping_price }) ? shippingText : null;
    const isInlineSimpleAction = [
      'ship_transfer',
      'handoff_allocation',
      'receive_allocation',
      'ship_order',
      'handoff_warehouse_allocation',
    ].includes(task.action_type);

    return (
      <div className={styles.rowBetweenWrap}>
        <span className={styles.textSmMuted}>
          {isEn ? `Target screen: ${task.en.destination}` : `السجل المرتبط: ${task.ar.destination}`}
        </span>
        {isShipping && (
          <ShippingPriceField english={isEn} disabled={busy} maximum={payload.max_agreed_shipping_price} initialText={shippingText} onPrice={(_, text) => onType(task, 'shippingPrice', text)} />
        )}
        <div className={styles.rowWrap8}>
          {isInlineSimpleAction ? (
            <button
              type="button"
              className={styles.primaryBtn}
              disabled={busy || (isShipping && !agreedShippingPrice)}
              onClick={() => onAction(task.action_type, isShipping ? { ...payload, agreedShippingPrice } : payload)}
            >
              {task[lang].cta}
            </button>
          ) : null}
          <button
            type="button"
            className={isInlineSimpleAction ? styles.secondaryBtn : styles.primaryBtn}
            data-testid={`open-task-detail-${task.item_id}`}
            onClick={() => onNavigate(task.destination, task.options)}
          >
            <span>{isInlineSimpleAction ? (isEn ? 'Open Record' : 'فتح السجل') : task[lang].cta}</span>
            <DirectionalArrow icons={icons} isEn={isEn} size={14} />
          </button>
        </div>
      </div>
    );
  }
}

function CenteredPopupModal({
  icons,
  modal,
  saveError,
  onClose,
  role,
  lang,
  isEn,
  businessDate,
  sites,
  siteMap,
  receivables,
  busy,
  onSwitchSite,
  onSaveCashCount,
  onSendSettlement,
  onWithdrawSite,
  onReverseMovement,
}) {
  const { ArrowDownToLine, ChevronDown, Send } = icons;
  const dialogRef = useRef(null);
  // Choose once on open. A live refresh must never redirect an edited payment to another branch.
  const [settleSiteId, setSettleSiteId] = useState(() => {
    const payable = receivables.find((branch) => toCents(branch.available_amount) > 0);
    return String(modal.focusSiteId ?? payable?.store_id ?? receivables[0]?.store_id ?? '');
  });
  const selectedRec = receivables.find((branch) => String(branch.store_id) === settleSiteId);
  const [settleDraft, setSettleDraft] = useState(null);
  const available = String(selectedRec?.available_amount ?? '');
  const settleAmount = settleDraft ?? available;
  const [count, setCount] = useState('');
  const edited = count !== '' || settleAmount !== available;
  const { asking, requestClose } = useUnsavedChanges(edited, onClose);

  const onKeyDown = useEffectEvent((e) => {
    // The discard question is open above this popup and takes the keys itself.
    if (asking || e.target instanceof HTMLOptionElement) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      requestClose();
      return;
    }
    if (e.key !== 'Tab' || !dialogRef.current) return;
    const focusables = Array.from(
      dialogRef.current.querySelectorAll('button:not(:disabled), [href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])'),
    );
    if (focusables.length === 0) return;
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  });

  useEffect(() => {
    const previouslyFocused = document.activeElement;
    const dialogEl = dialogRef.current;
    if (dialogEl) {
      const focusables = dialogEl.querySelectorAll('button:not(:disabled), [href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])');
      if (focusables.length > 0) focusables[0].focus();
    }

    const listen = (event) => onKeyDown(event);
    document.addEventListener('keydown', listen);
    return () => {
      document.removeEventListener('keydown', listen);
      if (previouslyFocused && typeof previouslyFocused.focus === 'function') {
        previouslyFocused.focus();
      }
    };
  }, [modal.type, modal.siteId]);

  let title = '';
  let subtitle = '';
  let compact = false;
  let body = null;
  let footer = null;
  const displayDate = formatBusinessDate(businessDate);

  if (modal.type === 'cashCount') {
    const site = siteMap[modal.siteId] || sites[0];
    if (!site) return null;
    const t = site.treasury || {};
    const cashStatus = describeCashCountStatus(site, lang);
    title = isEn ? 'Record Physical Cash Count' : 'تسجيل العدّ الفعلي للخزينة';
    subtitle = <><bdi>{storeDisplayName(site, isEn)}</bdi> · {displayDate}</>;
    compact = true;
    body = (
      <>
        <div className={styles.kvList}>
          {site.kind === 'branch' ? (
            <>
              <div className={styles.kvRow}>
                <span>{isEn ? 'Sec 1: Branch Before Online' : 'القسم 1: خزينة الفرع قبل الأونلاين'}</span>
                <strong>{formatMoney(t.branch_subtotal_before_online, lang)}</strong>
              </div>
              <div className={styles.kvRow}>
                <span>{isEn ? 'Sec 2: Net Online Movements' : 'القسم 2: صافي حركات الأونلاين اليوم'}</span>
                <strong className={Number(t.net_online_impact || 0) < 0 ? styles.amountOut : styles.amountIn}>
                  {formatSignedMoney(t.net_online_impact, lang)}
                </strong>
              </div>
            </>
          ) : (
            <>
              <div className={styles.kvRow}>
                <span>{isEn ? 'Sec 1: Online Before Branch Settlements' : 'القسم 1: الأونلاين قبل تسديدات الفروع'}</span>
                <strong>{formatMoney(t.subtotal_before_branch_settlements, lang)}</strong>
              </div>
              <div className={styles.kvRow}>
                <span>{isEn ? 'Sec 2: Paid to Branches Today' : 'القسم 2: المدفوع للفروع اليوم'}</span>
                <strong className={styles.amountOut}>−{formatMoney(t.paid_to_branches_today, lang)}</strong>
              </div>
            </>
          )}
          {(t.management_movements || []).length > 0 ? (
            <div className={styles.kvRow}>
              <span>{isEn ? 'Management Movements Today' : 'صافي حركات الإدارة اليوم'}</span>
              <strong className={Number(t.net_management_impact || 0) < 0 ? styles.amountOut : styles.amountIn}>
                {formatSignedMoney(t.net_management_impact, lang)}
              </strong>
            </div>
          ) : null}
          <div className={`${styles.kvRow} ${styles.kvRowSubtotal}`}>
            <span>{isEn ? 'Calculated Balance Now' : 'الرصيد المحسوب حتى اللحظة'}</span>
            <strong>{balanceText(site, lang)}</strong>
          </div>
          <div className={styles.kvRow}>
            <span>{isEn ? 'Latest Count Status' : 'حالة آخر عدّ فعلي'}</span>
            <span className={`${styles.pill} ${pillClass(cashStatus.tone)}`}>{isolateMoney(cashStatus.pill)}</span>
          </div>
        </div>
        <CashCountForm site={site} value={count} onChange={setCount} lang={lang} isEn={isEn} busy={busy} />
      </>
    );
    footer = <SaveCountButton site={site} value={count} isEn={isEn} busy={busy} onSave={onSaveCashCount} />;
  } else if (modal.type === 'receivables') {
    title = isEn ? 'Branch Receivables & Settlements' : 'مستحقات الفروع ودفعات التسديد';
    subtitle = isEn
      ? 'Payments deduct from Online treasury only when actually dispatched to the branch.'
      : 'دفعات التسديد تُخصم من خزينة الأونلاين عند الدفع الفعلي للفرع فقط وتظهر ضمن حركات الدفع اليوم.';
    compact = true;
    const maxAvail = Number(selectedRec?.available_amount || 0);
    if (role === 'online' && selectedRec) {
      footer = (
        <button
          type="button"
          className={styles.primaryBtn}
          disabled={busy || !isMoneyAmount(settleAmount, { max: maxAvail })}
          onClick={() => onSendSettlement(selectedRec.store_id, settleAmount)}
        >
          <Send size={15} aria-hidden="true" />
          <span>{isEn ? 'Confirm Payment' : 'تأكيد الدفع والإرسال'}</span>
        </button>
      );
    }
    body = (
      <>
        <div className={styles.kvList}>
          {(receivables || []).map((b) => (
            <div key={b.store_id} className={styles.kvRow}>
              <div>
                <strong className={styles.blockStrong}><bdi>{b.store_name}</bdi></strong>
                {/* The owed total is available + under review; money in transit is shown on its own (#76). */}
                <span className={`${styles.textXs} ${styles.blockStrong}`}>
                  {isEn ? 'Available' : 'متاح'} <bdi dir="ltr">{formatMoney(b.available_amount, lang)}</bdi>
                  {' · '}
                  {isEn ? 'Verify' : 'تحقق'} <bdi dir="ltr">{formatMoney(b.under_review_amount, lang)}</bdi>
                </span>
                <span className={styles.textXs}>
                  {isEn ? 'Transit' : 'بالطريق'} <bdi dir="ltr">{formatMoney(b.in_transit_amount, lang)}</bdi>
                </span>
              </div>
              <strong><bdi dir="ltr">{formatMoney(branchDueAmount(b), lang)}</bdi></strong>
            </div>
          ))}
        </div>

        {role === 'online' && selectedRec ? (
          <div className={styles.sectionDividerStack}>
            <h3 className={styles.subSectionHeading}>
              {isEn ? 'Pay & Dispatch New Settlement' : 'دفع وإرسال دفعة تسديد جديدة'}
            </h3>
            <div className={styles.field}>
              <label htmlFor="settle-branch-select">{isEn ? 'Target Branch' : 'الفرع المستلم'}</label>
              <div className={styles.selectWrap}>
                <select
                  id="settle-branch-select"
                  name="branch_store_id"
                  autoComplete="off"
                  className={styles.selectInput}
                  value={settleSiteId}
                  disabled={busy}
                  onChange={(e) => {
                    setSettleSiteId(e.target.value);
                    setSettleDraft(null);
                  }}
                >
                  {(receivables || []).map((b) => (
                    <option key={b.store_id} value={String(b.store_id)}>
                      {b.store_name} ({isEn ? 'Available' : 'متاح'}: {`\u2066${formatMoney(b.available_amount, lang)}\u2069`})
                    </option>
                  ))}
                </select>
                <ChevronDown size={16} className={styles.selectChevron} aria-hidden="true" />
              </div>
            </div>
            <div className={styles.formRow}>
              <div className={styles.field}>
                <label htmlFor="settle-amount-input">{isEn ? 'Amount to Pay' : 'قيمة الدفعة المدفوعة'}</label>
                <AmountInput
                  id="settle-amount-input"
                  name="amount"
                  value={settleAmount}
                  limits={{ max: maxAvail }}
                  untouched={settleAmount === available}
                  isEn={isEn}
                  busy={busy}
                  onChange={setSettleDraft}
                />
              </div>
            </div>
          </div>
        ) : null}
      </>
    );
  } else {
    const site = siteMap[modal.siteId] || sites[0];
    if (!site) return null;
    title = isEn ? <>Treasury &amp; Audit: <bdi>{storeDisplayName(site, true)}</bdi></> : <>تدقيق وكشف خزينة: <bdi>{site.store_name}</bdi></>;
    subtitle = isEn ? `Business day ${displayDate}` : `الحسابات اليومية ليوم ${displayDate}`;
    body = (
      <>
        {role === 'admin' && (sites.length > 1 || onWithdrawSite) ? (
          <div className={styles.auditToolbar}>
            {sites.length > 1 ? (
              <div className={`${styles.field} ${styles.auditSite}`}>
                <label htmlFor="audit-site-select">{isEn ? 'Store' : 'المتجر'}</label>
                <div className={styles.selectWrap}>
                  <select
                    id="audit-site-select"
                    name="audit_store_id"
                    autoComplete="off"
                    className={styles.selectInput}
                    data-testid="audit-site-switcher"
                    value={String(site.store_id)}
                    onChange={(event) => onSwitchSite(sites.find((s) => String(s.store_id) === event.target.value).store_id)}
                  >
                    {sites.map((s) => (
                      <option key={s.store_id} value={String(s.store_id)}>{storeDisplayName(s, isEn)}</option>
                    ))}
                  </select>
                  <ChevronDown size={16} className={styles.selectChevron} aria-hidden="true" />
                </div>
              </div>
            ) : <span />}
            {onWithdrawSite ? (
              <button
                type="button"
                className={`${styles.primaryBtn} ${styles.smallBtn}`}
                disabled={toCents(site.treasury?.calculated_balance) <= 0}
                data-testid="audit-modal-withdraw-btn"
                onClick={() => onWithdrawSite(site.store_id)}
              >
                <ArrowDownToLine size={14} aria-hidden="true" />
                <span>{isEn ? 'Withdraw Cash from Store' : 'سحب نقد من متجر'}</span>
              </button>
            ) : null}
          </div>
        ) : null}

        {site.kind === 'online' ? (
          <OnlineAccountingBreakdown site={site} lang={lang} isEn={isEn} />
        ) : (
          <BranchAccountingBreakdown site={site} lang={lang} isEn={isEn} />
        )}

        {role !== 'admin' ? (
          <CashCountForm site={site} value={count} onChange={setCount} lang={lang} isEn={isEn} busy={busy} onSave={onSaveCashCount} />
        ) : null}

        <CashMovementsAccordion
          key={site.store_id}
          icons={icons}
          site={site}
          lang={lang}
          isEn={isEn}
          onReverse={role === 'admin' ? onReverseMovement : undefined}
        />
      </>
    );
  }

  return (
    <div className={styles.modalBackdrop} onClick={requestClose} data-testid="centered-popup-backdrop">
      <div
        ref={dialogRef}
        className={`${styles.modal} ${compact ? styles.modalCompact : ''}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="popup-modal-title"
        data-testid="centered-popup-dialog"
        data-staff-popup=""
        data-edited={edited}
        onClick={(e) => e.stopPropagation()}
      >
        <div className={styles.modalHead} data-staff-dialog-header="accent">
          <div>
            <h2 id="popup-modal-title" className={styles.modalTitle}>{title}</h2>
            {subtitle ? <p className={styles.modalSub}>{subtitle}</p> : null}
          </div>
          <StaffDialogClose label={isEn ? 'Close popup window' : 'إغلاق النافذة المنبثقة'} onClose={requestClose} />
        </div>
        {saveError ? <p className={`${styles.toastBanner} ${styles.toastError}`} role="alert">{isolateMoney(saveError)}</p> : null}
        <div className={styles.modalBody} data-testid="popup-modal-body">
          {body}
        </div>
        {footer && <div className={styles.modalFooter} data-staff-dialog-footer="">{footer}</div>}
      </div>
    </div>
  );
}

// Approved prototype rail card (ManagerHomePrototype.jsx, "Exclusive 5th Treasury Card"): Admin only,
// kept apart from the sites' combined treasury so cash withdrawn to management is never double counted.
function ManagementTreasuryRailCard({ icons, treasury, lang, isEn, actions }) {
  const { Landmark, ArrowUpFromLine, Send, PlusCircle, BarChart2 } = icons;
  const today = treasury.today || {};
  const openingPlusIn = toCents(today.opening_balance) + toCents(today.incoming_amount);
  return (
    <section
      className={`${styles.panel} ${styles.mgmtRailCard}`}
      aria-labelledby="mgmt-treasury-rail-heading"
      data-testid="management-treasury-rail-card"
    >
      <div className={`${styles.panelHead} ${styles.mgmtRailHead}`}>
        <div className={styles.panelTitleRow}>
          <Landmark size={17} className={styles.goldIcon} aria-hidden="true" />
          <h2 id="mgmt-treasury-rail-heading" className={styles.panelTitle}>
            {isEn ? 'Management Treasury' : 'خزينة الإدارة'}
          </h2>
        </div>
        <span className={`${styles.pill} ${styles.pillGold}`}>
          {isEn ? 'Stores Manager Only' : 'للمدير حصراً'}
        </span>
      </div>

      <div className={styles.railSection}>
        <div className={styles.railRow}>
          <span className={styles.textMutedBold}>
            {isEn ? 'Available Central Cash' : 'الرصيد النقدي المتاح'}
          </span>
        </div>
        <div className={styles.railBigNum} data-testid="mgmt-treasury-balance">
          {formatMoney(treasury.balance, lang)}
        </div>
        <p className={styles.railSubNote}>
          {isEn
            ? 'Separate from store cash to prevent double counting. Hidden from branch and online managers.'
            : 'خزينة مستقلة عن المتاجر منعاً للعدّ المزدوج، ومخفية عن مدراء المتاجر والمتجر الإلكتروني.'}
        </p>

        <div className={styles.railRow}>
          <span>{isEn ? 'Opening + Inflows Today' : 'الافتتاحي + الوارد اليوم'}</span>
          <strong className={styles.amountIn} data-testid="mgmt-treasury-opening-in">{formatMoney(openingPlusIn / 100, lang)}</strong>
        </div>
        <div className={styles.railRow}>
          <span>{isEn ? 'Disbursed & Store Funding' : 'الصرف وتغذية المتاجر'}</span>
          <strong className={styles.amountOut} data-testid="mgmt-treasury-out">
            {toCents(today.outgoing_amount) > 0 ? '−' : ''}{formatMoney(today.outgoing_amount, lang)}
          </strong>
        </div>

        {actions ? (
          <div className={styles.mgmtQuickGrid}>
            <button
              type="button"
              className={`${styles.primaryBtn} ${styles.smallBtn}`}
              onClick={() => actions.openOperation('spending')}
            >
              <ArrowUpFromLine size={13} aria-hidden="true" />
              <span>{isEn ? 'Disburse' : 'صرف'}</span>
            </button>
            <button
              type="button"
              className={`${styles.secondaryBtn} ${styles.smallBtn}`}
              onClick={() => actions.openOperation('funding')}
            >
              <Send size={13} aria-hidden="true" />
              <span>{isEn ? 'Fund Store' : 'تغذية متجر'}</span>
            </button>
            <button
              type="button"
              className={`${styles.secondaryBtn} ${styles.smallBtn}`}
              onClick={() => actions.openOperation('deposit')}
            >
              <PlusCircle size={13} aria-hidden="true" />
              <span>{isEn ? 'Direct Deposit' : 'إيداع مباشر'}</span>
            </button>
            <button
              type="button"
              className={`${styles.secondaryBtn} ${styles.smallBtn}`}
              onClick={actions.openLedger}
            >
              <BarChart2 size={13} aria-hidden="true" />
              <span>{isEn ? 'Full Ledger' : 'فتح السجل'}</span>
            </button>
          </div>
        ) : null}
      </div>
    </section>
  );
}

// The rail card's place when the management treasury could not be loaded (#243): the reason and a retry, so
// the card and its withdrawal actions come back without reloading the page.
function ManagementTreasuryRailError({ icons, isEn, message, onRetry }) {
  const { Landmark } = icons;
  return (
    <section
      className={`${styles.panel} ${styles.mgmtRailCard}`}
      aria-labelledby="mgmt-treasury-rail-heading"
      data-testid="management-treasury-rail-card"
    >
      <div className={`${styles.panelHead} ${styles.mgmtRailHead}`}>
        <div className={styles.panelTitleRow}>
          <Landmark size={17} className={styles.goldIcon} aria-hidden="true" />
          <h2 id="mgmt-treasury-rail-heading" className={styles.panelTitle}>
            {isEn ? 'Management Treasury' : 'خزينة الإدارة'}
          </h2>
        </div>
      </div>
      <LoadFailure
        inPanel
        compact
        title={isEn ? 'The management treasury could not be loaded' : 'تعذّر تحميل خزينة الإدارة'}
        cause={message}
        onRetry={onRetry}
      />
    </section>
  );
}

/**
 * The Admin site audit popup ("تدقيق وكشف خزينة") outside the home workbench, for the Treasury
 * Management page's statement action. It renders the same popup with the workbench theme tokens.
 */
export function SiteAuditDialog({
  icons,
  sites,
  siteId,
  businessDate,
  language,
  theme,
  onSwitchSite,
  onClose,
  onWithdrawSite,
  onReverseMovement,
}) {
  const prefersDark = usePrefersDark();
  const lang = language === 'en' ? 'en' : 'ar';
  const isEn = lang === 'en';
  const siteMap = useMemo(() => Object.fromEntries((sites || []).map((site) => [site.store_id, site])), [sites]);
  if (!sites?.length || !siteId) return null;
  return (
    <div className={styles.workbench} data-theme={resolveEffectiveTheme(theme, prefersDark)} lang={lang} dir={isEn ? 'ltr' : 'rtl'} data-testid="site-audit-dialog">
      <CenteredPopupModal
        icons={icons}
        modal={{ type: 'site', siteId }}
        onClose={onClose}
        role="admin"
        lang={lang}
        isEn={isEn}
        businessDate={businessDate}
        sites={sites}
        siteMap={siteMap}
        receivables={[]}
        busy={false}
        onSwitchSite={onSwitchSite}
        onSaveCashCount={() => {}}
        onSendSettlement={() => {}}
        onWithdrawSite={onWithdrawSite}
        onReverseMovement={onReverseMovement}
      />
    </div>
  );
}

/**
 * The online manager home's «تسديد مستحقات الفروع» button and the popup it opens, for pages outside
 * the workbench (#272 online returns). `receivables` uses the workbench shape (store_id, store_name,
 * receivable_amount, available_amount, in_transit_amount, under_review_amount). `onSendSettlement`
 * resolves when the settlement is sent; the popup closes then and stays open when it rejects.
 */
export function BranchReceivablesButton({ icons, receivables, language, theme, onSendSettlement }) {
  const prefersDark = usePrefersDark();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const lang = language === 'en' ? 'en' : 'ar';
  const isEn = lang === 'en';
  const { Send } = icons;
  async function send(branchStoreId, amount) {
    setBusy(true);
    try {
      await onSendSettlement(branchStoreId, amount);
      setOpen(false);
    } catch {
      // The page reports the failure; keep the popup open so the amount can be corrected.
    } finally {
      setBusy(false);
    }
  }
  return (
    <div
      className={`${styles.workbench} ${styles.workbenchInline}`}
      data-theme={resolveEffectiveTheme(theme, prefersDark)}
      lang={lang}
      dir={isEn ? 'ltr' : 'rtl'}
    >
      <button type="button" className={styles.primaryBtn} onClick={() => setOpen(true)}>
        <Send size={16} aria-hidden="true" />
        <span>{isEn ? 'Settle Branch Receivables' : 'تسديد مستحقات الفروع'}</span>
      </button>
      {open ? (
        <CenteredPopupModal
          icons={icons}
          modal={{ type: 'receivables' }}
          onClose={() => setOpen(false)}
          role="online"
          lang={lang}
          isEn={isEn}
          businessDate=""
          sites={[]}
          siteMap={{}}
          receivables={receivables}
          busy={busy}
          onSwitchSite={() => {}}
          onSaveCashCount={() => {}}
          onSendSettlement={send}
        />
      ) : null}
    </div>
  );
}

/**
 * Copy for a failed workbench action (#243): picked by the request's status in the workbench's
 * language, never the error's own text, which may be the server's English or a script error.
 */
function actionErrorText(err, isEn) {
  const fallback = isEn ? 'Unable to complete the action right now.' : 'تعذّر تنفيذ الإجراء حالياً، حاول مرة أخرى.';
  if (typeof err?.status !== 'number') return fallback;
  return apiErrorMessage({ status: err.status, body: err.body ?? err.payload }, { lang: isEn ? 'en' : 'ar', fallback });
}

export default function DailyWorkbench({
  icons,
  role,
  data,
  isLoading,
  error,
  errorMessage,
  preferences,
  onRefresh,
  onNavigate = () => {},
  actions = {},
  notify,
  managementTreasury = null,
  managementTreasuryError = '',
  onRetryManagementTreasury,
  treasuryActions = null,
  notice = null,
  onDismissNotice,
}) {
  const {
    ArrowDownToLine,
    Calculator,
    Eye,
    LayoutDashboard,
    Send,
    Wallet,
  } = icons;
  const prefersDark = usePrefersDark();
  const lang = preferences?.language === 'en' ? 'en' : 'ar';
  const isEn = lang === 'en';
  const theme = resolveEffectiveTheme(preferences?.theme, prefersDark);

  const [expandedTaskId, setExpandedTaskId] = useState(null);
  const [taskDrafts, setTaskDrafts] = useState({});
  const [inlineCashOpen, setInlineCashOpen] = useState(false);
  const [railCount, setRailCount] = useState('');
  const closeRailCount = () => {
    setInlineCashOpen(false);
    setRailCount('');
  };
  const { requestClose: requestCloseRailCount } = useUnsavedChanges(railCount !== '', closeRailCount);
  const [modal, setModal] = useState(null);
  const closeModal = useCallback(() => setModal(null), []);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState(null);

  const workbench = data?.workbench || null;
  const businessDate = workbench?.business_date || data?.business_date || '';
  const allTasks = useMemo(() => workbench?.tasks || [], [workbench?.tasks]);
  const sites = useMemo(() => {
    if (role === 'admin') return workbench?.sites || [];
    return workbench?.site ? [workbench.site] : [];
  }, [role, workbench]);
  const siteMap = useMemo(
    () => Object.fromEntries(sites.map((site) => [site.store_id, site])),
    [sites],
  );
  const primarySite = sites[0] || null;
  const receivables = useMemo(() => workbench?.receivables || [], [workbench?.receivables]);
  const totals = workbench?.totals || {};
  const branchCount = sites.filter((site) => site.kind === 'branch').length;
  const roleCopy = ROLE_COPY[role]?.[lang] || ROLE_COPY.branch.ar;

  const primaryCashStatus = useMemo(
    () => (primarySite ? describeCashCountStatus(primarySite, lang) : null),
    [primarySite, lang],
  );

  async function runMutation(fn, successAr, successEn, { closeModal = false, onError } = {}) {
    if (typeof fn !== 'function') return;
    setBusy(true);
    setFeedback(null);
    try {
      await fn();
      if (closeModal) setModal(null);
      setExpandedTaskId(null);
      await onRefresh?.();
      setFeedback({ type: 'success', text: isEn ? successEn : successAr });
    } catch (err) {
      if (onError) {
        onError({ type: 'error', message: actionErrorText(err, isEn) });
        if (err?.status === 409) await onRefresh?.();
      } else if (err?.status === 409) {
        await onRefresh?.();
        setFeedback({
          type: 'error',
          popup: modal,
          text: isEn
            ? 'The treasury balance changed before saving. The dashboard has been refreshed; review the updated balance and retry.'
            : 'تغيّر رصيد الخزينة قبل الحفظ. تم تحديث البيانات تلقائياً، راجع الرصيد المحدّث ثم أعد المحاولة.',
        });
      } else {
        console.error('DailyWorkbench.runMutation: action failed', { status: err?.status, serverMessage: serverMessageOf(err) });
        setFeedback({ type: 'error', popup: modal, text: actionErrorText(err, isEn) });
      }
    } finally {
      setBusy(false);
    }
  }

  function handleSaveCashCount(actualAmount, expectedBalance) {
    return runMutation(
      async () => {
        await actions.saveCashCount?.(actualAmount, expectedBalance);
        closeRailCount();
      },
      `تم حفظ العدّ الفعلي (${formatMoney(actualAmount, 'ar')}) وتحديث حالة الخزينة.`,
      `Saved physical cash count (${formatMoney(actualAmount, 'en')}) and updated treasury status.`,
      { closeModal: true },
    );
  }

  function handleSendSettlement(branchStoreId, amount, run = runMutation) {
    return run(
      () => actions.sendSettlement?.(branchStoreId, amount),
      `تم دفع وإرسال دفعة تسديد بقيمة ${formatMoney(amount, 'ar')} وتحديث كشف الخزينة.`,
      `Dispatched settlement payment of ${formatMoney(amount, 'en')} and updated treasury ledger.`,
      { closeModal: true },
    );
  }

  function handleTaskAction(actionType, payload, taskId) {
    // Only the finished task forgets its text: another save on this page folds the open task too.
    const run = (action, ...rest) => runMutation(async () => {
      await action();
      setTaskDrafts((current) => forgetTask(current, taskId));
    }, ...rest);
    if (actionType === 'confirm_settlement_receipt') {
      return run(
        () => actions.confirmSettlementReceipt?.(payload.settlementId, payload.amount),
        `تم تأكيد استلام ${formatMoney(payload.amount, 'ar')} وتحديث خزينة الفرع والمستحق.`,
        `Confirmed receipt of ${formatMoney(payload.amount, 'en')} and updated branch treasury.`,
      );
    }
    if (actionType === 'ship_transfer') {
      return run(
        () => actions.shipTransfer?.(payload.transfer_id),
        'تم تأكيد إرسال التحويل بنجاح.',
        'Transfer dispatch confirmed.',
      );
    }
    if (actionType === 'receive_transfer') {
      return run(
        () => actions.receiveTransfer?.(payload.transferId, payload.quantity),
        `تم تأكيد استلام ${countWords('piece', payload.quantity, 'ar', { afterPreposition: true })} على التحويل.`,
        `Confirmed receipt of ${countWords('piece', payload.quantity, 'en')} on transfer.`,
      );
    }
    if (actionType === 'handoff_allocation') {
      return run(
        () => actions.handoffAllocation?.(payload.allocation_id),
        'تم تأكيد تسليم حصة الطلب للأونلاين.',
        'Confirmed handoff of order share to Online Store.',
      );
    }
    if (actionType === 'receive_allocation') {
      return run(
        () => actions.receiveAllocation?.(payload.order_id, payload.allocation_id),
        'تم تأكيد استلام القطع الواردة للطلب.',
        'Confirmed receipt of incoming order items.',
      );
    }
    if (actionType === 'ship_order') {
      return run(
        () => actions.shipOrder?.(payload.order_id, payload.agreedShippingPrice),
        'تم تأكيد شحن الطلب للعميل.',
        'Customer order shipment confirmed.',
        { onError: notify },
      );
    }
    if (actionType === 'send_settlement') {
      return handleSendSettlement(payload.branchStoreId, payload.amount, run);
    }
    if (actionType === 'resolve_settlement_shortfall') {
      return run(
        () => actions.resolveSettlementShortfall?.(payload.settlementId, payload.outcome, payload.amount, payload.reason),
        payload.outcome === 'received_later'
          ? 'تم تأكيد استلام الفرق لاحقاً وإضافته لخزينة الفرع.'
          : 'تم تثبيت نتيجة التحقق وإعادة إتاحة المبلغ للتسديد.',
        payload.outcome === 'received_later'
          ? 'Confirmed late receipt of shortfall into branch treasury.'
          : 'Recorded shortfall verification and reopened amount for settlement.',
      );
    }
    if (actionType === 'handoff_warehouse_allocation') {
      return run(
        () => actions.handoffWarehouseAllocation?.(payload.allocation_id),
        'تم تأكيد تسليم حصة المستودع للأونلاين.',
        'Confirmed warehouse share handoff to Online Store.',
      );
    }
    return undefined;
  }

  const headerTitle = role === 'admin' && sites.length > 0
    ? (isEn ? `All Stores (${formatNum(sites.length)}): Home` : `الرئيسية · جميع المتاجر (${formatNum(sites.length)})`)
    : primarySite?.store_name
      ? (isEn ? <><bdi>{storeDisplayName(primarySite, true)}</bdi>: Home</> : <>الرئيسية · <bdi>{primarySite.store_name}</bdi></>)
      : (isEn ? 'Home' : 'الرئيسية');

  const onlineGross = Number(primarySite?.sales?.today_sales || 0);
  const onlineDirectRefunds = Number(primarySite?.sales?.direct_shipping_refunds || 0);
  const onlineDirectNet = Number(primarySite?.sales?.direct_daily_net_sales || 0);
  const netPct = onlineGross > 0 ? Math.max(0, Math.min(100, Math.round((onlineDirectNet / onlineGross) * 100))) : 100;
  const refundPct = onlineGross > 0 ? Math.max(0, 100 - netPct) : 0;

  return (
    <div
      className={styles.workbench}
      data-daily-home=""
      data-theme={theme}
      data-testid="daily-workbench"
      lang={lang}
      dir={isEn ? 'ltr' : 'rtl'}
    >
      {notice && !feedback ? (
        <div className={styles.toastBanner} role="status" aria-live="polite" data-testid="workbench-notice">
          <span>{isolateMoney(notice)}</span>
          {onDismissNotice ? (
            <button type="button" className={styles.toastDismiss} onClick={onDismissNotice}>
              {isEn ? 'Dismiss' : 'إغلاق'}
            </button>
          ) : null}
        </div>
      ) : null}

      {feedback && !modal ? (
        <div
          className={`${styles.toastBanner} ${feedback.type === 'error' ? styles.toastError : ''}`}
          role={feedback.type === 'error' ? 'alert' : 'status'}
          aria-live="polite"
        >
          <span>{isolateMoney(feedback.text)}</span>
          <button type="button" className={styles.toastDismiss} onClick={() => setFeedback(null)}>
            {isEn ? 'Dismiss' : 'إغلاق'}
          </button>
        </div>
      ) : null}

      <header className={styles.pageHeader} data-testid="workbench-header">
        <div className={styles.pageHeadingGroup}>
          <div className={styles.headerGlyph} aria-hidden="true">
            <LayoutDashboard size={26} strokeWidth={2} />
          </div>
          <div>
            <h1 className={styles.pageTitle}>{headerTitle}</h1>
            <p className={styles.pageSubtitle}>{roleCopy.scopeNote}</p>
          </div>
        </div>

        <div className={styles.headerActions}>
          {role === 'branch' && primarySite ? (
            <>
              <button
                type="button"
                className={styles.secondaryBtn}
                data-testid="open-treasury-popup"
                onClick={() => setModal({ type: 'site', siteId: primarySite.store_id })}
              >
                <Wallet size={16} aria-hidden="true" />
                <span>{isEn ? 'Branch Treasury Statement' : 'كشف خزينة الفرع'}</span>
              </button>
              <button
                type="button"
                className={styles.primaryBtn}
                data-testid="open-cash-count-popup"
                onClick={() => setModal({ type: 'cashCount', siteId: primarySite.store_id })}
              >
                <Calculator size={16} aria-hidden="true" />
                <span>{isEn ? 'Record Cash Count' : 'تسجيل العدّ الفعلي'}</span>
              </button>
            </>
          ) : null}

          {role === 'online' && primarySite ? (
            <>
              <button
                type="button"
                className={styles.secondaryBtn}
                data-testid="open-treasury-popup"
                onClick={() => setModal({ type: 'site', siteId: primarySite.store_id })}
              >
                <Wallet size={16} aria-hidden="true" />
                <span>{isEn ? 'Treasury & Cash Count' : 'فتح كشف الخزينة والعدّ الفعلي'}</span>
              </button>
              <button
                type="button"
                className={styles.primaryBtn}
                data-testid="open-receivables-popup"
                onClick={() => setModal({ type: 'receivables' })}
              >
                <Send size={16} aria-hidden="true" />
                <span>{isEn ? 'Settle Branch Receivables' : 'تسديد مستحقات الفروع'}</span>
              </button>
            </>
          ) : null}

          {role === 'admin' ? (
            <button
              type="button"
              className={styles.secondaryBtn}
              data-testid="open-treasury-popup"
              disabled={!primarySite || Boolean(error)}
              onClick={() => setModal({ type: 'site', siteId: primarySite.store_id })}
            >
              <Eye size={16} aria-hidden="true" />
              <span>{isEn ? 'Audit a Store' : 'تدقيق حركة متجر'}</span>
            </button>
          ) : null}
          {role === 'admin' && !managementTreasuryError ? (
            <button
              type="button"
              className={styles.primaryBtn}
              data-testid="open-withdraw-dialog"
              disabled={!primarySite || Boolean(error) || !treasuryActions?.withdrawSite}
              onClick={() => treasuryActions.withdrawSite(null)}
            >
              <ArrowDownToLine size={16} aria-hidden="true" />
              <span>{isEn ? 'Withdraw Cash from Store' : 'سحب نقد من متجر'}</span>
            </button>
          ) : null}
        </div>
      </header>

      {error ? (
        <LoadFailure
          title={isEn ? 'Could not load dashboard' : 'تعذّر تحميل لوحة العمل'}
          cause={errorMessage || undefined}
          onRetry={() => onRefresh?.()}
        />
      ) : isLoading && !workbench ? (
        <section className={styles.panel} role="status" aria-live="polite">
          <p className={styles.stateBox}>{isEn ? 'Loading daily workbench…' : 'جارٍ تحميل لوحة العمل اليومية…'}</p>
        </section>
      ) : (
        <div className={styles.splitGrid}>
          <div className={styles.splitMain}>
            <WorkbenchTasks
              icons={icons}
              role={role}
              lang={lang}
              allTasks={allTasks}
              expandedTaskId={expandedTaskId}
              setExpandedTaskId={setExpandedTaskId}
              drafts={taskDrafts}
              onType={(task, field, text) => setTaskDrafts((current) => typeInTask(current, task, field, text))}
              busy={busy}
              onAction={handleTaskAction}
              onNavigate={onNavigate}
              onAuditSite={(siteId) => setModal({ type: 'site', siteId })}
            />

            {role === 'online' ? (
              <BranchReceivablesTable
                icons={icons}
                receivables={receivables}
                lang={lang}
                isEn={isEn}
                onOpenReceivables={(focusSiteId) => setModal({ type: 'receivables', focusSiteId })}
              />
            ) : null}

            {role === 'admin' ? (
              <SitesAuditTable
                icons={icons}
                sites={sites}
                lang={lang}
                isEn={isEn}
                onAuditSite={(siteId) => setModal({ type: 'site', siteId })}
                onWithdrawSite={treasuryActions?.withdrawSite}
              />
            ) : null}
          </div>

          <section className={styles.splitRail} aria-label={isEn ? 'Daily financial pulse' : 'الملخص المالي والخزينة'}>
            <div className={styles.panel}>
              <div className={styles.panelHead}>
                <h2 className={styles.panelTitle}>{roleCopy.summaryTitle}</h2>
                <div className={styles.panelTitleRow}>
                  {businessDate ? (
                    <time
                      className={styles.datePill}
                      dateTime={businessDate}
                      title={isEn ? 'Business day' : 'يوم العمل'}
                      aria-label={isEn ? `Business day ${formatBusinessDate(businessDate)}` : `يوم العمل ${formatBusinessDate(businessDate)}`}
                    >
                      <bdi dir="ltr">{formatBusinessDate(businessDate)}</bdi>
                    </time>
                  ) : null}
                  <Wallet size={17} className={styles.goldIcon} aria-hidden="true" />
                </div>
              </div>

              <div className={styles.railSection}>
                <div className={styles.railRow}>
                  <button
                    type="button"
                    className={styles.railMetricLink}
                    data-testid={role === 'branch' ? 'dashboard-metric-today_pos_sales' : 'dashboard-metric-today_online_sales'}
                    onClick={() => onNavigate('financial-reports', { tab: 'sales', filters: { date: businessDate } })}
                  >
                    <span className={styles.textMutedBold}>
                      {role === 'branch'
                        ? (isEn ? "Today's In-Store POS Sales" : 'مبيعات اليوم الحضورية')
                        : role === 'online'
                          ? (isEn ? 'Online Direct Daily Sales (Net)' : 'صافي مبيعات الأونلاين المباشر')
                          : (isEn ? 'Channels Today (Online + Branches)' : 'مبيعات اليوم (أونلاين + فروع)')}
                    </span>
                  </button>
                </div>
                <div className={styles.railBigNum}>
                  {role === 'branch'
                    ? formatMoney(primarySite?.sales?.today_sales, lang)
                    : role === 'online'
                      ? formatMoney(onlineDirectNet, lang)
                      : formatMoney(totals.combined_sales, lang)}
                </div>

                {role === 'online' && primarySite ? (
                  <>
                    <div className={styles.proportionBar} aria-hidden="true">
                      <div className={styles.barSegmentNet} style={{ width: `${netPct}%` }} />
                      <div className={styles.barSegmentRefund} style={{ width: `${refundPct}%` }} />
                    </div>
                    <div className={styles.railRow}>
                      <span>{isEn ? 'Gross Online Sales' : 'مبيعات الأونلاين اليوم'}</span>
                      <strong>{formatMoney(onlineGross, lang)}</strong>
                    </div>
                    <div className={styles.railRow}>
                      <span>{isEn ? 'Direct Shipping Refunds' : 'مرتجعات الشحن المباشرة'}</span>
                      <strong className={onlineDirectRefunds > 0 ? styles.amountOut : ''}>
                        {onlineDirectRefunds > 0 ? `−${formatMoney(onlineDirectRefunds, lang)}` : formatMoney(0, lang)}
                      </strong>
                    </div>
                    <div className={styles.railRow}>
                      <span>{isEn ? 'Online Daily Expenses' : 'مصاريف الأونلاين اليوم'}</span>
                      <strong className={Number(primarySite.treasury?.operating_expenses || 0) > 0 ? styles.amountOut : ''}>
                        {Number(primarySite.treasury?.operating_expenses || 0) > 0
                          ? `−${formatMoney(primarySite.treasury?.operating_expenses, lang)}`
                          : formatMoney(0, lang)}
                      </strong>
                    </div>
                    <div className={styles.railRow}>
                      <span>{isEn ? 'Sec 1: Before Branch Settlements' : 'مجموع القسم 1 (قبل الفروع)'}</span>
                      <strong>{formatMoney(primarySite.treasury?.subtotal_before_branch_settlements, lang)}</strong>
                    </div>
                  </>
                ) : null}

                {role === 'branch' && primarySite ? (
                  <>
                    <div className={styles.railRow}>
                      <span>{isEn ? 'Branch in-store returns' : 'مرتجعات الفرع الحضورية'}</span>
                      <strong className={Number(primarySite.treasury?.pos_returns || 0) > 0 ? styles.amountOut : ''}>
                        {Number(primarySite.treasury?.pos_returns || 0) > 0
                          ? `−${formatMoney(primarySite.treasury?.pos_returns, lang)}`
                          : formatMoney(0, lang)}
                      </strong>
                    </div>
                    <div className={styles.railRow}>
                      <span>{isEn ? 'Net branch POS sales' : 'صافي مبيعات الفرع الحضورية'}</span>
                      <strong>{formatMoney(primarySite.treasury?.net_pos_sales, lang)}</strong>
                    </div>
                    <div className={styles.railRow}>
                      <span>{isEn ? 'Sec 1: Before Online Movements' : 'مجموع القسم 1 (قبل الأونلاين)'}</span>
                      <strong>{formatMoney(primarySite.treasury?.branch_subtotal_before_online, lang)}</strong>
                    </div>
                  </>
                ) : null}

                {role === 'admin' ? (
                  <>
                    <div className={styles.railRow}>
                      <span>{isEn ? 'Online Store (Direct Net)' : 'الأونلاين (الصافي المباشر)'}</span>
                      <strong>{formatMoney(totals.online_direct_net_sales, lang)}</strong>
                    </div>
                    <div className={styles.railRow}>
                      <span>{isEn ? 'Net branch sales' : 'صافي مبيعات الفروع'} ({formatNum(branchCount)})</span>
                      <strong>{formatMoney(totals.branch_pos_net_sales ?? totals.branch_pos_sales, lang)}</strong>
                    </div>
                    <div className={styles.railRow}>
                      <span>{isEn ? 'Paid by Online to Branches Today' : 'تسديدات الأونلاين للفروع اليوم'}</span>
                      <strong>{formatMoney(totals.online_paid_to_branches_today, lang)}</strong>
                    </div>
                  </>
                ) : null}
              </div>

              {role === 'branch' && primarySite ? (
                <div className={styles.railSection}>
                  <div className={styles.railRow}>
                    <span className={styles.textBoldInk}>
                      {isEn ? '2. Online Movements Today' : '2. حركات الأونلاين مع الفرع اليوم'}
                    </span>
                  </div>
                  <div className={styles.railRow}>
                    <span>{isEn ? 'Received from Online today' : 'مستلم من الأونلاين اليوم'}</span>
                    <strong className={styles.amountIn}>+{formatMoney(primarySite.treasury?.online_settlements_received, lang)}</strong>
                  </div>
                  <div className={styles.railRow}>
                    <span>{isEn ? 'Online returns paid by branch' : 'مرتجعات الأونلاين المدفوعة'}</span>
                    <strong className={Number(primarySite.treasury?.online_returns_paid || 0) > 0 ? styles.amountOut : ''}>
                      {Number(primarySite.treasury?.online_returns_paid || 0) > 0
                        ? `−${formatMoney(primarySite.treasury?.online_returns_paid, lang)}`
                        : formatMoney(0, lang)}
                    </strong>
                  </div>
                  <div className={styles.railRow}>
                    <span className={styles.textBold}>{isEn ? 'Net Online Impact' : 'صافي أثر حركات الأونلاين'}</span>
                    <strong className={Number(primarySite.treasury?.net_online_impact || 0) < 0 ? styles.amountOut : styles.amountIn}>
                      {formatSignedMoney(primarySite.treasury?.net_online_impact, lang)}
                    </strong>
                  </div>
                </div>
              ) : null}

              {role === 'online' && primarySite ? (
                <div className={styles.railSection}>
                  <div className={styles.railRow}>
                    <span className={styles.textBoldInk}>
                      {isEn ? '2. Paid to Branches Today' : '2. تسديدات الأونلاين للفروع اليوم'}
                    </span>
                  </div>
                  {(primarySite.treasury?.settlement_payments_today || []).map((p) => (
                    <div key={p.id} className={styles.railRow}>
                      <span><bdi>{p.branch_name}</bdi> · <bdi dir="ltr">{p.reference}</bdi></span>
                      <strong className={styles.amountOut}>−{formatMoney(p.amount, lang)}</strong>
                    </div>
                  ))}
                  <div className={styles.railRow}>
                    <span className={styles.textBold}>{isEn ? 'Total Paid Today' : 'إجمالي المدفوع للفروع اليوم'}</span>
                    <strong className={Number(primarySite.treasury?.paid_to_branches_today || 0) > 0 ? styles.amountOut : ''}>
                      {Number(primarySite.treasury?.paid_to_branches_today || 0) > 0
                        ? `−${formatMoney(primarySite.treasury?.paid_to_branches_today, lang)}`
                        : formatMoney(0, lang)}
                    </strong>
                  </div>
                </div>
              ) : null}

              <div className={styles.railSection}>
                <div className={styles.railRow}>
                  <span className={styles.textBoldInk}>
                    {role === 'admin'
                      ? (isEn ? 'Stores Cash (Withdrawable)' : 'نقد المتاجر (المتاح للسحب)')
                      : role === 'online'
                        ? (isEn ? '3. Final Online Treasury' : '3. الناتج النهائي للخزينة')
                        : (isEn ? '3. Calculated Branch Treasury' : '3. الناتج النهائي للخزينة')}
                  </span>
                  <strong className={styles.textLgStrong} data-testid="rail-calculated-treasury">
                    {role === 'admin'
                      ? formatMoney(totals.combined_treasury, lang)
                      : balanceText(primarySite, lang)}
                  </strong>
                </div>

                {role === 'admin' ? (
                  <p className={styles.railSubNote}>
                    {isEn
                      ? 'Store cash only (Online COD and branches). Excludes e-wallets and Management Treasury.'
                      : 'مجموع نقد المتاجر فقط (خزينة الأونلاين COD والفروع)، منفصل عن المحافظ الإلكترونية وخزينة الإدارة.'}
                  </p>
                ) : null}

                {role === 'branch' && primarySite ? (
                  <>
                    <div className={styles.railRow}>
                      <span className={styles.textMuted}>{isEn ? 'Inflows / Outflows' : 'الداخل / الخارج اليوم'}</span>
                      <span className={`${styles.num} ${styles.textSm}`}>
                        +{formatMoney(primarySite.treasury?.total_inflows, lang)} / −{formatMoney(primarySite.treasury?.total_outflows, lang)}
                      </span>
                    </div>
                    {primaryCashStatus ? (
                      <div className={styles.railRow}>
                        <span className={styles.textMuted}>{isEn ? 'Last Cash Count' : 'آخر عدّ فعلي'}</span>
                        <span className={`${styles.pill} ${pillClass(primaryCashStatus.tone)}`} data-testid="rail-cash-count-pill">
                          {isolateMoney(primaryCashStatus.pill)}
                        </span>
                      </div>
                    ) : null}
                    <div className={styles.railActionsRow}>
                      <button
                        type="button"
                        className={`${styles.primaryBtn} ${styles.smallBtn} ${styles.flex1}`}
                        data-testid="quick-cash-count-toggle"
                        aria-expanded={inlineCashOpen}
                        onClick={inlineCashOpen ? requestCloseRailCount : () => setInlineCashOpen(true)}
                      >
                        <Calculator size={14} aria-hidden="true" />
                        <span>{inlineCashOpen ? (isEn ? 'Hide Cash Count' : 'إخفاء العدّ') : (isEn ? 'Quick Cash Count' : 'عدّ فعلي سريع')}</span>
                      </button>
                      <button
                        type="button"
                        className={`${styles.secondaryBtn} ${styles.smallBtn}`}
                        onClick={() => setModal({ type: 'site', siteId: primarySite.store_id })}
                      >
                        <span>{isEn ? 'Statement' : 'الكشف'}</span>
                        <DirectionalArrow icons={icons} isEn={isEn} size={13} />
                      </button>
                    </div>
                    {inlineCashOpen ? (
                      <div className={styles.railDividerTop} data-edited={railCount !== ''}>
                        <CashCountForm
                          site={primarySite}
                          value={railCount}
                          onChange={setRailCount}
                          lang={lang}
                          isEn={isEn}
                          busy={busy}
                          onSave={handleSaveCashCount}
                        />
                      </div>
                    ) : null}
                  </>
                ) : (
                  <>
                    {role === 'online' && primaryCashStatus ? (
                      <div className={styles.railRow}>
                        <span className={styles.textMuted}>{isEn ? 'Last Cash Count' : 'آخر عدّ فعلي'}</span>
                        <span className={`${styles.pill} ${pillClass(primaryCashStatus.tone)}`} data-testid="rail-cash-count-pill">
                          {isolateMoney(primaryCashStatus.pill)}
                        </span>
                      </div>
                    ) : null}
                    {primarySite ? (
                      <button
                        type="button"
                        className={`${styles.secondaryBtn} ${styles.smallBtn}`}
                        onClick={() => setModal({ type: 'site', siteId: primarySite.store_id })}
                      >
                        <span>{isEn ? 'Open Treasury Popup' : 'فتح كشف الخزينة الكامل'}</span>
                        <DirectionalArrow icons={icons} isEn={isEn} size={14} />
                      </button>
                    ) : null}
                  </>
                )}
              </div>

              <div className={styles.railSection}>
                <div className={styles.railRow}>
                  <span className={styles.textBoldInk}>
                    {role === 'branch'
                      ? (isEn ? 'Receivable on Online' : 'مستحق الفرع على الأونلاين')
                      : (isEn ? 'Branch Receivables Total' : 'إجمالي مستحقات الفروع')}
                  </span>
                  <strong className={styles.textMdStrong}>
                    {role === 'branch'
                      ? <bdi dir="ltr">{formatMoney(branchDueAmount(primarySite?.receivables), lang)}</bdi>
                      : <bdi dir="ltr">{formatMoney(receivables.reduce((sum, b) => sum + branchDueAmount(b), 0), lang)}</bdi>}
                  </strong>
                </div>
                {role === 'branch' && primarySite ? (
                  <>
                    <div className={styles.railRow}>
                      <span>{isEn ? 'Available to Settle' : 'متاح للتسديد'}</span>
                      <strong><bdi dir="ltr">{formatMoney(primarySite.receivables?.available_amount, lang)}</bdi></strong>
                    </div>
                    {Number(primarySite.receivables?.under_review_amount || 0) > 0 ? (
                      <div className={styles.railRow}>
                        <span>{isEn ? 'Under Verification' : 'قيد التحقق'}</span>
                        <span className={`${styles.pill} ${styles.pillWarning} ${styles.num}`}>
                          <bdi dir="ltr">{formatMoney(primarySite.receivables?.under_review_amount, lang)}</bdi>
                        </span>
                      </div>
                    ) : null}
                    <div className={styles.railRow}>
                      <span>{isEn ? 'In Transit' : 'بالطريق'}</span>
                      <span className={`${styles.pill} ${styles.pillInfo} ${styles.num}`}>
                        <bdi dir="ltr">{formatMoney(primarySite.receivables?.in_transit_amount, lang)}</bdi>
                      </span>
                    </div>
                  </>
                ) : (
                  receivables.map((b) => (
                    <div key={b.store_id} className={styles.railRow}>
                      <span><bdi>{b.store_name}</bdi></span>
                      <span className={styles.inlineCenter6}>
                        {Number(b.in_transit_amount || 0) > 0 ? (
                          <span className={`${styles.pill} ${styles.pillInfo}`}>
                            {isEn ? 'Transit' : 'بالطريق'} <bdi dir="ltr">{formatMoney(b.in_transit_amount, lang)}</bdi>
                          </span>
                        ) : null}
                        {Number(b.under_review_amount || 0) > 0 ? (
                          <span className={`${styles.pill} ${styles.pillWarning}`}>
                            {isEn ? 'Verify' : 'تحقق'} <bdi dir="ltr">{formatMoney(b.under_review_amount, lang)}</bdi>
                          </span>
                        ) : null}
                        <strong><bdi dir="ltr">{formatMoney(branchDueAmount(b), lang)}</bdi></strong>
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>

            {role === 'admin' && managementTreasury ? (
              <ManagementTreasuryRailCard
                icons={icons}
                treasury={managementTreasury}
                lang={lang}
                isEn={isEn}
                actions={treasuryActions}
              />
            ) : null}
            {role === 'admin' && !managementTreasury && managementTreasuryError ? (
              <ManagementTreasuryRailError
                icons={icons}
                isEn={isEn}
                message={managementTreasuryError}
                onRetry={onRetryManagementTreasury}
              />
            ) : null}
          </section>
        </div>
      )}

      {modal ? (
        <CenteredPopupModal
          icons={icons}
          modal={modal}
          saveError={feedback?.popup === modal ? feedback.text : null}
          onClose={closeModal}
          role={role}
          lang={lang}
          isEn={isEn}
          businessDate={businessDate}
          sites={sites}
          siteMap={siteMap}
          receivables={receivables}
          busy={busy}
          onSwitchSite={(siteId) => setModal({ type: 'site', siteId })}
          onSaveCashCount={handleSaveCashCount}
          onSendSettlement={handleSendSettlement}
          onWithdrawSite={treasuryActions?.withdrawSite ? (siteId) => { setModal(null); treasuryActions.withdrawSite(siteId); } : undefined}
          onReverseMovement={treasuryActions?.reverseMovement ? (movement, site) => { setModal(null); treasuryActions.reverseMovement(movement, site); } : undefined}
        />
      ) : null}
    </div>
  );
}

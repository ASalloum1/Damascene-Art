import { useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import { ArrowDownToLine, ChevronDown, ChevronUp, Undo2 } from 'lucide-react';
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
import { countWords } from './countWords.mjs';
import AmountInput from './home/AmountInput.jsx';
import { TillLines } from './home/Money.jsx';
import { isMoneyAmount } from './moneyAmount.mjs';
import { timeText } from './staffDateTime.mjs';
import { useUnsavedChanges } from './unsavedChanges.js';
import { storeDisplayName } from './storeDisplayName.mjs';
import { managementMovementMeta } from './treasuryMovementLabels.mjs';
import { branchDueAmount } from './reports/receivablesModel.js';
import { isolateMoney } from './inlineValue.jsx';
import styles from './DailyWorkbench.module.css';
import SendIcon from './SendIcon.jsx';
import StaffDialogClose from './StaffDialogClose.jsx';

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

const calculatedBalance = (site) => site?.treasury?.calculated_balance;
/** The calculated balance as money, or a dash while the server did not send one: it is not $0. */
const balanceText = (site, lang) => (calculatedBalance(site) == null ? '—' : formatMoney(calculatedBalance(site), lang));
const isCount = (value) => isMoneyAmount(value, { zero: true });

const countFormId = (site) => `cash-count-form-${site.store_id}`;
const canSaveCount = (site, value) => isCount(value) && calculatedBalance(site) != null;

/** Sends the count's form from wherever it stands, in the form or in the popup's footer. */
function SaveCountButton({ site, value, isEn, busy }) {
  return (
    <button
      type="submit"
      form={countFormId(site)}
      className={styles.primaryBtn}
      data-testid={`cash-count-submit-${site.store_id}`}
      disabled={busy || !canSaveCount(site, value)}
    >
      {busy
        ? (isEn ? 'Saving…' : 'جارٍ الحفظ…')
        : (isEn ? 'Save Count' : 'حفظ العدّ الفعلي')}
    </button>
  );
}

/** Opens empty, so the count is never the calculated balance by default (ADR 0013). With `leads` the count is what the popup is for: its
    field has the focus and the button stands in the footer. */
function CashCountForm({ site, value, onChange, lang, isEn, busy, onSave, leads = false }) {
  const calculatedCents = toCents(calculatedBalance(site));
  const calculatedText = balanceText(site, lang);
  const diffCents = isCount(value) && calculatedCents !== null ? toCents(value) - calculatedCents : null;

  function submit(event) {
    event.preventDefault();
    if (!busy && canSaveCount(site, value)) onSave(value, calculatedBalance(site));
  }

  return (
    <form id={countFormId(site)} className={styles.stack10} noValidate onSubmit={submit}>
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
            first={leads}
            isEn={isEn}
            busy={busy}
            onChange={onChange}
          />
        </div>
        {leads ? null : <SaveCountButton site={site} value={value} isEn={isEn} busy={busy} />}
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
    </form>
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

function CashMovementsAccordion({ site, lang, isEn, onReverse }) {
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

function CenteredPopupModal({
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
      // The field that the popup asks for, but not under a finger: the screen keyboard would cover what is above it.
      const field = window.matchMedia('(pointer: fine)').matches ? dialogEl.querySelector('[data-first-field=true]') : null;
      (field ?? focusables[0])?.focus();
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
    const cashStatus = describeCashCountStatus(site, lang);
    title = isEn ? 'Record Physical Cash Count' : 'تسجيل العدّ الفعلي للخزينة';
    subtitle = <><bdi>{storeDisplayName(site, isEn)}</bdi> · {displayDate}</>;
    compact = true;
    body = (
      <>
        <TillLines site={site} lang={lang} />
        <p className={styles.lastCount}>
          <span>{isEn ? 'Last count' : 'آخر عدّ'}</span>
          <span>{isolateMoney(cashStatus.detail)}</span>
        </p>
        <CashCountForm leads site={site} value={count} onChange={setCount} lang={lang} isEn={isEn} busy={busy} onSave={onSaveCashCount} />
      </>
    );
    footer = <SaveCountButton site={site} value={count} isEn={isEn} busy={busy} />;
  } else if (modal.type === 'receivables') {
    title = isEn ? 'Branch Receivables & Settlements' : 'مستحقات الفروع ودفعات التسديد';
    subtitle = isEn
      ? 'Payments deduct from Online treasury only when actually dispatched to the branch.'
      : 'دفعات التسديد تُخصم من خزينة الأونلاين عند الدفع الفعلي للفرع فقط وتظهر ضمن حركات الدفع اليوم.';
    compact = true;
    const maxAvail = Number(selectedRec?.available_amount || 0);
    const canPay = !busy && isMoneyAmount(settleAmount, { max: maxAvail });
    if (role === 'online' && selectedRec) {
      footer = (
        <button type="submit" form="settle-form" className={styles.primaryBtn} disabled={!canPay}>
          <SendIcon size={15} aria-hidden="true" />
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
          <form id="settle-form" className={styles.sectionDividerStack} noValidate
            onSubmit={(event) => { event.preventDefault(); if (canPay) onSendSettlement(selectedRec.store_id, settleAmount); }}>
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
                  first
                  isEn={isEn}
                  busy={busy}
                  onChange={setSettleDraft}
                />
              </div>
            </div>
          </form>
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

/**
 * The Admin site audit popup ("تدقيق وكشف خزينة") outside the home workbench, for the Treasury
 * Management page's statement action. It renders the same popup with the workbench theme tokens.
 */
export function SiteAuditDialog({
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
export function BranchReceivablesButton({ receivables, language, theme, onSendSettlement }) {
  const prefersDark = usePrefersDark();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const lang = language === 'en' ? 'en' : 'ar';
  const isEn = lang === 'en';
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
        <SendIcon size={16} aria-hidden="true" />
        <span>{isEn ? 'Settle Branch Receivables' : 'تسديد مستحقات الفروع'}</span>
      </button>
      {open ? (
        <CenteredPopupModal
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

/** The popups of a home: counting the till, paying a branch, and a store's statement. */
export function HomePopups({ modal, error, lang, theme, sites, ...props }) {
  const prefersDark = usePrefersDark();
  const siteMap = useMemo(() => Object.fromEntries(sites.map((site) => [site.store_id, site])), [sites]);
  if (!modal) return null;
  return (
    <div className={`${styles.workbench} ${styles.workbenchInline}`} data-theme={resolveEffectiveTheme(theme, prefersDark)}>
      <CenteredPopupModal modal={modal} saveError={error} lang={lang} isEn={lang === 'en'} sites={sites} siteMap={siteMap} {...props} />
    </div>
  );
}

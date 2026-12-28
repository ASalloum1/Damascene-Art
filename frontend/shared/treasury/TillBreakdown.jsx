// How a till's calculated balance came about: the three numbered parts of the approved #95 and #99 statement.
import { describeCashCountStatus, formatMoney, formatSignedMoney } from '../dailyWorkbenchHelpers.mjs';
import { countWords } from '../countWords.mjs';
import { timeText } from '../staffDateTime.mjs';
import { managementMovementMeta } from '../treasuryMovementLabels.mjs';
import { isolateMoney } from '../inlineValue.jsx';
import { balanceText } from './tillBalance.js';
import styles from '../DailyWorkbench.module.css';

export default function TillBreakdown({ site, lang }) {
  const Breakdown = site.kind === 'online' ? OnlineAccountingBreakdown : BranchAccountingBreakdown;
  return <Breakdown site={site} lang={lang} isEn={lang === 'en'} />;
}

export function pillClass(tone) {
  if (tone === 'danger') return styles.pillDanger;
  if (tone === 'warning') return styles.pillWarning;
  if (tone === 'success') return styles.pillSuccess;
  if (tone === 'info') return styles.pillInfo;
  if (tone === 'gold') return styles.pillGold;
  return styles.pillNeutral;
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

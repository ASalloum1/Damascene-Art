import { useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import {
  describeCashCountStatus,
  formatBusinessDate,
  formatMoney,
  resolveEffectiveTheme,
  toCents,
} from './dailyWorkbenchHelpers.mjs';
import AmountInput from './home/AmountInput.jsx';
import { TillLines } from './home/Money.jsx';
import { isMoneyAmount } from './moneyAmount.mjs';
import { useUnsavedChanges } from './unsavedChanges.js';
import { storeDisplayName } from './storeDisplayName.mjs';
import { branchDueAmount } from './reports/receivablesModel.js';
import { isolateMoney } from './inlineValue.jsx';
import styles from './DailyWorkbench.module.css';
import SendIcon from './SendIcon.jsx';
import StaffDialogClose from './StaffDialogClose.jsx';
import CashCountForm, { SaveCountButton } from './treasury/CashCountForm.jsx';
import TillPanel from './treasury/TillPanel.jsx';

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
  onSaveCashCount,
  onSendSettlement,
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
          onSaveCashCount={() => {}}
          onSendSettlement={send}
        />
      ) : null}
    </div>
  );
}

/** What a home opens over itself: counting the till, paying a branch, and a till beside the list. */
export function HomePopups({ modal, error, lang, theme, sites, onSwitchSite, onWithdrawSite, onReverseMovement, ...props }) {
  const prefersDark = usePrefersDark();
  const siteMap = useMemo(() => Object.fromEntries(sites.map((site) => [site.store_id, site])), [sites]);
  if (!modal) return null;
  if (modal.type === 'site') {
    const admin = props.role === 'admin';
    return siteMap[modal.siteId] ? (
      <TillPanel site={siteMap[modal.siteId]} sites={sites} lang={lang} businessDate={props.businessDate} busy={props.busy} error={error} onClose={props.onClose}
        onSelect={onSwitchSite} onSaveCount={admin ? undefined : props.onSaveCashCount} onWithdraw={admin ? onWithdrawSite : undefined} onReverse={admin ? onReverseMovement : undefined} />
    ) : null;
  }
  return (
    <div className={`${styles.workbench} ${styles.workbenchInline}`} data-theme={resolveEffectiveTheme(theme, prefersDark)}>
      <CenteredPopupModal modal={modal} saveError={error} lang={lang} isEn={lang === 'en'} sites={sites} siteMap={siteMap} {...props} />
    </div>
  );
}

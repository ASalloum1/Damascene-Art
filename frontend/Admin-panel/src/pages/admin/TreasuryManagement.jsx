import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, ArrowDownToLine, ArrowUpFromLine, Eye, PlusCircle, RefreshCw, Scale, Send, Undo2, WalletCards } from 'lucide-react';
import { ApiError, createManagementDeposit, createManagementSpending, createStoreTreasuryFunding, createTreasuryCashCount, createTreasuryVarianceAdjustment, createTreasuryWithdrawal, describeApiError, fetchManagementTreasury } from '../../api/adminApi.js';
import Button from '../../components/ui/Button.jsx';
import Modal from '../../components/ui/Modal.jsx';
import { useAuthPreferences } from '../../../../shared/authPreferencesContext.js';
import { CountStatusPill, ReverseMovementDialog, StoreStatementDialog, TypePill, VarianceAdjustmentDialog, VarianceClosureFields } from './TreasuryCorrections.jsx';
import { CORRECTION_COPY, correctionConflict, hasOpenVariance, movementNote, reversalTarget } from './treasuryCorrectionsModel.js';
import { cents, decimal, formatDateTime, money, newIdempotencyKey } from './treasuryMoney.js';
import styles from './TreasuryManagement.module.css';

const COPY = {
  ar: {
    title: 'إدارة الخزائن',
    intro: 'تابع نقد المتاجر وخزينة الإدارة، وسجّل الصرف والإيداع وتمويل الفروع.',
    managementBalance: 'خزينة الإدارة',
    managementBalanceHint: 'منفصلة عن نقد المتاجر والمحافظ الإلكترونية.',
    sitesBalance: 'نقد المتاجر (4)',
    sitesBalanceHint: 'إجمالي النقد المتاح للسحب في الأونلاين COD والفروع الثلاثة.',
    withdrawFromStore: 'سحب من متجر',
    chooseStore: 'اختر متجراً',
    withdrawalTitle: 'سحب نقد من متجر',
    sitesTab: (count) => `خزائن المتاجر (${count})`,
    ledgerTab: 'سجل خزينة الإدارة',
    summaryTab: 'ملخص الصرف',
    spendAction: 'صرف',
    depositAction: 'إيداع مباشر',
    fundAction: 'تحويل لمتجر',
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
    noMovements: 'لا توجد حركات مسجلة في خزينة الإدارة بعد.',
    noSites: 'لا توجد خزائن متاجر نشطة.',
    noCount: 'تعذّر تحميل أرصدة الخزائن.',
    retry: 'إعادة المحاولة',
    full: 'تصفير كامل',
    partial: 'سحب جزئي (مع عهدة)',
    dialogPrefix: 'سحب من',
    calculated: 'الرصيد المحسوب الآن',
    withdrawAmount: 'المبلغ المستلم',
    managementAfterWithdrawal: 'رصيد خزينة الإدارة بعد السحب',
    partialAmount: 'مبلغ السحب',
    note: 'ملاحظة (اختياري)',
    countSummary: '+ تسجيل عدّ فعلي أو فرق جرد',
    actualCash: 'النقد الفعلي قبل السحب',
    countHint: 'يُحفظ العدّ كسجل تدقيق مستقل. يمكنك إغلاق الفرق بتسوية مسبّبة أو تركه لمراجعته لاحقاً.',
    remaining: 'الرصيد الدفتري بعد السحب',
    discrepancy: 'سيبقى فرق العدّ ظاهراً في الرصيد الدفتري حتى تُسجّل تسوية مسبّبة.',
    countAboveBalance: 'العدّ أكبر من رصيد الدفتر. أغلق الفرق بتسوية لسحب كامل النقد المعدود، أو اختر سحباً جزئياً حتى الرصيد المتاح.',
    adjustmentSavedFailure: 'تم حفظ العدّ وتسوية الفرق. لم يكتمل السحب، أعد المحاولة لمتابعة السحب بالتسوية نفسها.',
    adjustmentSuccess: 'تم تسجيل تسوية فرق الجرد وتحديث رصيد المتجر، ولم يُسجّل أي سحب.',
    successWithAdjustment: 'تم تسجيل تسوية فرق الجرد والسحب وتحديث رصيد الخزانتين.',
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
    movement: 'الحركة',
    noteColumn: 'الملاحظة',
    summaryTitle: 'ملخص الصرف حسب الفئة',
    summaryHint: 'يعرض هذا الملخص الصرف المسجل مباشرة من خزينة الإدارة.',
    category: 'فئة الصرف',
    categories: { salaries: 'رواتب', owner_draw: 'مسحوبات المالك', general_admin: 'مصاريف إدارية', other: 'أخرى' },
    movementTypes: { treasury_withdrawal: 'استلام نقد من متجر', management_treasury_spending: 'صرف من خزينة الإدارة', management_treasury_deposit: 'إيداع نقدي مباشر', site_cash_funding: 'تمويل خزينة متجر' },
    total: 'إجمالي الصرف',
    operationAmount: 'المبلغ',
    spendingNote: 'ملاحظة الصرف (اختيارية، إلزامية لفئة أخرى)',
    depositNote: 'ملاحظة الإيداع (إلزامية)',
    fundingNote: 'ملاحظة التحويل (اختيارية)',
    depositNoteRequired: 'ملاحظة الإيداع مطلوبة.',
    noteRequired: 'أضف ملاحظة قبل التأكيد.',
    categoryRequiredNote: 'تتطلب فئة أخرى توضيح سبب الصرف.',
    amountMustBePositive: 'أدخل مبلغاً أكبر من صفر.',
    operationOverBalance: 'المبلغ يتجاوز رصيد خزينة الإدارة المتاح.',
    spendingTitle: 'صرف من خزينة الإدارة',
    depositTitle: 'إيداع نقدي مباشر في خزينة الإدارة',
    fundingTitle: 'تمويل خزينة المتجر',
    confirmSpending: 'تأكيد الصرف',
    confirmDeposit: 'تأكيد الإيداع',
    confirmFunding: 'تأكيد التمويل',
    operationSaving: 'جارٍ تسجيل الحركة…',
    spendingSuccess: 'تم تسجيل الصرف من خزينة الإدارة.',
    depositSuccess: 'تم تسجيل الإيداع في خزينة الإدارة.',
    fundingSuccess: 'تم تحويل النقد إلى خزينة المتجر.',
    operationStale: 'تغير رصيد الخزينة. راجع الرصيد والمبلغ ثم أكد الحركة مجدداً.',
    operationError: 'تعذّر تسجيل الحركة. راجع البيانات وحاول مجدداً.',
    notAvailable: 'غير متاح',
    cancelOperation: 'إلغاء',
  },
  en: {
    title: 'Treasury Management',
    intro: 'Review store cash and the management treasury, then record spending, deposits, and store funding.',
    managementBalance: 'Management Treasury',
    managementBalanceHint: 'Separate from store cash and electronic wallets.',
    sitesBalance: 'Stores Cash (4)',
    sitesBalanceHint: 'Available cash across Online COD and the 3 physical branches.',
    withdrawFromStore: 'Withdraw from Store',
    chooseStore: 'Choose a store',
    withdrawalTitle: 'Withdraw from store',
    sitesTab: (count) => `Store treasuries (${count})`,
    ledgerTab: 'Management treasury ledger',
    summaryTab: 'Spending Summary',
    spendAction: 'Disburse',
    depositAction: 'Direct Deposit',
    fundAction: 'Transfer to Store',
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
    noMovements: 'No management treasury movements have been recorded.',
    noSites: 'There are no active store treasuries.',
    noCount: 'Treasury balances could not be loaded.',
    retry: 'Try again',
    full: 'Withdraw full balance',
    partial: 'Partial withdrawal (leave cash)',
    dialogPrefix: 'Withdraw from',
    calculated: 'Current calculated balance',
    withdrawAmount: 'Cash received',
    managementAfterWithdrawal: 'Management treasury after withdrawal',
    partialAmount: 'Withdrawal amount',
    note: 'Note (optional)',
    countSummary: '+ Record cash count or variance',
    actualCash: 'Physical cash before withdrawal',
    countHint: 'The count is saved as a separate audit record. Close the difference with a reasoned adjustment, or leave it for later review.',
    remaining: 'Book balance after withdrawal',
    discrepancy: 'The count difference stays visible in the book balance until a reasoned adjustment is recorded.',
    countAboveBalance: 'The physical count is above the book balance. Close the difference to withdraw all counted cash, or choose a partial withdrawal up to the available book balance.',
    adjustmentSavedFailure: 'The count and variance adjustment are saved. The withdrawal did not finish; retry to continue with the same adjustment.',
    adjustmentSuccess: 'Variance adjustment recorded and the store balance updated. No withdrawal was made.',
    successWithAdjustment: 'Variance adjustment and withdrawal recorded. Both treasury balances are updated.',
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
    movement: 'Movement',
    noteColumn: 'Note',
    summaryTitle: 'Spending summary by category',
    summaryHint: 'This summary includes spending recorded directly from the management treasury.',
    category: 'Disbursement category',
    categories: { salaries: 'Salaries', owner_draw: 'Owner withdrawals', general_admin: 'Administration expenses', other: 'Other' },
    movementTypes: { treasury_withdrawal: 'Cash received from store', management_treasury_spending: 'Management treasury spending', management_treasury_deposit: 'Direct cash deposit', site_cash_funding: 'Store treasury funding' },
    total: 'Total spending',
    operationAmount: 'Amount',
    spendingNote: 'Spending note (optional, required for Other)',
    depositNote: 'Deposit note (required)',
    fundingNote: 'Transfer note (optional)',
    depositNoteRequired: 'A deposit note is required.',
    noteRequired: 'Add a note before confirming.',
    categoryRequiredNote: 'Other spending requires a reason.',
    amountMustBePositive: 'Enter an amount greater than zero.',
    operationOverBalance: 'The amount exceeds the available management treasury balance.',
    spendingTitle: 'Spend from management treasury',
    depositTitle: 'Direct cash deposit to management treasury',
    fundingTitle: 'Fund store treasury',
    confirmSpending: 'Confirm spending',
    confirmDeposit: 'Confirm deposit',
    confirmFunding: 'Confirm funding',
    operationSaving: 'Recording movement…',
    spendingSuccess: 'Management treasury spending recorded.',
    depositSuccess: 'Management treasury deposit recorded.',
    fundingSuccess: 'Cash transferred to the store treasury.',
    operationStale: 'The treasury balance changed. Review the balance and amount, then confirm again.',
    operationError: 'The movement could not be recorded. Review the details and try again.',
    notAvailable: 'Not available',
    cancelOperation: 'Cancel',
  },
};

export default function TreasuryManagementPage() {
  const { preferences } = useAuthPreferences();
  const english = preferences.language === 'en';
  const copy = COPY[english ? 'en' : 'ar'];
  const correctionCopy = CORRECTION_COPY[english ? 'en' : 'ar'];
  const [tab, setTab] = useState('sites');
  const [data, setData] = useState(null);
  const [loadState, setLoadState] = useState('loading');
  const [loadRevision, setLoadRevision] = useState(0);
  const [selectedSite, setSelectedSite] = useState(null);
  const [withdrawalOpen, setWithdrawalOpen] = useState(false);
  const [mode, setMode] = useState('full');
  const [partialAmount, setPartialAmount] = useState('');
  const [actualAmount, setActualAmount] = useState('');
  const [savedCount, setSavedCount] = useState(null);
  const [note, setNote] = useState('');
  const [closeVariance, setCloseVariance] = useState(false);
  const [varianceReason, setVarianceReason] = useState('');
  const [savedAdjustment, setSavedAdjustment] = useState(null);
  const [reverseTarget, setReverseTarget] = useState(null);
  const [statementSite, setStatementSite] = useState(null);
  const [adjustSite, setAdjustSite] = useState(null);
  const [saveState, setSaveState] = useState({ loading: false, error: '', success: '' });
  const [operation, setOperation] = useState(null);
  const [operationDraft, setOperationDraft] = useState({ amount: '', category: 'salaries', note: '' });
  const [operationState, setOperationState] = useState({ loading: false, error: '' });
  const operationKey = useRef(newIdempotencyKey());
  const idempotencyKeys = useRef({ count: newIdempotencyKey(), adjustment: newIdempotencyKey(), withdrawal: newIdempotencyKey() });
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
  const managementBalanceCents = cents(data?.management?.balance);
  const expectedCents = cents(selectedSite?.balance);
  const countIsProvided = actualAmount.trim() !== '';
  const countCents = countIsProvided ? cents(actualAmount) : null;
  const partialCents = partialAmount.trim() === '' ? 0 : cents(partialAmount);
  const withdrawalCents = mode === 'full'
    ? (countCents === null ? expectedCents : countCents)
    : partialCents;
  const varianceCents = countCents === null ? 0 : countCents - expectedCents;
  const applyVariance = countCents !== null && varianceCents !== 0 && closeVariance;
  // Closing the variance first makes the counted cash the book balance available to withdraw.
  const bookCents = applyVariance ? countCents : expectedCents;
  const varianceReasonMissing = applyVariance && !varianceReason.trim();
  const remainingCents = bookCents - withdrawalCents;
  const countBelowWithdrawal = mode === 'partial' && countCents !== null && partialCents > countCents;
  const countAboveLedger = mode === 'full' && countCents !== null && countCents > expectedCents && !applyVariance;
  const countOnly = countIsProvided && countCents === 0;
  const amountInvalid = !countOnly && (withdrawalCents <= 0 || withdrawalCents > bookCents || countBelowWithdrawal || countAboveLedger);
  const withdrawalBlocked = (!countOnly && amountInvalid) || varianceReasonMissing;
  const managementAfterWithdrawalCents = managementBalanceCents + (!countOnly && !amountInvalid ? withdrawalCents : 0);
  const operationAmountCents = cents(operationDraft.amount);
  const operationNoteRequired = operation?.type === 'deposit' || (operation?.type === 'spending' && operationDraft.category === 'other');
  const operationManagementCents = cents(operation?.managementBalance);
  const operationExceedsBalance = ['spending', 'funding'].includes(operation?.type) && operationAmountCents > operationManagementCents;
  const operationInvalid = !operation
    || operationAmountCents <= 0
    || (operation?.type === 'funding' && !operation.site)
    || (operationNoteRequired && !operationDraft.note.trim())
    || operationExceedsBalance;

  const openWithdrawal = (site) => {
    setWithdrawalOpen(true);
    setSelectedSite(site);
    setMode('full');
    setPartialAmount('');
    setActualAmount('');
    setSavedCount(null);
    setSavedAdjustment(null);
    setCloseVariance(false);
    setVarianceReason('');
    setNote('');
    setSaveState({ loading: false, error: '', success: '' });
    idempotencyKeys.current = { count: newIdempotencyKey(), adjustment: newIdempotencyKey(), withdrawal: newIdempotencyKey() };
  };

  const openWithdrawalPicker = () => openWithdrawal(null);

  const selectWithdrawalSite = (siteId) => {
    const site = sites.find((candidate) => String(candidate.store.id) === siteId);
    if (site) openWithdrawal(site);
    else setSelectedSite(null);
  };

  const closeWithdrawal = () => {
    if (saveState.loading) return;
    setWithdrawalOpen(false);
    setSelectedSite(null);
  };

  const refresh = () => {
    setLoadState('loading');
    setLoadRevision((value) => value + 1);
  };

  const reloadAfterConflict = async () => {
    try {
      const refreshed = await fetchManagementTreasury();
      setData(refreshed);
      setLoadState('ready');
      setStatementSite((current) => current ? refreshed.sites.find((site) => site.store.id === current.store.id) ?? current : current);
      setAdjustSite((current) => current ? refreshed.sites.find((site) => site.store.id === current.store.id) ?? current : current);
    } catch (error) {
      console.error('TreasuryManagementPage.reloadAfterConflict: failed to refresh balances', { status: error?.status, message: error?.message });
    }
  };

  const finishCorrection = (message) => {
    setReverseTarget(null);
    setAdjustSite(null);
    setSaveState({ loading: false, error: '', success: message });
    refresh();
  };

  const openOperation = (type, site = null) => {
    setOperation({
      type,
      site,
      managementBalance: data?.management?.balance ?? '0.00',
      siteBalance: site?.balance ?? null,
    });
    setOperationDraft({ amount: '', category: 'salaries', note: '' });
    setOperationState({ loading: false, error: '' });
    setSaveState({ loading: false, error: '', success: '' });
    operationKey.current = newIdempotencyKey();
  };

  const selectFundingSite = (siteId) => {
    const site = sites.find((candidate) => String(candidate.store.id) === siteId) || null;
    setOperation((current) => current?.type === 'funding'
      ? { ...current, site, siteBalance: site?.balance ?? null }
      : current);
    setOperationDraft((draft) => ({ ...draft, amount: '', note: '' }));
    operationKey.current = newIdempotencyKey();
  };

  const closeOperation = () => {
    if (operationState.loading) return;
    setOperation(null);
  };

  const submitOperation = async (event) => {
    event.preventDefault();
    if (!operation || operationInvalid || operationState.loading) return;
    setOperationState({ loading: true, error: '' });
    const amount = decimal(operationAmountCents);
    const cleanNote = operationDraft.note.trim();

    try {
      let successMessage;
      if (operation.type === 'spending') {
        await createManagementSpending({
          amount,
          category: operationDraft.category,
          expected_balance: operation.managementBalance,
          idempotency_key: operationKey.current,
          ...(cleanNote ? { note: cleanNote } : {}),
        });
        successMessage = copy.spendingSuccess;
      } else if (operation.type === 'deposit') {
        await createManagementDeposit({
          amount,
          expected_balance: operation.managementBalance,
          note: cleanNote,
          idempotency_key: operationKey.current,
        });
        successMessage = copy.depositSuccess;
      } else {
        await createStoreTreasuryFunding({
          store_id: operation.site.store.id,
          amount,
          management_expected_balance: operation.managementBalance,
          store_expected_balance: operation.siteBalance,
          idempotency_key: operationKey.current,
          ...(cleanNote ? { note: cleanNote } : {}),
        });
        successMessage = copy.fundingSuccess;
      }

      setOperation(null);
      setOperationState({ loading: false, error: '' });
      setSaveState({ loading: false, error: '', success: successMessage });
      refresh();
    } catch (error) {
      console.error('TreasuryManagementPage.submitOperation: failed to record management treasury movement', { status: error?.status, message: error?.message });
      let message = describeApiError(error, copy.operationError);
      if (error instanceof ApiError && error.status === 409) {
        message = copy.operationStale;
        operationKey.current = newIdempotencyKey();
        try {
          const refreshed = await fetchManagementTreasury();
          setData(refreshed);
          setLoadState('ready');
          setOperation((current) => current ? {
            ...current,
            managementBalance: refreshed.management.balance,
            siteBalance: current.site ? refreshed.sites.find((site) => site.store.id === current.site.store.id)?.balance ?? current.siteBalance : current.siteBalance,
          } : current);
        } catch (refreshError) {
          console.error('TreasuryManagementPage.submitOperation: failed to refresh after conflict', { status: refreshError?.status, message: refreshError?.message });
        }
      }
      setOperationState({ loading: false, error: message });
    }
  };

  const handleTabKeyDown = (event) => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    const tabNames = ['sites', 'ledger', 'summary'];
    const currentIndex = tabNames.indexOf(tab);
    const movesForward = english ? event.key === 'ArrowRight' : event.key === 'ArrowLeft';
    const next = tabNames[(currentIndex + (movesForward ? 1 : -1) + tabNames.length) % tabNames.length];
    setTab(next);
    document.getElementById(next === 'sites' ? 'treasury-sites-tab' : next === 'ledger' ? 'management-ledger-tab' : 'spending-summary-tab')?.focus();
  };

  const submitWithdrawal = async (event) => {
    event.preventDefault();
    if (!selectedSite || withdrawalBlocked || saveState.loading) return;
    setSaveState({ loading: true, error: '', success: '' });
    let countForWithdrawal = savedCount;
    let adjustmentForWithdrawal = savedAdjustment;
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

      if (applyVariance && !adjustmentForWithdrawal) {
        const result = await createTreasuryVarianceAdjustment({
          count_id: countForWithdrawal.id,
          expected_balance: selectedSite.balance,
          reason: varianceReason.trim(),
          idempotency_key: idempotencyKeys.current.adjustment,
        });
        adjustmentForWithdrawal = result.adjustment;
        setSavedAdjustment(result.adjustment);
      }

      if (countOnly) {
        setSaveState({ loading: false, error: '', success: adjustmentForWithdrawal ? copy.adjustmentSuccess : copy.countOnlySuccess });
        setSelectedSite(null);
        refresh();
        return;
      }

      await createTreasuryWithdrawal({
        store_id: selectedSite.store.id,
        mode,
        expected_balance: adjustmentForWithdrawal ? adjustmentForWithdrawal.site_balance_after : selectedSite.balance,
        idempotency_key: idempotencyKeys.current.withdrawal,
        ...(mode === 'partial' ? { amount: decimal(partialCents) } : {}),
        ...(countForWithdrawal ? { cash_count_id: countForWithdrawal.id } : {}),
        ...(note.trim() ? { note: note.trim() } : {}),
      });
      setSaveState({ loading: false, error: '', success: adjustmentForWithdrawal ? copy.successWithAdjustment : copy.success });
      setSelectedSite(null);
      refresh();
    } catch (error) {
      console.error('TreasuryManagementPage.submitWithdrawal: failed to record withdrawal', { storeId: selectedSite.store.id, status: error?.status, message: error?.message });
      const conflict = error instanceof ApiError && error.status === 409;
      const correction = applyVariance && countForWithdrawal && !adjustmentForWithdrawal ? correctionConflict(error) : null;
      let errorMessage = conflict
        ? (correction && correction !== 'stale' ? correctionCopy.conflicts[correction] : (countForWithdrawal ? copy.withdrawalStale : copy.countStale))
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
        setSavedAdjustment(null);
        idempotencyKeys.current = { count: newIdempotencyKey(), adjustment: newIdempotencyKey(), withdrawal: newIdempotencyKey() };
      } else if (adjustmentForWithdrawal) {
        errorMessage = `${copy.adjustmentSavedFailure} ${errorMessage}`;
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
            <span>{copy.sitesBalance}</span>
            <strong>{data ? money(totalSitesBalance, currency) : '—'}</strong>
            <small>{copy.sitesBalanceHint}</small>
          </article>
        </div>
        <div className={styles.summaryActions}>
          <Button icon={ArrowDownToLine} onClick={openWithdrawalPicker}>{copy.withdrawFromStore}</Button>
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

      {saveState.success ? <p className={styles.success} role="status">{saveState.success}</p> : null}
      {loadState === 'loading' ? <p className={styles.loading} role="status">{english ? 'Loading treasury balances…' : 'جارٍ تحميل أرصدة الخزائن…'}</p> : null}
      {loadState === 'error' ? <p className={styles.error} role="alert"><AlertTriangle size={18} aria-hidden="true" />{copy.noCount}<button type="button" onClick={refresh}>{copy.retry}</button></p> : null}

      {loadState === 'ready' && tab === 'sites' ? <section id="treasury-sites-panel" role="tabpanel" aria-labelledby="treasury-sites-tab" className={styles.tableSection}>
        <h2>{copy.sitesTab(sites.length)}</h2>
        {sites.length ? <div className={styles.tableWrap}>
          <table className={styles.table}>
            <thead><tr><th scope="col">{copy.store}</th><th scope="col">{copy.cashKind}</th><th scope="col">{copy.balance}</th><th scope="col">{correctionCopy.countColumn}</th><th scope="col">{copy.action}</th></tr></thead>
            <tbody>{sites.map((site) => <tr key={site.store.id} data-testid={`treasury-site-${site.store.id}`}>
              <th scope="row">{site.store.name}</th>
              <td>{site.store.cash_type === 'cod' ? copy.onlineCash : copy.branchCash}</td>
              <td className={styles.number}>{money(site.balance, currency)}</td>
              <td><CountStatusPill site={site} copy={correctionCopy} currency={currency} /></td>
              <td><div className={styles.rowActions}>
                <Button size="sm" variant="outline" icon={ArrowDownToLine} onClick={() => openWithdrawal(site)} disabled={cents(site.balance) <= 0}>{copy.withdraw}</Button>
                <Button size="sm" variant="ghost" icon={Eye} onClick={() => setStatementSite(site)}>{correctionCopy.statement}</Button>
                {hasOpenVariance(site) ? <Button size="sm" variant="outline" icon={Scale} onClick={() => setAdjustSite(site)}>{correctionCopy.settleVariance}</Button> : null}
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
              <th scope="row"><bdi>{movement.reference}</bdi></th>
              <td>{movement.type === 'movement_reversal' ? <TypePill type="movement_reversal" copy={correctionCopy} /> : movement.type === 'management_treasury_spending' ? copy.categories[movement.category] : (copy.movementTypes[movement.type] || movement.type)}
                {movement.reversed_by ? <> <span className={`${styles.pill} ${styles.pillNeutral}`}>{correctionCopy.reversedLabel} (<bdi>{movement.reversed_by}</bdi>)</span></> : null}</td>
              <td>{movement.store?.name || movement.source_store?.name || '—'}</td>
              <td className={styles.number}>{money(movement.signed_amount ?? movement.amount, currency)}</td>
              <td className={styles.number}>{money(movement.balance_after ?? movement.management_balance_after, currency)}</td>
              <td>{movement.recorded_by || movement.withdrawn_by || '—'}</td>
              <td>{movementNote(movement, english)}</td>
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
              {['salaries', 'owner_draw', 'general_admin', 'other'].map((category) => <tr key={category}>
                <th scope="row">{copy.categories[category]}</th>
                <td className={styles.number}>{money(spendingSummary.by_category?.[category] || '0.00', currency)}</td>
              </tr>)}
              <tr className={styles.totalRow}><th scope="row">{copy.total}</th><td className={styles.number}>{money(spendingSummary.total, currency)}</td></tr>
            </tbody>
          </table>
        </div>
        <p className={styles.summaryHint}>{copy.summaryHint}</p>
      </section> : null}

      <Modal
        isOpen={withdrawalOpen}
        onClose={closeWithdrawal}
        title={selectedSite ? `${copy.dialogPrefix} ${selectedSite.store.name}` : copy.withdrawalTitle}
        closeLabel={english ? 'Close' : 'إغلاق'}
        theme={preferences.theme}
        lang={english ? 'en' : 'ar'}
        dir={english ? 'ltr' : 'rtl'}
        size="md"
        closeOnBackdrop={!saveState.loading}
        footer={(
          <>
            <Button variant="ghost" onClick={closeWithdrawal} disabled={saveState.loading}>{copy.cancel}</Button>
            {selectedSite ? <Button type="submit" form="treasury-withdrawal-form" loading={saveState.loading} disabled={withdrawalBlocked}>{countOnly ? copy.recordCount : copy.confirm}</Button> : null}
          </>
        )}
      >
        {withdrawalOpen ? <form id="treasury-withdrawal-form" className={styles.withdrawalForm} onSubmit={submitWithdrawal}>
          <label className={styles.field}>
            <span>{copy.store}</span>
            <select aria-label={copy.store} value={selectedSite?.store.id ?? ''} disabled={saveState.loading} onChange={(event) => selectWithdrawalSite(event.target.value)}>
              <option value="">{copy.chooseStore}</option>
              {sites.map((site) => <option key={site.store.id} value={site.store.id}>{site.store.name} ({money(site.balance, currency)})</option>)}
            </select>
          </label>
          {selectedSite ? <>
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
            {countCents !== null ? <VarianceClosureFields
              diffCents={varianceCents}
              calculatedCents={expectedCents}
              closeVariance={closeVariance}
              onCloseVarianceChange={(checked) => { setCloseVariance(checked); idempotencyKeys.current.withdrawal = newIdempotencyKey(); }}
              reason={varianceReason}
              onReasonChange={(value) => { setVarianceReason(value); idempotencyKeys.current.adjustment = newIdempotencyKey(); }}
              disabled={Boolean(savedAdjustment) || saveState.loading}
              copy={correctionCopy}
              currency={currency}
            /> : null}
          </details>

          <label className={styles.field}>
            <span>{copy.note}</span>
            <textarea aria-label={copy.note} maxLength={500} rows={1} value={note} onChange={(event) => { setNote(event.target.value); idempotencyKeys.current.withdrawal = newIdempotencyKey(); }} />
          </label>

          <dl className={styles.preview}>
            <div><dt>{copy.withdrawAmount}</dt><dd>{money(withdrawalCents / 100, currency)}</dd></div>
            <div><dt>{copy.remaining}</dt><dd>{money(remainingCents / 100, currency)}</dd></div>
            <div><dt>{copy.managementAfterWithdrawal}</dt><dd data-testid="management-after-withdrawal">{money(managementAfterWithdrawalCents / 100, currency)}</dd></div>
          </dl>
          {countCents !== null && countCents !== expectedCents && !applyVariance ? <p className={styles.discrepancy} role="note">{copy.discrepancy}</p> : null}
          {varianceReasonMissing ? <p className={styles.noteHint} role="note">{correctionCopy.varianceReasonRequired}</p> : null}
          {countAboveLedger ? <p className={styles.validation} role="alert">{copy.countAboveBalance}</p> : null}
          {countBelowWithdrawal ? <p className={styles.validation} role="alert">{copy.partialCountError}</p> : null}
          {withdrawalCents <= 0 ? <p className={styles.validation} role="alert">{copy.noPositiveCash}</p> : null}
          {withdrawalCents > bookCents && !countAboveLedger ? <p className={styles.validation} role="alert">{copy.amountExceeds}</p> : null}
          {saveState.error ? <p className={styles.validation} role="alert">{saveState.error}</p> : null}
          </> : null}
        </form> : null}
      </Modal>

      <Modal
        isOpen={Boolean(operation)}
        onClose={closeOperation}
        title={operation?.type === 'spending' ? copy.spendingTitle : operation?.type === 'deposit' ? copy.depositTitle : operation?.site ? `${copy.fundingTitle}: ${operation.site.store.name}` : copy.fundingTitle}
        closeLabel={english ? 'Close' : 'إغلاق'}
        theme={preferences.theme}
        lang={english ? 'en' : 'ar'}
        dir={english ? 'ltr' : 'rtl'}
        size="md"
        closeOnBackdrop={!operationState.loading}
        footer={(
          <>
            <Button variant="ghost" onClick={closeOperation} disabled={operationState.loading}>{copy.cancelOperation}</Button>
            <Button type="submit" form="management-treasury-operation-form" loading={operationState.loading} disabled={operationInvalid}>
              {operation?.type === 'spending' ? copy.confirmSpending : operation?.type === 'deposit' ? copy.confirmDeposit : copy.confirmFunding}
            </Button>
          </>
        )}
      >
        {operation ? <form id="management-treasury-operation-form" className={styles.operationForm} onSubmit={submitOperation}>
          <p className={styles.currentBalance}><span>{copy.managementBalance}</span><strong>{money(operation.managementBalance, currency)}</strong></p>
          {operation.type === 'funding' ? <>
            <label className={styles.field}>
              <span>{copy.store}</span>
              <select aria-label={copy.store} value={operation.site?.store.id ?? ''} onChange={(event) => selectFundingSite(event.target.value)}>
                <option value="">{copy.chooseStore}</option>
                {sites.map((site) => <option key={site.store.id} value={site.store.id}>{site.store.name} ({money(site.balance, currency)})</option>)}
              </select>
            </label>
            {operation.site ? <p className={styles.currentBalance}><span>{copy.balance}: {operation.site.store.name}</span><strong>{money(operation.siteBalance, currency)}</strong></p> : null}
          </> : null}

          {operation.type === 'spending' ? <label className={styles.field}>
            <span>{copy.category}</span>
            <select aria-label={copy.category} value={operationDraft.category} onChange={(event) => setOperationDraft((draft) => ({ ...draft, category: event.target.value }))}>
              {['salaries', 'owner_draw', 'general_admin', 'other'].map((category) => <option key={category} value={category}>{copy.categories[category]}</option>)}
            </select>
          </label> : null}

          <label className={styles.field}>
            <span>{copy.operationAmount}</span>
            <input aria-label={copy.operationAmount} lang="en" dir="ltr" type="number" min="0.01" max="999999999999.99" step="0.01" inputMode="decimal" value={operationDraft.amount} onChange={(event) => setOperationDraft((draft) => ({ ...draft, amount: event.target.value }))} />
          </label>

          <label className={styles.field}>
            <span>{operation.type === 'spending' ? copy.spendingNote : operation.type === 'deposit' ? copy.depositNote : copy.fundingNote}</span>
            <textarea
              aria-label={operation.type === 'spending' ? copy.spendingNote : operation.type === 'deposit' ? copy.depositNote : copy.fundingNote}
              maxLength={500}
              rows={2}
              required={operationNoteRequired}
              value={operationDraft.note}
              onChange={(event) => setOperationDraft((draft) => ({ ...draft, note: event.target.value }))}
            />
          </label>

          <dl className={styles.preview}>
            <div><dt>{copy.operationAmount}</dt><dd>{money(operationAmountCents / 100, currency)}</dd></div>
            {operation.type !== 'deposit' ? <div><dt>{copy.remaining}</dt><dd>{money((operationManagementCents - operationAmountCents) / 100, currency)}</dd></div> : null}
          </dl>
          {operationDraft.amount && operationAmountCents <= 0 ? <p className={styles.validation} role="alert">{copy.amountMustBePositive}</p> : null}
          {operationExceedsBalance ? <p className={styles.validation} role="alert">{copy.operationOverBalance}</p> : null}
          {operationNoteRequired && !operationDraft.note.trim() ? <p className={styles.noteHint} role="note">{operation.type === 'deposit' ? copy.depositNoteRequired : copy.categoryRequiredNote}</p> : null}
          {operationState.error ? <p className={styles.validation} role="alert">{operationState.error}</p> : null}
        </form> : null}
      </Modal>

      <StoreStatementDialog
        site={statementSite}
        english={english}
        theme={preferences.theme}
        revision={loadRevision}
        onClose={() => setStatementSite(null)}
        onReverse={(target) => { setStatementSite(null); setReverseTarget(target); }}
        onWithdraw={(site) => { setStatementSite(null); openWithdrawal(site); }}
      />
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
        managementBalance={data?.management?.balance ?? '0.00'}
        english={english}
        theme={preferences.theme}
        onClose={() => setReverseTarget(null)}
        onPosted={finishCorrection}
        onConflict={reloadAfterConflict}
      />
    </div>
  );
}

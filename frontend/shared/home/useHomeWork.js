import { useCallback, useState } from 'react';
import { apiErrorMessage, serverMessageOf } from '../apiErrorMessages.mjs';
import { countWords } from '../countWords.mjs';
import { formatMoney } from '../dailyWorkbenchHelpers.mjs';
import { forgetTask, typeInTask } from '../taskDrafts.mjs';

/** What a failed action says: picked by the request's status, never the server's own text (#243). */
function failureText(error, english) {
  const fallback = english ? 'Unable to complete the action right now.' : 'تعذّر تنفيذ الإجراء حالياً، حاول مرة أخرى.';
  if (typeof error?.status !== 'number') return fallback;
  return apiErrorMessage({ status: error.status, body: error.body ?? error.payload }, { lang: english ? 'en' : 'ar', fallback });
}

const CHANGED = [
  'تغيّر رصيد الخزينة قبل الحفظ. تم تحديث البيانات تلقائياً، راجع الرصيد المحدّث ثم أعد المحاولة.',
  'The treasury balance changed before saving. The dashboard has been refreshed; review the updated balance and retry.',
];

/** What a counted payment did: all of it came, some of it, or nothing. A shortage says who knows about it. */
function receiptWords({ amount, missing }) {
  const [came, left] = [amount, missing].map(formatMoney);
  if (!(missing > 0)) return [`تم تأكيد استلام ${came} وتحديث خزينة الفرع والمستحق.`, `Confirmed receipt of ${came} and updated branch treasury.`];
  if (Number(amount) === 0) return [`سُجّل أن الدفعة لم تصل: ${left} قيد التحقق، وأُبلغ مدير المتاجر.`, `Recorded that the payment did not come: ${left} is under verification, and the stores manager was told.`];
  return [`سُجّل استلام ${came}. الباقي ${left} قيد التحقق، وأُبلغ مدير المتاجر.`, `Recorded receipt of ${came}. The other ${left} is under verification, and the stores manager was told.`];
}

/** What each kind of work sends, and what the toast says when it is done. */
const TASK_ACTIONS = {
  confirm_settlement_receipt: (actions, p) => [() => actions.confirmSettlementReceipt?.(p.settlementId, p.amount),
    ...receiptWords(p)],
  ship_transfer: (actions, p) => [() => actions.shipTransfer?.(p.transfer_id), 'تم تأكيد إرسال التحويل بنجاح.', 'Transfer dispatch confirmed.'],
  receive_transfer: (actions, p) => [() => actions.receiveTransfer?.(p.transferId, p.quantity),
    `تم تأكيد استلام ${countWords('piece', p.quantity, 'ar', { afterPreposition: true })} على التحويل.`, `Confirmed receipt of ${countWords('piece', p.quantity, 'en')} on transfer.`],
  handoff_allocation: (actions, p) => [() => actions.handoffAllocation?.(p.allocation_id), 'تم تأكيد تسليم حصة الطلب للأونلاين.', 'Confirmed handoff of order share to Online Store.'],
  receive_allocation: (actions, p) => [() => actions.receiveAllocation?.(p.order_id, p.allocation_id), 'تم تأكيد استلام القطع الواردة للطلب.', 'Confirmed receipt of incoming order items.'],
  ship_order: (actions, p) => [() => actions.shipOrder?.(p.order_id, p.agreedShippingPrice), 'تم تأكيد شحن الطلب للعميل.', 'Customer order shipment confirmed.'],
  resolve_settlement_shortfall: (actions, p) => [() => actions.resolveSettlementShortfall?.(p.settlementId, p.outcome, p.amount, p.reason),
    ...(p.outcome === 'received_later'
      ? ['تم تأكيد استلام الفرق لاحقاً وإضافته لخزينة الفرع.', 'Confirmed late receipt of shortfall into branch treasury.']
      : ['تم تثبيت نتيجة التحقق وإعادة إتاحة المبلغ للتسديد.', 'Recorded shortfall verification and reopened amount for settlement.'])],
  handoff_warehouse_allocation: (actions, p) => [() => actions.handoffWarehouseAllocation?.(p.allocation_id), 'تم تأكيد تسليم قطع المستودع المركزي للأونلاين.', 'Confirmed warehouse share handoff to Online Store.'],
};

/**
 * The state of a home: the open row, what was typed in it, the row that is being sent, the rows that were just
 * finished, and the two popups (counting the till, paying a branch) with their error.
 */
export function useHomeWork({ role, english, workbench, actions, onRefresh, notify }) {
  const [openId, setOpenId] = useState(null);
  const [drafts, setDrafts] = useState({});
  const [pending, setPending] = useState(null);
  const [finished, setFinished] = useState([]);
  const [modal, setModal] = useState(null);
  const [modalError, setModalError] = useState(null);
  const say = (ar, en) => (english ? en : ar);

  function failed(error, name) {
    if (error?.status === 409) onRefresh?.();
    else console.error(`useHomeWork.${name}: action failed`, { role, status: error?.status, serverMessage: serverMessageOf(error) });
    return error?.status === 409 ? say(...CHANGED) : failureText(error, english);
  }

  async function act(task, payload) {
    if (pending !== null) return;
    const [send, ar, en] = TASK_ACTIONS[task.action_type](actions, payload);
    setPending(task.id);
    try {
      await send();
      const index = (workbench?.tasks ?? []).filter(({ key }) => key === task.key).findIndex(({ id }) => id === task.id);
      setFinished((list) => [...list.filter((item) => item.task.id !== task.id), { task, index, seen: workbench, released: false }]);
      setOpenId((current) => (current === task.id ? null : current));
      setDrafts((current) => forgetTask(current, task.id));
      notify({ type: 'success', message: say(ar, en) });
      onRefresh?.();
    } catch (error) {
      // An order that cannot be shipped says why in the server's own case, so its text stays the status text.
      notify({ type: 'error', message: failed(error, `act(${task.action_type})`), duration: 8000 });
    } finally {
      setPending(null);
    }
  }

  async function sendFromPopup(send, ar, en, name) {
    setPending('popup');
    setModalError(null);
    try {
      await send();
      setModal(null);
      notify({ type: 'success', message: say(ar, en) });
      onRefresh?.();
    } catch (error) {
      setModalError(failed(error, name));
    } finally {
      setPending(null);
    }
  }

  return {
    openId,
    drafts,
    pending,
    finished,
    act,
    type: (task, field, text) => setDrafts((current) => typeInTask(current, task, field, text)),
    toggle: (id) => setOpenId((current) => (current === id ? null : id)),
    release: useCallback(() => setFinished((list) => list.map((item) => ({ ...item, released: true }))), []),
    modal,
    modalError,
    openModal: (next) => { setModalError(null); setModal(next); },
    closeModal: useCallback(() => setModal(null), []),
    saveCount: (amount, expected) => sendFromPopup(() => actions.saveCashCount?.(amount, expected),
      `تم حفظ العدّ الفعلي (${formatMoney(amount)}) وتحديث حالة الخزينة.`, `Saved physical cash count (${formatMoney(amount)}) and updated treasury status.`, 'saveCount'),
    payBranch: (branchId, amount) => sendFromPopup(() => actions.sendSettlement?.(branchId, amount),
      `تم دفع وإرسال دفعة تسديد بقيمة ${formatMoney(amount)} وتحديث كشف الخزينة.`, `Dispatched settlement payment of ${formatMoney(amount)} and updated treasury ledger.`, 'payBranch'),
  };
}

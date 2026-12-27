import { useCallback, useEffect, useRef, useState } from 'react';
import { apiErrorMessage, serverMessageOf } from '../apiErrorMessages.mjs';
import { countWords } from '../countWords.mjs';
import { formatMoney } from '../dailyWorkbenchHelpers.mjs';
import { handoverErrors } from '../handoverErrors.mjs';
import { forgetTask, typeInTask } from '../taskDrafts.mjs';

/** What a failed action says: picked by the request's status, never the server's own text (#243). */
function failureText(error, english) {
  const fallback = english ? 'Unable to complete the action right now.' : 'تعذّر تنفيذ الإجراء حالياً، حاول مرة أخرى.';
  if (typeof error?.status !== 'number') return fallback;
  return apiErrorMessage({ status: error.status, body: error.body ?? error.payload }, { lang: english ? 'en' : 'ar', fallback, byCode: handoverErrors(english) });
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

/** What came of an order's pieces. The sender and the stores manager look for the rest (ADR 0064). */
function piecesWords({ quantity = 1, missing = 0 }) {
  if (!missing) return ['تم تأكيد استلام القطع الواردة للطلب.', 'Confirmed receipt of incoming order items.'];
  const [cameAr, cameEn] = [countWords('piece', quantity, 'ar', { afterPreposition: true }), countWords('piece', quantity, 'en')];
  return [`سُجّل استلام ${cameAr}، ولم تصل ${countWords('piece', missing, 'ar')}. أُبلغ المرسل ومدير المتاجر.`, `Recorded receipt of ${cameEn}; ${countWords('piece', missing, 'en')} did not arrive. The sender and the stores manager were told.`];
}

/** What each kind of work sends, and what the toast says when it is done. */
const TASK_ACTIONS = {
  confirm_settlement_receipt: (actions, p) => [() => actions.confirmSettlementReceipt?.(p.settlementId, p.amount),
    ...receiptWords(p)],
  ship_transfer: (actions, p) => [() => actions.shipTransfer?.(p.transfer_id), 'تم تأكيد إرسال التحويل بنجاح.', 'Transfer dispatch confirmed.'],
  receive_transfer: (actions, p) => [() => actions.receiveTransfer?.(p.transferId, p.quantity),
    `تم تأكيد استلام ${countWords('piece', p.quantity, 'ar', { afterPreposition: true })} على التحويل.`, `Confirmed receipt of ${countWords('piece', p.quantity, 'en')} on transfer.`],
  handoff_allocation: (actions, p) => [() => actions.handoffAllocation?.(p.allocation_id), 'تم تأكيد تسليم حصة الطلب للأونلاين.', 'Confirmed handoff of order share to Online Store.'],
  // The number goes along even when all of them came: a colleague may have counted fewer a moment ago.
  receive_allocation: (actions, p) => [() => actions.receiveAllocation?.(p.order_id, p.allocation_id, p.quantity), ...piecesWords(p)],
  ship_order: (actions, p) => [() => actions.shipOrder?.(p.order_id, p.agreedShippingPrice), 'تم تأكيد شحن الطلب للعميل.', 'Customer order shipment confirmed.'],
  resolve_settlement_shortfall: (actions, p) => [() => actions.resolveSettlementShortfall?.(p.settlementId, p.outcome, p.amount, p.reason),
    ...(p.outcome === 'received_later'
      ? ['تم تأكيد استلام الفرق لاحقاً وإضافته لخزينة الفرع.', 'Confirmed late receipt of shortfall into branch treasury.']
      : ['تم تثبيت نتيجة التحقق وإعادة إتاحة المبلغ للتسديد.', 'Recorded shortfall verification and reopened amount for settlement.'])],
  handoff_warehouse_allocation: (actions, p) => [() => actions.handoffWarehouseAllocation?.(p.allocation_id), 'تم تأكيد تسليم قطع المستودع المركزي للأونلاين.', 'Confirmed warehouse share handoff to Online Store.'],
};

/** What can be taken back in its row, until the other side has confirmed it. */
const CAN_UNDO = new Set(['handoff_allocation', 'handoff_warehouse_allocation']);
/** What moves the money of a till: there a conflict means that its balance changed. */
const MOVES_MONEY = new Set(['confirm_settlement_receipt', 'resolve_settlement_shortfall', 'popup']);

/**
 * The state of a home: the open row, what was typed in it, the row that is being sent, the rows that were just
 * finished (a hand-over stays as long as the page, so it can be taken back), and the two popups (counting the till, paying a branch) with their error.
 */
export function useHomeWork({ role, english, workbench, actions, onRefresh, notify }) {
  const [openId, setOpenId] = useState(null);
  const [drafts, setDrafts] = useState({});
  const [pending, setPending] = useState(null);
  const [finished, setFinished] = useState([]);
  const [modal, setModal] = useState(null);
  const [modalError, setModalError] = useState(null);
  const shownModal = useRef(null);
  const showModal = useCallback((next) => { shownModal.current = next; setModal(next); }, []);
  useEffect(() => () => { shownModal.current = null; }, []);
  const say = (ar, en) => (english ? en : ar);

  function failed(error, name, type = 'popup') {
    if (error?.status === 409) onRefresh?.();
    else console.error(`useHomeWork.${name}: action failed`, { role, status: error?.status, serverMessage: serverMessageOf(error) });
    return error?.status === 409 && MOVES_MONEY.has(type) ? say(...CHANGED) : failureText(error, english);
  }

  /** @param at — the place of the row in its group, which it keeps once it is done */
  async function act(task, payload, at) {
    if (pending !== null) return;
    const [send, ar, en] = TASK_ACTIONS[task.action_type](actions, payload);
    setPending(task.id);
    try {
      await send();
      setFinished((list) => [...list.filter((item) => item.task.id !== task.id), { task, at, seen: workbench, released: false, kept: CAN_UNDO.has(task.action_type) }]);
      setOpenId((current) => (current === task.id ? null : current));
      setDrafts((current) => forgetTask(current, task.id));
      notify({ type: 'success', message: say(ar, en) });
      onRefresh?.();
    } catch (error) {
      // An order that cannot be shipped says why in the server's own case, so its text stays the status text.
      notify({ type: 'error', message: failed(error, `act(${task.action_type})`, task.action_type), duration: 8000 });
    } finally {
      setPending(null);
    }
  }

  async function undo(task) {
    if (pending !== null) return;
    setPending(task.id);
    try {
      await actions.undoHandoff(task.item_id);
      setFinished((list) => list.map((item) => (item.task.id === task.id ? { ...item, undoneIn: workbench } : item)));
      notify({ type: 'success', message: say('تم التراجع، والقطع بانتظار التجهيز من جديد.', 'Undone. The pieces are waiting to be prepared again.') });
      onRefresh?.();
    } catch (error) {
      notify({ type: 'error', message: failed(error, 'undo', task.action_type), duration: 8000 });
    } finally {
      setPending(null);
    }
  }

  // An answer belongs to the popup that asked. When that one is closed meanwhile, the page says what went wrong.
  async function sendFromPopup(send, ar, en, name) {
    const asked = shownModal.current;
    setPending('popup');
    setModalError(null);
    try {
      await send();
      if (shownModal.current === asked) showModal(null);
      notify({ type: 'success', message: say(ar, en) });
      onRefresh?.();
    } catch (error) {
      const message = failed(error, name);
      if (shownModal.current === asked) setModalError(message);
      else notify({ type: 'error', message, duration: 8000 });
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
    undo,
    type: (task, field, text) => setDrafts((current) => typeInTask(current, task, field, text)),
    toggle: (id) => setOpenId((current) => (current === id ? null : id)),
    release: useCallback(() => setFinished((list) => list.map((item) => ({ ...item, released: true }))), []),
    modal,
    modalError,
    openModal: (next) => { setModalError(null); showModal(next); },
    closeModal: useCallback(() => showModal(null), [showModal]),
    saveCount: (amount, expected) => sendFromPopup(() => actions.saveCashCount?.(amount, expected),
      `تم حفظ العدّ الفعلي (${formatMoney(amount)}) وتحديث حالة الخزينة.`, `Saved physical cash count (${formatMoney(amount)}) and updated treasury status.`, 'saveCount'),
    payBranch: (branchId, amount) => sendFromPopup(() => actions.sendSettlement?.(branchId, amount),
      `تم دفع وإرسال دفعة تسديد بقيمة ${formatMoney(amount)} وتحديث كشف الخزينة.`, `Dispatched settlement payment of ${formatMoney(amount)} and updated treasury ledger.`, 'payBranch'),
  };
}

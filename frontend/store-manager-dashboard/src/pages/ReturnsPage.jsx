import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import { Check, LayoutGrid, Package, PackageCheck, ShieldAlert, Trash2 } from 'lucide-react';
import { apiErrorMessage } from '../../../shared/apiErrorMessages.mjs';
import { countWords } from '../../../shared/countWords.mjs';
import { focusFirstInvalid } from '../../../shared/focusFirstInvalid.mjs';
import { isolateMoney } from '../../../shared/inlineValue.jsx';
import { productCode } from '../../../shared/productCode.mjs';
import StaffCatalogPicker, { PickerFooter } from '../../../shared/StaffCatalogPicker.jsx';
import { useUnsavedChanges } from '../../../shared/unsavedChanges.js';
import useProductPicker from '../../../shared/useProductPicker.js';
import transferStyles from '../../../shared/stockTransfers.module.css';
import ProductsFailure from '../components/ProductsFailure.jsx';
import Button from '../components/ui/Button.jsx';
import ConfirmModal from '../components/ui/ConfirmModal.jsx';
import EmptyState from '../components/ui/EmptyState.jsx';
import Modal from '../components/ui/Modal.jsx';
import { useToast } from '../components/ui/toastContext.js';
import { useStoreManager, useStoreResource } from '../context/StoreManagerContext.jsx';
import { formatCurrency, formatDate, toLatinNum } from '../utils/formatters.js';
import { resolveImageUrl } from '../utils/imageUrl.js';
import styles from './ReturnsPage.module.css';

import { useAuth } from '../context/AuthContext.jsx';
import { useDesk } from '../../../shared/staff-orders/deskContext.js';
import Desk, { Resource } from '../../../shared/staff-orders/Desk.jsx';
import { Parcels } from '../../../shared/staff-orders/Refusals.jsx';
import useRefusedParcels from './useRefusedParcels.js';
import '../../../shared/staff-orders/orders.css';
import '../../../shared/staff-orders/refusals.css';
import ReturnReceipt, { Refund } from './ReturnReceipt.jsx';
import { expiredOrderMessage, expiredSaleMessage, visitItem } from './returnVisit.js';
import PosReturnReceipt, { InvoiceSearch } from './PosReturnReceipt.jsx';
import ProductLine from '../../../shared/staff-orders/ProductLine.jsx';
import { storeDisplayName } from '../../../shared/storeDisplayName.mjs';

function returnLabels(t) {
  const DECISIONS = [
    ['accepted_sellable', t('قبول وإعادة للسليم', 'Accept and restock')],
    ['accepted_damaged', t('قبول وتسجيل كتالف', 'Accept as damaged')],
    ['rejected', t('رفض الإرجاع', 'Reject return')],
    ['promised', t('وعد بإحضارها لاحقاً', 'Promised for later')],
  ];

  const REASONS = [
    ['customer_preference', t('رغبة العميل', 'Customer preference')],
    ['store_error', t('خطأ من المتجر', 'Store error')],
    ['arrival_damage', t('تلف عند الوصول', 'Damaged on arrival')],
    ['customer_damage', t('تلف من العميل', 'Customer damage')],
    ['other', t('سبب آخر', 'Other')],
  ];

  const REQUEST_REASONS = {
    customer_preference: t('رغبة العميل', 'Customer preference'),
    store_error: t('خطأ من المتجر', 'Store error'),
    arrival_damage: t('تلف عند الوصول', 'Damaged on arrival'),
  };

  // A damaged unit keeps the reason it was classified with: an in-store damage reason, or the
  // return reason of the visit that received it.
  const DAMAGE_REASONS = {
    in_store_sale_return: t('إرجاع بيع الفرع', 'In-store sale return'),
    in_store_damage: t('تلف داخل الفرع', 'In-store damage'),
    handling_damage: t('تلف أثناء المناولة', 'Handling damage'),
    ...Object.fromEntries(REASONS),
    refused_delivery: t('رفض عند الاستلام', 'Refused at delivery'),
  };

  // The server refuses a return of an order that was not delivered with a 422 on `order_status`
  // (CustomerReturnService); a 422 on `order_number` means its saved amounts need review.
  const NOT_DELIVERED = t('يمكن إرجاع الطلبات المسلّمة فقط', 'Only delivered orders can be returned');

  // #297: a 422 on `return_window` carries the last day of the order's 3-day window on the
  // site calendar (YYYY-MM-DD); only units promised inside the window can still be received.
  const windowEnded = (error) => {
    const endsOn = error?.status === 422 && error.body?.errors?.return_window ? error.body.return_window?.ends_on : null;
    return endsOn ? expiredOrderMessage(t, endsOn) : null;
  };

  // Why the entered order number does not open. The page keeps the failure, so the text follows a language change.
  const lookupFailure = ({ error, expiredOn }) =>
    (expiredOn ? expiredOrderMessage(t, expiredOn) : windowEnded(error)) ??
    apiErrorMessage(error, {
      lang: t('ar', 'en'),
      byField: {
        order_status: NOT_DELIVERED,
        order_number: t(
          'لا يمكن إرجاع هذا الطلب من هنا لأن مبالغ الشراء المحفوظة تحتاج مراجعة.',
          'The saved purchase amounts need review before a return.',
        ),
      },
      byStatus: {
        404: t(
          'لم نعثر على طلب بهذا الرقم. راجع الرقم وحاول مرة أخرى.',
          'Order not found. Check the number and try again.',
        ),
      },
      fallback: t(
        'تعذّر فتح الطلب. راجع الرقم وحاول مرة أخرى.',
        'Could not open this order. Check the number and try again.',
      ),
    });

  // What the last action did, by the key the page keeps.
  const NOTICES = {
    draftSaved: () => t('حُفظت مسودة الفحص. لم يتغير المخزون أو رصيد الخزينة.', 'Inspection draft saved. Stock and cash are unchanged.'),
    draftDeleted: () => t('حُذفت مسودة الإرجاع. لم يتغير المخزون أو رصيد الخزينة.', 'Draft deleted. Stock and cash are unchanged.'),
    confirmed: ({ paid }) => isolateMoney(`${t('تم تأكيد الإرجاع. المبلغ المدفوع فعلياً:', 'Return confirmed. Actual payout')} ${formatCurrency(paid)}.`),
    damageRecorded: () => t('نُقلت القطع المتاحة إلى سجل التالف.', 'Pieces moved to damaged inventory.'),
    repairReceived: () => t('سُجل الاستلام بعد الفحص وأضيفت قطعة واحدة إلى رصيد هذا الفرع.', 'Inspected and received. One piece added to branch stock.'),
  };

  const QUANTITY_ERRORS = {
    invalid: t('أدخل كمية صحيحة من 1 إلى 100.', 'Enter a whole number from 1 to 100.'),
    unavailable: t('الكمية المتاحة بعد الحجوزات لا تكفي لهذا التالف.', 'Insufficient available stock after reservations.'),
  };

  return {
    DECISIONS,
    REASONS,
    REQUEST_REASONS,
    DAMAGE_REASONS,
    NOT_DELIVERED,
    NOTICES,
    QUANTITY_ERRORS,
    windowEnded,
    lookupFailure,
  };
}

function unitKey(productCartId, ordinal) {
  return `${productCartId}:${ordinal}`;
}

function restoreSelection(visit, previous = {}) {
  return Object.fromEntries(
    visit.items.map((item) => {
      const key = unitKey(item.product_cart_id, item.unit_ordinal);
      const condition = {
        accepted_sellable: 'good',
        accepted_damaged: 'damaged',
        promised: 'promise',
        rejected: previous[key]?.condition ?? '',
      }[item.decision];
      return [key, {
        ...item,
        amount: (item.refund_amount ?? item.refundable_amount).toFixed(2),
        selected: true,
        condition,
        choice: item.decision === 'promised' ? '' : item.decision === 'rejected' ? 'reject' : 'accept',
      }];
    }),
  );
}

export default function ReturnsPage({ navigationOptions: query, onFilterChange, draftGuard }) {
  const { showToast } = useToast();
  const catalog = useStoreResource('products');
  return (
    <Desk
      draftGuard={draftGuard}
      query={query}
      variant="D"
      change={onFilterChange}
      kit={{ products: catalog.data?.products, showToast, Button, money: formatCurrency, date: formatDate }}
    >
      <ProductsFailure catalog={catalog} />
      <BranchReturns key={JSON.stringify([query.receipt, query.invoice, query.posDraft])} catalog={catalog} />
    </Desk>
  );
}

function BranchReturns({ catalog }) {
  const { t, english, theme, query, change, showToast, products = [] } = useDesk();
  const { user } = useAuth();
  const { DECISIONS, REASONS, REQUEST_REASONS, DAMAGE_REASONS, NOT_DELIVERED, NOTICES, QUANTITY_ERRORS, windowEnded, lookupFailure } = returnLabels(t);
  const [invoice, setInvoice] = useState(query.posDraft ? { draftId: query.posDraft } : null);
  const sections = [
    ['receipt', t('استلام الإرجاع', 'Receive return')],
    ['parcels', t('طرود المندوب', 'Courier parcels')],
    ['drafts', t('المسودات', 'Drafts')],
    ['damage', t('التالف', 'Damage')],
  ];
  const section = sections.some(([key]) => key === query.section) ? query.section : query.open ? 'parcels' : 'receipt';
  const refused = useRefusedParcels();
  const incoming = refused.parcels.filter((parcel) => !parcel.received_at).length;
  const [loadError, setLoadError] = useState(false);
  const [reload, setReload] = useState(0);
  const { request } = useStoreManager();
  const [orderNumber, setOrderNumber] = useState(query.receipt || '');
  const [order, setOrder] = useState(null);
  const [selectedUnits, setSelectedUnits] = useState({});
  const [drafts, setDrafts] = useState([]);
  const [damagedItems, setDamagedItems] = useState([]);

  const [isLoading, setIsLoading] = useState(true);
  const [isSearching, setIsSearching] = useState(false);
  const [savingKey, setSavingKey] = useState('');
  const setError = (message) => showToast({ type: 'error', message });
  // Why the entered order number cannot be opened: a field error, under «رقم الطلب» (#243, 17.3 and Q52).
  const [orderNumberError, setOrderNumberError] = useState(null);
  const [notice, setNotice] = useState(null);
  const noticeText = notice && NOTICES[notice.key](notice);
  const [currentVisit, setCurrentVisit] = useState(null);
  // The order could not reopen after a confirmed visit (#297: it became «مرتجع»); the payout window
  // stays open on the confirmed visit, and the order closes when the manager closes it.
  const reopenFailure = useRef(null);
  const [draftDirty, setDraftDirty] = useState(false);
  const [quantityError, setQuantityError] = useState(null);
  const [productId, setProductId] = useState('');
  const [damageQuantity, setDamageQuantity] = useState('1');
  const [damageReason, setDamageReason] = useState('in_store_damage');
  const [damageNote, setDamageNote] = useState('');
  const [damageModalOpen, setDamageModalOpen] = useState(false);
  const damageForm = useRef(null);
  const { picking, trigger: pickerTrigger, openPicker, closePicker } = useProductPicker();
  const [repairNotes, setRepairNotes] = useState({});
  const [draftToDelete, setDraftToDelete] = useState(null);
  const [refundChanges, setRefundChanges] = useState({});

  // Going back from the invoice unlocks the pieces even if the saved draft is unchanged.
  const savedItems = currentVisit?.items ?? [];
  const inspectionEdited = draftDirty && (
    Object.values(selectedUnits).filter((item) => item.selected).length !== savedItems.length ||
    savedItems.some((item) => {
      const value = selectedUnits[unitKey(item.product_cart_id, item.unit_ordinal)];
      return !value?.selected || value.decision !== item.decision || value.reason !== item.reason || value.note !== item.note ||
        (value.choice === 'accept' && value.amount !== (item.refund_amount ?? item.refundable_amount).toFixed(2));
    })
  );
  const damageEdited = Boolean(productId || damageNote || damageQuantity !== '1' || damageReason !== 'in_store_damage');
  const edited = inspectionEdited || damageEdited || Object.values(repairNotes).some(Boolean)
    || Object.keys(refundChanges).length > 0;

  const refreshOperations = useCallback(async () => {
    const [draftData, damageData, sales] = await Promise.all([request('returnVisits'), request('damagedInventory'), request('posReturns')]);
    setDrafts([...(draftData?.drafts ?? []), ...sales]);
    setDamagedItems(damageData?.items ?? []);
  }, [request]);
  // A save that succeeded must never read as failed because the follow-up list refresh failed:
  // the manager would repeat it (double damage deduction, second draft).
  const refreshAfterSave = useCallback(
    async (where) => {
      try {
        await refreshOperations();
      } catch (refreshError) {
        console.error(`ReturnsPage.${where}: saved, but the list refresh failed`, {
          status: refreshError?.status,
        });
        showToast({
          type: 'error',
          message: t(
            'حُفظ التغيير، لكن تعذّر تحديث القائمة. أعد تحميل الصفحة قبل أي إجراء جديد.',
            'Saved, but the list did not refresh. Reload the page before the next action.',
          ),
        });
      }
    },
    [refreshOperations, showToast, t],
  );

  const rejectLookup = useEffectEvent((number, error, expiredOn) => {
    setOrderNumber(number);
    closeOrder(error, expiredOn);
  });

  useEffect(() => {
    let active = true;
    const visits = request('returnVisits');
    async function openOrder() {
      // The draft identifies the order. A direct receipt link can load alongside both lists.
      const visit = query.invoice
        ? (await visits).drafts?.find((draft) => String(draft.id) === query.invoice)
        : null;
      const number = visit?.order_number ?? query.receipt;
      if (!number || !active) return null;
      try {
        const { order } = await request('lookupReturnOrder', number);
        // A different piece on this order may have a promise that still permits lookup.
        if (visit?.return_expired_on && order.return_window?.open === false) {
          if (active) rejectLookup(number, null, visit.return_expired_on);
          return null;
        }
        return { order, visit };
      } catch (error) {
        if (error.status !== 422) throw error;
        if (active) rejectLookup(number, error);
        return null;
      }
    }
    Promise.all([visits, request('damagedInventory'), request('posReturns'), openOrder()])
      .then(([draftData, damageData, sales, initial]) => {
        if (!active) return;
        setDrafts([...(draftData?.drafts ?? []), ...sales]);
        setDamagedItems(damageData?.items ?? []);
        if (!initial) return;
        setOrder(initial.order);
        setOrderNumber(initial.order.order_number);
        if (initial.visit) {
          setCurrentVisit(initial.visit);
          const restored = restoreSelection(initial.visit);
          setSelectedUnits(restored);
          // Keep the saved review for stale drafts and rejections whose inspected condition wasn't stored.
          setDraftDirty(initial.visit.preview_valid && Object.values(restored).every(item => item.condition));
        }
      })
      .catch((loadError) => {
        if (!active) return;
        console.error('ReturnsPage.load: failed to retrieve branch returns and damaged stock', {
          status: loadError?.status,
        });
        setLoadError(loadError);
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [request, query.receipt, query.invoice, reload]);

  const requestItemsByUnit = useMemo(
    () =>
      new Map(
        (order?.return_request?.items ?? []).map((item) => [
          unitKey(item.product_cart_id, item.unit_ordinal),
          item,
        ]),
      ),
    [order?.return_request?.items],
  );
  // #297: after the 3-day window only units promised inside it stay redeemable.
  const windowClosed = order?.return_window?.open === false;
  const redeemable = (unit) => Boolean(unit.open_promise_item_id) || (unit.available_for_return && !windowClosed);
  const units = (order?.items ?? []).flatMap((line) =>
    line.units.map((unit) => {
      const key = unitKey(line.product_cart_id, unit.unit_ordinal);
      return {
        key,
        line,
        unit,
        request: requestItemsByUnit.get(key),
        value: selectedUnits[key] ?? {},
        amount: selectedUnits[key]?.amount,
        complete: !unit.available_for_return && !unit.open_promise_item_id,
        closed: unit.available_for_return && !redeemable(unit),
      };
    }),
  );

  // A rejected lookup closes the order it replaces, so no stale units stay selectable, and says why.
  function closeOrder(lookupError, expiredOn) {
    setOrder(null);
    setInvoice(null);
    setDraftDirty(false);
    setCurrentVisit(null);
    setSelectedUnits({});
    setOrderNumberError({ error: lookupError, expiredOn });
  }

  async function lookup(number) {
    setOrderNumber(number);
    setIsSearching(true);

    setOrderNumberError(null);
    setNotice(null);
    try {
      const result = await request('lookupReturnOrder', number);
      const loadedOrder = result?.order;
      if (!loadedOrder)
        throw new Error(
          t(
            'لم نعثر على طلب بهذا الرقم. راجع الرقم وحاول مرة أخرى.',
            'Order not found. Check the number and try again.',
          ),
        );
      reopenFailure.current = null;
      setOrder(loadedOrder);
      setInvoice(null);
      setOrderNumber(loadedOrder.order_number);
      setCurrentVisit(null);
      setDraftDirty(false);
      setSelectedUnits({});
    } catch (lookupError) {
      console.error('ReturnsPage.lookup: failed to open the order', { status: lookupError?.status });
      closeOrder(lookupError);
    } finally {
      setIsSearching(false);
    }
  }

  function toggleUnit(line, unit, checked) {
    if (currentVisit?.status === 'confirmed') setCurrentVisit(null);
    setDraftDirty(true);
    const key = unitKey(line.product_cart_id, unit.unit_ordinal);
    const requestItem = requestItemsByUnit.get(key);
    setSelectedUnits((current) => ({
      ...current,
      [key]: {
        ...current[key],
        selected: checked,
        amount: current[key]?.amount ?? unit.refundable_amount.toFixed(2),
        decision: current[key]?.decision ?? '',
        reason: current[key]?.reason ?? requestItem?.reason ?? 'customer_preference',
        note: current[key]?.note ?? requestItem?.note ?? '',
        fulfills_visit_item_id: unit.open_promise_item_id ?? null,
        return_request_item_id:
          requestItem && ['requested', 'promised'].includes(requestItem.status) ? requestItem.id : null,
      },
    }));
  }

  function updateUnit(key, change) {
    setDraftDirty(true);
    setSelectedUnits((current) => ({ ...current, [key]: { ...current[key], ...change } }));
  }

  function toggleAllUnits() {
    const available = order.items.flatMap((line) =>
      line.units
        .filter(redeemable)
        .map((unit) => ({ line, unit })),
    );
    const select = available.some(
      ({ line, unit }) => !selectedUnits[unitKey(line.product_cart_id, unit.unit_ordinal)]?.selected,
    );
    available.forEach(({ line, unit }) => toggleUnit(line, unit, select));
  }

  async function saveDraft() {
    if (!order) return;
    const items = units.filter(({ value }) => value.selected).map(({ line, unit, value }) =>
      visitItem({ ...value, product_cart_id: line.product_cart_id, unit_ordinal: unit.unit_ordinal }),
    );
    if (!items.length) {
      setError(t('اختر القطع التي أحضرها العميل للفحص.', 'Select the pieces the customer brought.'));
      return;
    }
    if (items.some((item) => !DECISIONS.some(([decision]) => decision === item.decision))) {
      setError(
        t(
          'أكمل قرار الفحص وحالة القطعة المقبولة قبل حفظ المسودة.',
          'Complete each decision and condition before saving.',
        ),
      );
      return;
    }

    if (currentVisit?.status === 'draft' && !inspectionEdited) {
      setDraftDirty(false);
      return;
    }
    setSavingKey('draft');

    setNotice(null);
    try {
      const result =
        currentVisit?.status === 'draft'
          ? await request('updateReturnVisit', currentVisit.id, {
              items,
              preview_fingerprint: currentVisit.preview_fingerprint,
            })
          : await request('createReturnVisit', {
              order_number: order.order_number,
              ...(order.return_request?.status === 'open' ? { return_request_id: order.return_request.id } : {}),
              items,
            });
      setCurrentVisit(result?.visit ?? null);
      setDraftDirty(false);
      setRefundChanges({});
      setNotice({ key: 'draftSaved' });
      await refreshAfterSave('saveDraft');
    } catch (saveError) {
      console.error('ReturnsPage.saveDraft: failed to save the draft', {
        visitId: currentVisit?.id,
        status: saveError?.status,
      });
      if (saveError?.status === 409) await refreshOperations().catch(() => {});
      // A refused save is an operation error: the app's toast (#243, owner decisions 17.3 and Q52).
      showToast({
        type: 'error',
        message:
          saveError?.status === 409
            ? t(
                'تغيّرت الفاتورة. افتح المسودة المحدثة وراجع القطع مجدداً.',
                'The invoice changed. Open the updated draft and review the pieces.',
              )
            : windowEnded(saveError) ?? apiErrorMessage(saveError, {
                lang: english ? 'en' : 'ar',
                byCode: { pos_share: t('يجب أن يكون مبلغ الردّ ضمن نصيب القطعة.', 'The refund must be within the piece’s share.') },
                byField: { order_status: NOT_DELIVERED },
                fallback: t(
                  'تعذّر حفظ المسودة. راجع القطع المحددة وحاول مرة أخرى.',
                  'Could not save the draft. Check the selected pieces and try again.',
                ),
              }),
      });
    } finally {
      setSavingKey('');
    }
  }

  async function reviseVisit(visit, changes) {
    const items = visit.items.map(item => visitItem({ ...item, ...changes }));
    const { visit: revised } = await request('updateReturnVisit', visit.id, {
      items,
      preview_fingerprint: visit.preview_fingerprint,
    });
    setCurrentVisit(revised);
    setSelectedUnits(restoreSelection(revised, selectedUnits));
    return revised;
  }

  async function confirmVisit(visit, amount, changes) {
    if (!visit) return;
    setSavingKey(`confirm-${visit.id}`);

    setNotice(null);
    try {
      let invoice = visit;
      if (Object.keys(changes).length) {
        invoice = await reviseVisit(visit, changes);
        setRefundChanges({});
      }
      const result = await request('confirmReturnVisit', invoice.id, {
        actual_paid: amount.toFixed(2),
        preview_fingerprint: invoice.preview_fingerprint,
      });
      const confirmed = result?.visit;
      if (order) {
        // The order may now be «مرتجع» (#297): every unit accepted, so the desk can no longer open it.
        try {
          const refreshed = await request('lookupReturnOrder', order.order_number);
          if (refreshed?.order) setOrder(current => current ? refreshed.order : null);
        } catch (lookupError) {
          console.error('ReturnsPage.confirmVisit: confirmed, but the order did not reopen', {
            visitId: invoice.id,
            status: lookupError?.status,
          });
          reopenFailure.current = lookupError;
        }
      }
      // A confirmed receipt can close even while busy. Resolve the lookup before enabling dismissal.
      setCurrentVisit(confirmed ?? visit);
      setSelectedUnits({});
      setNotice({ key: 'confirmed', paid: confirmed?.actual_paid ?? 0 });
      await refreshAfterSave('confirmVisit');
    } catch (confirmError) {
      if (confirmError?.status === 409) await refreshOperations().catch(() => {});
      setError(
        windowEnded(confirmError) ?? (confirmError?.status === 409
          ? t(
              'تغيّرت الفاتورة أو لا يكفي رصيد الخزينة. افتح المسودة المحدثة وراجع المبلغ.',
              'The invoice changed or cash is insufficient. Review the latest draft and payout.',
            )
          : t(
              'تعذّر تأكيد الإرجاع. راجع المبلغ والقطع وحاول مرة أخرى.',
              'Could not confirm the return. Review the payout and pieces.',
            )),
      );
    } finally {
      setSavingKey('');
    }
  }

  async function deleteDraft() {
    const visit = draftToDelete;
    if (!visit) return;
    setSavingKey(`delete-${visit.id}`);

    setNotice(null);
    try {
      if (visit.sale_number) await request('deletePosReturn', visit.id, visit.revision);
      else await request('deleteReturnVisit', visit.id);
      if (!visit.sale_number && currentVisit?.id === visit.id) {
        setCurrentVisit(null);
        setSelectedUnits({});
        setDraftDirty(false);
      }
      setDraftToDelete(null);
      setNotice({ key: 'draftDeleted' });
      await refreshAfterSave('deleteDraft');
    } catch (deleteError) {
      console.error('ReturnsPage.deleteDraft: failed to delete the draft', {
        visitId: visit.id,
        status: deleteError?.status,
      });
      setDraftToDelete(null);
      if (deleteError?.status === 404 || deleteError?.status === 409) await refreshOperations().catch(() => {});
      // A failed delete is an operation error: the app's toast (#243, owner decisions 17.3 and Q52).
      showToast({
        type: 'error',
        message:
          deleteError?.status === 409
            ? visit.sale_number ? t('تغيّرت المسودة، راجع القائمة.', 'The draft changed. Review the list.') : t(
                'تأكدت هذه الزيارة ولم تعد مسودة، فلا يمكن حذفها.',
                'This receipt was confirmed and cannot be deleted.',
              )
            : deleteError?.status === 404
              ? t(
                  'لم تعد هذه المسودة موجودة. حُدّثت القائمة.',
                  'This draft no longer exists. The list has been updated.',
                )
              : t('تعذّر حذف المسودة. حاول مرة أخرى.', 'Could not delete the draft. Try again.'),
      });
    } finally {
      setSavingKey('');
    }
  }

  async function classifyDamage(event) {
    event.preventDefault();
    const quantity = Number(damageQuantity);
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 100) {
      setQuantityError('invalid');
      focusFirstInvalid(damageForm);
      return;
    }
    setQuantityError(null);
    setSavingKey('damage');

    setNotice(null);
    try {
      await request('classifyDamagedInventory', {
        product_id: Number(productId),
        quantity,
        reason: damageReason,
        note: damageNote.trim() || null,
      });
      resetDamageForm();
      setNotice({ key: 'damageRecorded' });
      await refreshAfterSave('classifyDamage');
    } catch (damageError) {
      if (damageError?.status === 409) {
        setQuantityError('unavailable');
        focusFirstInvalid(damageForm);
      } else
        setError(
          t(
            'تعذّر تسجيل التالف. راجع المنتج والكمية وحاول مرة أخرى.',
            'Could not record damage. Check the product and quantity.',
          ),
        );
    } finally {
      setSavingKey('');
    }
  }

  async function receiveRepair(item) {
    setSavingKey(`repair-${item.id}`);

    setNotice(null);
    try {
      await request('receiveDamagedRepair', item.id, { note: repairNotes[item.id]?.trim() || null });
      setRepairNotes((current) => ({ ...current, [item.id]: '' }));
      setNotice({ key: 'repairReceived' });
      await refreshAfterSave('receiveRepair');
    } catch (repairError) {
      setError(
        repairError?.status === 409
          ? t('تغيّرت حالة القطعة. حدّث القائمة قبل إعادة المحاولة.', 'The piece changed. Review the latest status.')
          : t('تعذّر تسجيل الاستلام بعد الإصلاح. حاول مرة أخرى.', 'Could not receive the repair. Try again.'),
      );
    } finally {
      setSavingKey('');
    }
  }

  const locked = Boolean((currentVisit && !draftDirty && currentVisit.status === 'draft') || savingKey || isSearching);
  const selectedDamageProduct = products.find((p) => String(p.id) === String(productId)) ?? null;
  const openDamageModal = () => {
    setQuantityError(null);
    closePicker();
    setDamageModalOpen(true);
  };
  const resetDamageForm = () => {
    setDamageNote('');
    setDamageReason('in_store_damage');
    setDamageQuantity('1');
    setProductId('');
    closePicker();
    setDamageModalOpen(false);
  };
  // A closed form keeps nothing, or the page would go on asking about text no one can see.
  const damageChanges = useUnsavedChanges(damageEdited, resetDamageForm);
  const openSale = useCallback(sale => {
    setOrder(null);
    setNotice(null);
    setCurrentVisit(null);
    setSelectedUnits({});
    setOrderNumber('');
    setDraftDirty(false);
    setInvoice({ sale });
  }, []);
  const combined = {
    sale: invoice?.sale, openSale, order, orderNumber, busy: isSearching, lookup,
    close: () => setInvoice(null),
    error: orderNumberError && lookupFailure(orderNumberError), clearError: () => setOrderNumberError(null),
  };
  const pos = section === 'receipt' && Boolean(invoice);
  const busy = Boolean(savingKey) || isSearching;
  const sectionMeta = {
    receipt: t('فحص إيصال العميل', 'Inspect customer receipt'),
    parcels:
      incoming > 0
        ? t(`${toLatinNum(incoming)} بانتظار الاستلام`, `${toLatinNum(incoming)} awaiting`)
        : t('طرود مرفوضة', 'Refused parcels'),
    drafts: countWords('draft', drafts.length, english ? 'en' : 'ar'),
    damage: countWords('piece', damagedItems.length, english ? 'en' : 'ar'),
  };
  return (
    <Resource
      loading={isLoading}
      error={loadError}
      retry={() => {
        setLoadError(false);
        setIsLoading(true);
        setReload(reload + 1);
      }}
    >
      <div className="od-stack od-branch-returns" data-edited={edited}>
        {/* The page's title shows in the shell's header only. */}
        <h1 className="visually-hidden">{t('المرتجعات', 'Returns')}</h1>
        <div className="parcel-sections parcel-sections-D od-receipt">
          <nav className="od-return-nav" aria-label={t('أقسام الإرجاع', 'Return sections')}>
            {sections.map(([key, title]) => (
              <button
                key={key}
                type="button"
                aria-pressed={section === key}
                disabled={Boolean(savingKey) || isSearching}
                onClick={() => change({ section: key, open: null, posDraft: null, invoice: key === 'receipt' ? query.invoice : null })}
              >
                <span className="return-nav-top">
                  <strong>{title}</strong>
                </span>
                <small className="return-nav-meta">{sectionMeta[key]}</small>
              </button>
            ))}
          </nav>
          <div className="od-branch-returns-panel">
            {section === 'parcels' && (
              <Resource loading={refused.loading} error={refused.error} retry={refused.reload}>
                <Parcels
                  location={user.storeName}
                  parcels={refused.parcels}
                  receive={async (id, receipt) => {
                    const done = await refused.receive(id, receipt);
                    // A damaged piece joins the damage register below.
                    if (done) await refreshAfterSave('receiveRefusedParcel');
                    return done;
                  }}
                  pending={refused.pending}
                />
              </Resource>
            )}
            {section !== 'receipt' && notice && (
              <p className={styles.notice} role="status">
                <Check size={18} />
                {noticeText}
              </p>
            )}
            {pos && (
              <PosReturnReceipt store={user.storeName} refresh={refreshAfterSave} setSavingKey={setSavingKey}
                combined={combined}
                initialDraft={drafts.find(draft => draft.sale_number && String(draft.id) === invoice?.draftId)} />
            )}
            {section === 'receipt' && !pos && (
              <ReturnReceipt
                title={order && t('إرجاع طلب أونلاين', 'Online order return')}
                search={<InvoiceSearch key={order?.order_number} combined={combined} dirty={inspectionEdited} busy={busy}
                  setBusy={setIsSearching} onSale={openSale} />}
                store={user.storeName}
                order={order}
                units={units}
                busy={Boolean(savingKey)}
                toggleAll={toggleAllUnits}
                toggle={toggleUnit}
                update={updateUnit}
                commit={saveDraft}
                notice={noticeText}
                requestReasons={REQUEST_REASONS}
                locked={locked}
              >
                {order && currentVisit && !draftDirty && (
                  <Refund
                    key={currentVisit.id}
                    order={order}
                    visit={currentVisit}
                    reasons={REASONS}
                    changed={refundChanges}
                    setChanged={setRefundChanges}
                    busy={Boolean(savingKey)}
                    onClose={(changes) => {
                      // Closing after the payout ends this receipt; closing before it reopens the pieces.
                      if (currentVisit.status === 'confirmed') {
                        setCurrentVisit(null);
                        if (reopenFailure.current) {
                          closeOrder(reopenFailure.current);
                          reopenFailure.current = null;
                        } else {
                          setOrder(null);
                          setOrderNumber('');
                          setNotice(null);
                        }
                        return;
                      }
                      setSelectedUnits(
                        restoreSelection({
                          ...currentVisit,
                          items: currentVisit.items.map((item) => ({ ...item, ...changes })),
                        }, selectedUnits),
                      );
                      setDraftDirty(true);
                      setRefundChanges({});
                      setNotice(null);
                      requestAnimationFrame(() =>
                        document.querySelector('.piece[data-selected="true"] input')?.focus(),
                      );
                    }}
                    onPay={confirmVisit}
                  />
                )}
              </ReturnReceipt>
            )}
        {section === 'drafts' &&
          (drafts.length ? (
            <section className={styles.drafts} aria-labelledby="drafts-heading">
              <div className={styles.sectionTitle}>
                <div>
                  <h2 id="drafts-heading">{t('مسودات بانتظار التأكيد', 'Drafts awaiting confirmation')}</h2>
                  <p>
                    {t('يمكن استكمال الفاتورة هنا بعد حفظ المسودة.', 'Open a saved draft to complete the refund.')}
                  </p>
                </div>
                <span>{toLatinNum(drafts.length)}</span>
              </div>
              {drafts.map((draft) => (
                <article className={styles.draftRow} key={(draft.sale_number ? 'pos-' : 'online-') + draft.id}>
                  <div>
                    <strong>
                      <bdi dir="ltr">{draft.sale_number ?? draft.order_number}</bdi>
                    </strong>
                    <span>
                      {countWords('piece', draft.items.length, english ? 'en' : 'ar')} · {formatDate(draft.created_at)}
                    </span>
                    {draft.return_expired_on && (
                      <p className="return-lookup-error">
                        {draft.sale_number ? expiredSaleMessage(t) : expiredOrderMessage(t, draft.return_expired_on)}
                      </p>
                    )}
                  </div>
                  <div className={styles.draftActions}>
                    {/* Owner review 2026-12-20: delete first, icon only, then «فتح الفاتورة». */}
                    <button
                      type="button"
                      className={styles.draftDelete}
                      aria-label={t('حذف المسودة', 'Delete draft')}
                      title={t('حذف المسودة', 'Delete draft')}
                      disabled={savingKey !== ''}
                      onClick={() => setDraftToDelete(draft)}
                    >
                      <Trash2 size={16} aria-hidden="true" />
                    </button>
                    <Button
                      variant="outline"
                      disabled={savingKey !== ''}
                      aria-label={draft.sale_number ? t('فتح الفاتورة ', 'Open invoice ') + draft.sale_number : undefined}
                      onClick={() => change(draft.sale_number
                        ? { section: 'receipt', posDraft: String(draft.id), invoice: null, receipt: null }
                        : { section: 'receipt', invoice: String(draft.id), receipt: null, posDraft: null })}
                    >
                      {t('فتح الفاتورة', 'Open invoice')}
                    </Button>
                  </div>
                </article>
              ))}
            </section>
          ) : (
            <p className="od-state">{t('لا توجد مسودات', 'No saved drafts')}</p>
          ))}
        {section === 'damage' && (
          <section className="od-section-card" aria-labelledby="damaged-inventory-heading">
            <header className="od-card-head">
              <div className="od-card-head-title">
                <h2 id="damaged-inventory-heading">
                  {t('سجل التالف المشترك', 'Shared damage register')} <small>({toLatinNum(damagedItems.length)})</small>
                </h2>
                <p className="od-card-desc">
                  {t(
                    'تظهر هوية من صنّف القطعة والفرع الحالي: لا تدخل القطع التالفة في المخزون المتاح للبيع.',
                    'See who classified each piece and its current location: damaged goods stay out of available stock.',
                  )}
                </p>
              </div>
              <Button icon={ShieldAlert} onClick={openDamageModal}>
                {t('إتلاف منتج', 'Record damaged product')}
              </Button>
            </header>

            {isLoading ? (
              <p className={styles.loading} role="status">
                {t('جارٍ تحميل سجل التالف…', 'Loading damage register…')}
              </p>
            ) : null}
            {!isLoading && damagedItems.length === 0 ? (
              <div className="od-damage-list">
                <EmptyState
                  icon={PackageCheck}
                  title={t('لا توجد قطع تالفة مسجلة', 'No damaged pieces')}
                  description={t(
                    'ستظهر هنا القطع المصنفة داخل أي فرع أو المستلمة كتالف من طلب مرتجع.',
                    'Damaged goods from branches and returns will appear here.',
                  )}
                />
              </div>
            ) : null}
            {damagedItems.length ? (
              <div className="od-damage-list">
                {damagedItems.map((item) => (
                  <article className="od-damage-card" key={item.id}>
                    <div className="od-damage-top">
                      <ProductLine item={{ ...item, unit_price: item.unit_amount }}>
                        <small>
                          {DAMAGE_REASONS[item.classification_reason] ?? t('سبب غير محدد', 'Unspecified')}
                          {item.created_at ? (
                            <>
                              {' · '}
                              <bdi dir="ltr">{formatDate(item.created_at)}</bdi>
                            </>
                          ) : null}
                        </small>
                      </ProductLine>
                      <span
                        className="od-status"
                        data-status={item.status === 'damaged' ? 'refused' : 'completed'}
                      >
                        {item.status === 'damaged'
                          ? t('بانتظار الإصلاح والفحص', 'Awaiting repair and inspection')
                          : t('عادت إلى المخزون السليم', 'Restocked')}
                      </span>
                    </div>
                    {item.note ? (
                      <p className="ret-item-note" dir="auto">
                        {item.note}
                      </p>
                    ) : null}
                    <dl className="od-damage-meta">
                      <div>
                        <dt>{t('صنّفها', 'Classified by')}</dt>
                        <dd>
                          {item.classified_by?.name ? (
                            <bdi>{item.classified_by.name}</bdi>
                          ) : (
                            t('غير معروف', 'Unknown')
                          )}
                        </dd>
                      </div>
                      <div>
                        <dt>{t('فرع التصنيف', 'Classifying branch')}</dt>
                        <dd>
                          {item.classified_store?.name ? (
                            <bdi>{storeDisplayName(item.classified_store, english)}</bdi>
                          ) : (
                            t('غير معروف', 'Unknown')
                          )}
                        </dd>
                      </div>
                      <div>
                        <dt>{t('الموقع الحالي', 'Current location')}</dt>
                        <dd>
                          {item.current_store?.name ? (
                            <bdi>{storeDisplayName(item.current_store, english)}</bdi>
                          ) : (
                            t('غير معروف', 'Unknown')
                          )}
                        </dd>
                      </div>
                      {item.repair_received_by ? (
                        <div>
                          <dt>{t('استلمها بعد الإصلاح', 'Received after repair by')}</dt>
                          <dd>
                            <bdi>{item.repair_received_by.name}</bdi> ·{' '}
                            <bdi>{storeDisplayName(item.repair_received_store, english)}</bdi>
                          </dd>
                        </div>
                      ) : null}
                    </dl>
                    {item.status === 'damaged' ? (
                      <div className="od-damage-repair">
                        <label className="od-field">
                          <span>{t('ملاحظة فحص الإصلاح', 'Repair inspection note')}</span>
                          <input
                            dir="auto"
                            name={'repair-' + item.id}
                            autoComplete="off"
                            placeholder={t('ملاحظة اختيارية بعد الإصلاح…', 'Optional note after repair…')}
                            value={repairNotes[item.id] ?? ''}
                            onChange={(event) =>
                              setRepairNotes((current) => ({ ...current, [item.id]: event.target.value }))
                            }
                            maxLength={1000}
                          />
                        </label>
                        <Button
                          loading={savingKey === `repair-${item.id}`}
                          disabled={savingKey !== ''}
                          onClick={() => receiveRepair(item)}
                        >
                          {t('استلام بعد الإصلاح', 'Receive after repair')}
                        </Button>
                      </div>
                    ) : (
                      <small className="od-muted">
                        {t('أضيفت إلى رصيد', 'Restocked at')}{' '}
                        <bdi>
                          {storeDisplayName(item.repair_received_store ?? item.current_store, english) ||
                            t('الفرع المستلم', 'Receiving branch')}
                        </bdi>{' '}
                        · <bdi dir="ltr">{formatDate(item.released_to_stock_at)}</bdi>
                      </small>
                    )}
                  </article>
                ))}
              </div>
            ) : null}
          </section>
        )}

        <Modal
          isOpen={damageModalOpen}
          onClose={savingKey === 'damage' ? undefined : damageChanges.requestClose}
          title={
            picking
              ? t('اختيار المنتج', 'Choose Product')
              : t('تسجيل تلف داخل الفرع', 'Record in-store damage')
          }
          size="lg"
          variant="approved-restock"
          theme={theme}
          dir={english ? 'ltr' : 'rtl'}
          closeLabel={t('إغلاق', 'Close')}
          footer={
            picking ? (
              <PickerFooter Button={Button} english={english} onBack={closePicker} />
            ) : (
              <div className="od-portal od-damage-modal-footer">
                <Button type="button" variant="outline" disabled={savingKey === 'damage'} onClick={damageChanges.requestClose}>
                  {t('إلغاء', 'Cancel')}
                </Button>
                <Button
                  type="submit"
                  form="branch-damage-form"
                  icon={ShieldAlert}
                  loading={savingKey === 'damage'}
                  disabled={savingKey !== '' || !productId}
                >
                  {t('تسجيل التالف وخصمه', 'Record and deduct damage')}
                </Button>
              </div>
            )
          }
        >
          {picking ? (
            <Resource loading={catalog.isLoading} error={catalog.error} retry={catalog.refresh}>
              <StaffCatalogPicker
                products={products}
                selectedId={selectedDamageProduct?.id}
                imageFor={resolveImageUrl}
                english={english}
                onPick={(product) => {
                  setProductId(String(product.id));
                  closePicker();
                }}
              />
            </Resource>
          ) : (
            <form ref={damageForm} id="branch-damage-form" className="od-portal od-damage-modal-form" onSubmit={classifyDamage} noValidate>
              <div className="od-damage-product">
                {selectedDamageProduct ? (
                  <>
                    {resolveImageUrl(selectedDamageProduct.image) ? (
                      <img
                        src={resolveImageUrl(selectedDamageProduct.image)}
                        alt=""
                        width={46}
                        height={46}
                        loading="lazy"
                      />
                    ) : (
                      <Package size={24} aria-hidden="true" />
                    )}
                    <span className={transferStyles.productSummary}>
                      <strong>
                        <bdi dir="auto">{selectedDamageProduct.name}</bdi>
                      </strong>
                      <small>
                        <bdi dir="ltr" translate="no">
                          {productCode(selectedDamageProduct.id)}
                        </bdi>
                      </small>
                    </span>
                  </>
                ) : (
                  <strong className="od-damage-product-empty">{t('المنتج', 'Product')}</strong>
                )}
                <button
                  ref={pickerTrigger}
                  className="od-damage-product-change"
                  type="button"
                  disabled={savingKey === 'damage'}
                  onClick={openPicker}
                >
                  <LayoutGrid size={16} aria-hidden="true" />
                  {selectedDamageProduct ? t('تغيير المنتج', 'Change product') : t('اختر المنتج', 'Choose product')}
                </button>
              </div>
              <div className="od-damage-modal-row">
                <label className="od-field">
                  <span>{t('الكمية المتضررة', 'Damaged quantity')}</span>
                  <input
                    type="number"
                    min="1"
                    max="100"
                    name="quantity"
                    autoComplete="off"
                    aria-invalid={Boolean(quantityError)}
                    aria-describedby={quantityError ? 'damage-quantity-error' : undefined}
                    value={damageQuantity}
                    onChange={(event) => {
                      setQuantityError(null);
                      setDamageQuantity(event.target.value);
                    }}
                    required
                  />
                  {quantityError && (
                    <span id="damage-quantity-error" className="od-error" role="alert">
                      {QUANTITY_ERRORS[quantityError]}
                    </span>
                  )}
                </label>
                <label className="od-field">
                  <span>{t('سبب التلف', 'Cause of damage')}</span>
                  <select
                    name="damageReason"
                    autoComplete="off"
                    value={damageReason}
                    onChange={(event) => setDamageReason(event.target.value)}
                  >
                    <option value="in_store_damage">{t('تلف داخل الفرع', 'In-store damage')}</option>
                    <option value="handling_damage">{t('تلف أثناء المناولة', 'Handling damage')}</option>
                    <option value="other">{t('سبب آخر', 'Other')}</option>
                  </select>
                </label>
              </div>
              <label className="od-field" htmlFor="damage-note">
                <span>{t('ملاحظة اختيارية', 'Optional note')}</span>
                <textarea
                  className="growing-note"
                  dir="auto"
                  placeholder=" "
                  id="damage-note"
                  name="damageNote"
                  autoComplete="off"
                  rows={1}
                  maxLength={1000}
                  value={damageNote}
                  onChange={(event) => setDamageNote(event.target.value)}
                />
              </label>
              <p className="od-damage-modal-note">
                {t(
                  'تُخصم الكمية من المتاح بعد الحجوزات، ولا يمكن تصنيف القطع المحجوزة كتالف.',
                  'Only available stock can be classified as damaged. Reserved quantities are excluded.',
                )}
              </p>
            </form>
          )}
        </Modal>

        <ConfirmModal
          isOpen={Boolean(draftToDelete)}
          onClose={() => {
            if (!savingKey) setDraftToDelete(null);
          }}
          onConfirm={deleteDraft}
          title={t('حذف مسودة الإرجاع', 'Delete return draft')}
          icon={Trash2}
          message={
            draftToDelete
              ? `${draftToDelete.sale_number ? t('ستُحذف مسودة فحص الفاتورة', 'Delete the inspection draft for invoice') : t('ستُحذف مسودة فحص الطلب', 'Delete the inspection draft for order')} \u2066${draftToDelete.sale_number ?? draftToDelete.order_number}\u2069 ${t('وقراراتها. لا يتغير المخزون أو الخزينة، ويمكن فحص القطع من جديد.', 'and all decisions? Stock and cash stay unchanged. You can inspect the pieces again.')}`
              : ''
          }
          confirmLabel={t('حذف المسودة', 'Delete draft')}
          cancelLabel={t('تراجع', 'Cancel')}
          loading={Boolean(draftToDelete) && savingKey === `delete-${draftToDelete.id}`}
        />
          </div>
        </div>
      </div>
    </Resource>
  );
}

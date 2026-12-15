import { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Check, PackageCheck, RotateCcw, Search, ShieldAlert, Trash2 } from 'lucide-react';
import { apiErrorMessage } from '../../../shared/apiErrorMessages.mjs';
import Button from '../components/ui/Button.jsx';
import ConfirmModal from '../components/ui/ConfirmModal.jsx';
import EmptyState from '../components/ui/EmptyState.jsx';
import { useToast } from '../components/ui/toastContext.js';
import { useStoreManager } from '../context/StoreManagerContext.jsx';
import { formatCurrency, formatDate, toLatinNum } from '../utils/formatters.js';
import styles from './ReturnsPage.module.css';

import { useAuth } from '../context/AuthContext.jsx';
import { useDesk } from '../../../shared/staff-orders/deskContext.js';
import { Resource } from '../../../shared/staff-orders/Desk.jsx';
import { useRefusals } from '../../../shared/staff-orders/prototypeOnlyRefusals.js';
import { Parcels } from '../../../shared/staff-orders/Refusals.jsx';
import './receipt.css';

function returnLabels(t) {
  const DECISIONS = [
    ['accepted_sellable', t('قبول وإعادة للسليم', 'Accept and restock')],
    ['accepted_damaged', t('قبول وتسجيل كتالف', 'Accept as damaged')],
    ['rejected', t('رفض الإرجاع', 'Reject return')],
    ['promised', t('وعد بإحضارها لاحقاً', 'Promised for later')],
  ];

  const REASONS = [
    ['customer_preference', t('رغبة الزبون', 'Customer preference')],
    ['store_error', t('خطأ من المتجر', 'Store error')],
    ['arrival_damage', t('تلف عند الوصول', 'Damaged on arrival')],
    ['customer_damage', t('تلف من الزبون', 'Customer damage')],
    ['other', t('سبب آخر', 'Other')],
  ];

  const REQUEST_REASONS = {
    customer_preference: t('رغبة الزبون', 'Customer preference'),
    store_error: t('خطأ من المتجر', 'Store error'),
    arrival_damage: t('تلف عند الوصول', 'Damaged on arrival'),
  };

  // A damaged unit keeps the reason it was classified with: an in-store damage reason, or the
  // return reason of the visit that received it.
  const DAMAGE_REASONS = {
    in_store_damage: t('تلف داخل الفرع', 'In-store damage'),
    handling_damage: t('تلف أثناء المناولة', 'Handling damage'),
    ...Object.fromEntries(REASONS),
  };

  // The server refuses a return of an order that was not delivered with a 422 on `order_status`
  // (CustomerReturnService); a 422 on `order_number` means its saved amounts need review.
  const NOT_DELIVERED = t('يمكن إرجاع الطلبات المسلّمة فقط', 'Only delivered orders can be returned');

  return {
    DECISIONS,
    REASONS,
    REQUEST_REASONS,
    DAMAGE_REASONS,
    NOT_DELIVERED,
    decisionLabel: (decision) => DECISIONS.find(([value]) => value === decision)?.[1] ?? decision,
  };
}

function unitKey(productCartId, ordinal) {
  return `${productCartId}:${ordinal}`;
}

function indexOrderItems(items = []) {
  const linesByProductCartId = new Map();
  const unitsByKey = new Map();
  for (const line of items) {
    if (!linesByProductCartId.has(line.product_cart_id)) {
      linesByProductCartId.set(line.product_cart_id, line);
    }
    for (const unit of line.units ?? []) {
      const key = unitKey(line.product_cart_id, unit.unit_ordinal);
      if (!unitsByKey.has(key)) unitsByKey.set(key, unit);
    }
  }
  return { linesByProductCartId, unitsByKey };
}

// #63 refund-A: invoice lines and payout remain side by side until the phone breakpoint.
function ReturnInvoice({
  visit,
  items,
  dirty = false,
  savingKey,
  actualPaid,
  onActualPaid,
  onConfirm,
  onSave,
  onEdit,
  inputId,
}) {
  const { t } = useDesk();
  const excessive =
    actualPaid !== '' && !dirty && visit.preview_valid && Number(actualPaid) > Number(visit.due_amount);
  const { decisionLabel, REASONS } = returnLabels(t);
  return (
    <div className={'refund-layout-a ' + styles.invoice}>
      <div>
        <h3>
          {t('تفاصيل الفاتورة ·', 'Invoice details ·')} {toLatinNum(items.length)}{' '}
          {t('وحدات مفحوصة', 'pieces inspected')}
        </h3>
        <table className={styles.invoiceLines} aria-label={t('بنود فاتورة الإرجاع', 'Return invoice lines')}>
          <thead>
            <tr>
              <th scope="col">{t('القطعة وقرار الفحص', 'Piece and inspection')}</th>
              <th scope="col">{t('قيمة الاسترداد', 'Refund value')}</th>
            </tr>
          </thead>
          <tbody>
            {items.map((item) => (
              <tr key={unitKey(item.product_cart_id, item.unit_ordinal)}>
                <td>
                  <bdi>{item.name}</bdi> · {t('القطعة', 'Piece')} {toLatinNum(item.unit_ordinal)}
                  <br />
                  <small>
                    {decisionLabel(item.decision)} ·{' '}
                    {REASONS.find(([value]) => value === item.reason)?.[1] ?? item.reason} ·{' '}
                    <span dir="auto">{item.note || t('لا توجد ملاحظات', 'No notes')}</span>
                  </small>
                </td>
                <td>{formatCurrency(item.refundable_amount ?? 0)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {dirty ? (
          <p>{t('احفظ التغييرات لتحديث المبلغ المستحق.', 'Save changes to update the amount due.')}</p>
        ) : visit.preview_valid ? (
          <p>
            {t('المستحق المحسوب:', 'Calculated refund')} {formatCurrency(visit.due_amount)}
          </p>
        ) : (
          <p>
            {t(
              'تغيرت حالة إحدى القطع. عدّل الفحص قبل التأكيد.',
              'A piece has changed. Review the inspection before confirming.',
            )}
          </p>
        )}
        {dirty ? (
          <Button icon={Check} loading={savingKey === 'draft'} disabled={savingKey !== ''} onClick={onSave}>
            {t('حفظ التغييرات', 'Save changes')}
          </Button>
        ) : null}
        <p>
          {t(
            'المبلغ الفارغ يعتمد المستحق المحسوب بعد استبعاد ما سُوّي سابقاً، والصفر يسجل الاستلام بلا صرف.',
            'Leave blank to pay the amount due after prior payments. Enter 0 to receive without a payout.',
          )}
        </p>
      </div>
      <form
        className={'refund-actions ' + styles.confirmForm}
        onSubmit={(event) => {
          event.preventDefault();
          if (!excessive) onConfirm();
        }}
      >
        <h3>{t('المبلغ المحسوب من الفاتورة', 'Calculated refund')}</h3>
        <strong>
          {visit.preview_valid && !dirty
            ? formatCurrency(visit.due_amount)
            : t('راجع الفحص أولاً', 'Review inspection first')}
        </strong>
        <label htmlFor={inputId}>{t('المبلغ المدفوع فعلياً', 'Actual payout')}</label>
        <input
          id={inputId}
          aria-invalid={Boolean(excessive)}
          aria-describedby={excessive ? inputId + '-error' : undefined}
          dir="ltr"
          autoComplete="off"
          name="payout"
          type="number"
          min="0"
          step="0.01"
          inputMode="decimal"
          value={actualPaid}
          onChange={(event) => onActualPaid(event.target.value)}
          placeholder={t('اتركه فارغاً لحساب الفاتورة', 'Leave blank for the calculated amount')}
        />
        {excessive && (
          <span className="od-error" role="alert" id={inputId + '-error'}>
            {t('يجب ألّا يتجاوز المبلغ قيمة الفاتورة.', 'Payout cannot exceed the calculated refund.')}
          </span>
        )}
        <Button
          type="submit"
          icon={Check}
          loading={savingKey === `confirm-${visit.id}`}
          disabled={savingKey !== '' || dirty || !visit.preview_valid}
        >
          {t('تأكيد الاستلام والصرف', 'Confirm receipt and payout')}
        </Button>
        {onEdit ? (
          <Button
            type="button"
            variant="outline"
            loading={savingKey === 'edit-draft'}
            disabled={savingKey !== ''}
            onClick={onEdit}
          >
            {t('تعديل الفحص', 'Edit inspection')}
          </Button>
        ) : null}
      </form>
    </div>
  );
}

export default function BranchReturnsPrototype() {
  const { t, english, query, change, variant } = useDesk();
  const { user } = useAuth();
  const { DECISIONS, REASONS, REQUEST_REASONS, DAMAGE_REASONS, NOT_DELIVERED, decisionLabel } = returnLabels(t);
  const { parcels } = useRefusals();
  const incoming = parcels.filter((parcel) => !parcel.inspection && parcel.destination === user.storeName).length;
  const section = query.section || (query.open ? 'parcels' : 'receipt');
  const sections = [
    ['receipt', t('استلام الإرجاع', 'Receive return')],
    ['parcels', t('طرود المندوب', 'Courier parcels')],
    ['drafts', t('المسودات', 'Drafts')],
    ['damage', t('التالف', 'Damage')],
  ];
  const [loadError, setLoadError] = useState(false);
  const [reload, setReload] = useState(0);
  const { request } = useStoreManager();
  const [orderNumber, setOrderNumber] = useState(query.receipt || '');
  const [order, setOrder] = useState(null);
  const [selectedUnits, setSelectedUnits] = useState({});
  const [drafts, setDrafts] = useState([]);
  const [damagedItems, setDamagedItems] = useState([]);
  const [products, setProducts] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSearching, setIsSearching] = useState(false);
  const [savingKey, setSavingKey] = useState('');
  const { showToast } = useToast();
  const setError = (message) => showToast({ type: 'error', message });
  // Why the entered order number cannot be opened: a field error, under «رقم الطلب» (#243, 17.3 and Q52).
  const [orderNumberError, setOrderNumberError] = useState('');
  const [notice, setNotice] = useState('');
  const [currentVisit, setCurrentVisit] = useState(null);
  const [draftDirty, setDraftDirty] = useState(false);
  const [actualPaid, setActualPaid] = useState('');
  const [quantityError, setQuantityError] = useState('');
  const [productId, setProductId] = useState('');
  const [damageQuantity, setDamageQuantity] = useState('1');
  const [damageReason, setDamageReason] = useState('in_store_damage');
  const [damageNote, setDamageNote] = useState('');
  const [repairNotes, setRepairNotes] = useState({});
  const [draftToDelete, setDraftToDelete] = useState(null);

  const refreshOperations = useCallback(async () => {
    const [draftData, damageData, productData] = await Promise.all([
      request('returnVisits'),
      request('damagedInventory'),
      request('products'),
    ]);
    setDrafts(draftData?.drafts ?? []);
    setDamagedItems(damageData?.items ?? []);
    setProducts(productData?.products ?? []);
  }, [request]);

  useEffect(() => {
    let active = true;
    Promise.all([
      request('returnVisits'),
      request('damagedInventory'),
      request('products'),
      query.receipt ? request('lookupReturnOrder', query.receipt) : null,
    ])
      .then(([draftData, damageData, productData, initial]) => {
        if (!active) return;
        if (initial) setOrder(initial.order);
        if (query.invoice && draftData.drafts?.length) setCurrentVisit(draftData.drafts[0]);
        setDrafts(draftData?.drafts ?? []);
        setDamagedItems(damageData?.items ?? []);
        setProducts(productData?.products ?? []);
      })
      .catch((loadError) => {
        if (!active) return;
        console.error('ReturnsPage.load: failed to retrieve branch returns and damaged stock', {
          status: loadError?.status,
        });
        setLoadError(true);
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
        (order?.return_request?.items ?? []).map((item) => [unitKey(item.product_cart_id, item.unit_ordinal), item]),
      ),
    [order?.return_request?.items],
  );
  const orderItemsByKey = useMemo(() => indexOrderItems(order?.items), [order?.items]);

  const selectedItems = [];
  for (const [key, value] of Object.entries(selectedUnits)) {
    if (!value.selected) continue;
    const [product_cart_id, unit_ordinal] = key.split(':').map(Number);
    selectedItems.push({
      product_cart_id,
      unit_ordinal,
      decision: value.decision,
      reason: value.reason,
      note: value.note?.trim() || null,
      ...(value.fulfills_visit_item_id && ['accepted_sellable', 'accepted_damaged'].includes(value.decision)
        ? { fulfills_visit_item_id: value.fulfills_visit_item_id }
        : {}),
      ...(value.return_request_item_id ? { return_request_item_id: value.return_request_item_id } : {}),
    });
  }

  async function lookup(event) {
    event.preventDefault();
    const number = orderNumber.trim();
    if (!number) return;
    setIsSearching(true);

    setOrderNumberError('');
    setNotice('');
    setCurrentVisit(null);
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
      setOrder(loadedOrder);
      setSelectedUnits({});
    } catch (lookupError) {
      setOrder(null);
      console.error('ReturnsPage.lookup: failed to open the order', { status: lookupError?.status });
      setOrderNumberError(
        apiErrorMessage(lookupError, {
          lang: english ? 'en' : 'ar',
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
        }),
      );
    } finally {
      setIsSearching(false);
    }
  }

  function toggleUnit(line, unit, checked) {
    setDraftDirty(true);
    const key = unitKey(line.product_cart_id, unit.unit_ordinal);
    const requestItem = requestItemsByUnit.get(key);
    setSelectedUnits((current) => ({
      ...current,
      [key]: {
        ...current[key],
        selected: checked,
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
        .filter((unit) => unit.available_for_return || unit.open_promise_item_id)
        .map((unit) => ({ line, unit })),
    );
    const select = available.some(
      ({ line, unit }) => !selectedUnits[unitKey(line.product_cart_id, unit.unit_ordinal)]?.selected,
    );
    available.forEach(({ line, unit }) => toggleUnit(line, unit, select));
  }

  async function saveDraft() {
    if (!order) return;
    const items = selectedItems;
    if (!items.length) {
      setError(t('اختر القطع التي أحضرها الزبون للفحص.', 'Select the pieces the customer brought.'));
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

    setSavingKey('draft');

    setNotice('');
    try {
      const result = currentVisit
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
      setActualPaid('');
      setNotice(
        t(
          'حُفظت مسودة الفحص. لم يتغير المخزون أو رصيد الخزينة.',
          'Inspection draft saved. Stock and cash are unchanged.',
        ),
      );
      await refreshOperations();
    } catch (saveError) {
      console.error('ReturnsPage.saveDraft: failed to save the draft', {
        visitId: currentVisit?.id,
        status: saveError?.status,
      });
      if (saveError?.status === 409) await refreshOperations();
      // A refused save is an operation error: the app's toast (#243, owner decisions 17.3 and Q52).
      showToast({
        type: 'error',
        message:
          saveError?.status === 409
            ? t(
                'تغيّرت الفاتورة. افتح المسودة المحدثة وراجع القطع مجدداً.',
                'The invoice changed. Open the updated draft and review the pieces.',
              )
            : saveError?.status === 422 && saveError?.body?.errors?.order_status
              ? NOT_DELIVERED
              : t(
                  'تعذّر حفظ المسودة. راجع القطع المحددة وحاول مرة أخرى.',
                  'Could not save the draft. Check the selected pieces and try again.',
                ),
      });
    } finally {
      setSavingKey('');
    }
  }

  async function confirmVisit(visit = currentVisit) {
    if (!visit) return;
    setSavingKey(`confirm-${visit.id}`);

    setNotice('');
    const payment = actualPaid.trim();
    const payload = {
      ...(payment === '' ? {} : { actual_paid: payment }),
      preview_fingerprint: visit.preview_fingerprint,
    };
    try {
      const result = await request('confirmReturnVisit', visit.id, payload);
      const confirmed = result?.visit;
      setCurrentVisit(confirmed ?? visit);
      setNotice(
        `${t('تم تأكيد الإرجاع. المبلغ المدفوع فعلياً:', 'Return confirmed. Actual payout')} ${formatCurrency(confirmed?.actual_paid ?? 0)}.`,
      );
      if (order) {
        const refreshed = await request('lookupReturnOrder', order.order_number);
        setOrder(refreshed?.order ?? order);
      }
      await refreshOperations();
    } catch (confirmError) {
      if (confirmError?.status === 409) await refreshOperations();
      setError(
        confirmError?.status === 409
          ? t(
              'تغيّرت الفاتورة أو لا يكفي رصيد الخزينة. افتح المسودة المحدثة وراجع المبلغ.',
              'The invoice changed or cash is insufficient. Review the latest draft and payout.',
            )
          : t(
              'تعذّر تأكيد الإرجاع. راجع المبلغ والقطع وحاول مرة أخرى.',
              'Could not confirm the return. Review the payout and pieces.',
            ),
      );
    } finally {
      setSavingKey('');
    }
  }

  async function editDraft(visit) {
    setSavingKey('edit-draft');

    try {
      const result = await request('lookupReturnOrder', visit.order_number);
      setOrder(result.order);
      if (variant !== 'A') change({ section: 'receipt' });
      setCurrentVisit(visit);
      setDraftDirty(false);
      const orderItemsByKey = indexOrderItems(result.order.items);
      setSelectedUnits(
        Object.fromEntries(
          visit.items.map((item) => [
            unitKey(item.product_cart_id, item.unit_ordinal),
            {
              selected: true,
              decision: item.decision,
              reason: item.reason,
              note: item.note ?? '',
              fulfills_visit_item_id:
                item.fulfills_visit_item_id ??
                orderItemsByKey.unitsByKey.get(unitKey(item.product_cart_id, item.unit_ordinal))
                  ?.open_promise_item_id ??
                null,
              return_request_item_id: item.return_request_item_id,
            },
          ]),
        ),
      );
    } catch (editError) {
      console.error('ReturnsPage.editDraft: failed to retrieve order', {
        visitId: visit.id,
        status: editError?.status,
      });
      setError(
        t(
          'تعذّر فتح الفحص للتعديل. حدّث الطلب وحاول مرة أخرى.',
          'Could not edit this inspection. Reopen the order and try again.',
        ),
      );
    } finally {
      setSavingKey('');
    }
  }

  async function deleteDraft() {
    const visit = draftToDelete;
    if (!visit) return;
    setSavingKey(`delete-${visit.id}`);

    setNotice('');
    try {
      await request('deleteReturnVisit', visit.id);
      if (currentVisit?.id === visit.id) {
        setCurrentVisit(null);
        setSelectedUnits({});
        setDraftDirty(false);
        setActualPaid('');
      }
      setDraftToDelete(null);
      setNotice(
        t('حُذفت مسودة الإرجاع. لم يتغير المخزون أو رصيد الخزينة.', 'Draft deleted. Stock and cash are unchanged.'),
      );
      await refreshOperations();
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
            ? t(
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
    setQuantityError('');
    setSavingKey('damage');

    setNotice('');
    try {
      await request('classifyDamagedInventory', {
        product_id: Number(productId),
        quantity: Number(damageQuantity),
        reason: damageReason,
        note: damageNote.trim() || null,
      });
      setDamageNote('');
      setDamageQuantity('1');
      setNotice(t('نُقلت القطع المتاحة إلى سجل التالف.', 'Pieces moved to damaged inventory.'));
      await refreshOperations();
    } catch (damageError) {
      if (damageError?.status === 409)
        setQuantityError(
          t('الكمية المتاحة بعد الحجوزات لا تكفي لهذا التالف.', 'Insufficient available stock after reservations.'),
        );
      else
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

    setNotice('');
    try {
      await request('receiveDamagedRepair', item.id, { note: repairNotes[item.id]?.trim() || null });
      setNotice(
        t(
          'سُجل الاستلام بعد الفحص وأضيفت قطعة واحدة إلى رصيد هذا الفرع.',
          'Inspected and received. One piece added to branch stock.',
        ),
      );
      await refreshOperations();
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
      <div className={'od-receipt ' + styles.page}>
        <header className={styles.header}>
          <div className={styles.headerMark} aria-hidden="true">
            <RotateCcw size={24} />
          </div>
          <div>
            <h1>{t('الإرجاعات والتالف', 'Returns and damage')}</h1>
            <p>
              {t(
                'افحص كل قطعة على حدة، ثم أكد ما دفعه الفرع فعلياً بعد مراجعة الفاتورة والخزينة.',
                'Inspect each piece, review the invoice and cash balance, then confirm the actual payout.',
              )}
            </p>
          </div>
        </header>

        {variant !== 'A' && (
          <nav className="od-actions od-receipt-sections" aria-label={t('أقسام الإرجاع', 'Return sections')}>
            {sections.map(([key, title]) => (
              <button
                key={key}
                className="od-control"
                aria-pressed={section === key}
                onClick={() => change({ section: key, open: null })}
              >
                {title}
                {key === 'parcels' && incoming > 0 && ' (' + incoming + ')'}
                {key === 'drafts' && ' (' + drafts.length + ')'}
              </button>
            ))}
          </nav>
        )}
        {(variant === 'A' || section === 'parcels') && <Parcels location={user.storeName} />}
        {notice ? (
          <p className={styles.notice} role="status">
            <Check size={18} />
            {notice}
          </p>
        ) : null}

        {(variant === 'A' || section === 'receipt') && (
          <section className={styles.workspace} aria-labelledby="return-lookup-heading">
            <div className={styles.sectionTitle}>
              <div>
                <h2 id="return-lookup-heading">{t('استلام إرجاع أونلاين', 'Receive an online return')}</h2>
                <p>
                  {t('يستطيع الفرع بدء الإرجاع مباشرة حتى من دون طلب مسبق.', 'No prior return request is required.')}
                </p>
              </div>
              {order ? (
                <span className={styles.balance}>
                  {t('الخزينة الحالية ·', 'Cash balance ·')} {formatCurrency(order.treasury_balance ?? 0)}
                </span>
              ) : null}
            </div>
            <form className={styles.searchForm} onSubmit={lookup}>
              <label htmlFor="return-order-number">{t('رقم الطلب', 'Order number')}</label>
              <div className={styles.searchRow}>
                <input
                  dir="ltr"
                  id="return-order-number"
                  name="orderNumber"
                  spellCheck={false}
                  value={orderNumber}
                  onChange={(event) => {
                    setOrderNumber(event.target.value);
                    setOrderNumberError('');
                  }}
                  placeholder="ORD-…"
                  autoComplete="off"
                  required
                  aria-invalid={orderNumberError ? true : undefined}
                  aria-describedby={orderNumberError ? 'return-order-number-error' : undefined}
                />
                <Button type="submit" icon={Search} loading={isSearching} disabled={isSearching}>
                  {t('فتح الطلب', 'Open order')}
                </Button>
              </div>
              {orderNumberError ? (
                <p id="return-order-number-error" className={styles.fieldError} role="alert">
                  {orderNumberError}
                </p>
              ) : null}
              <small>
                {t(
                  'إذا لم يتذكر الزبون مرجع طلب الإرجاع، يمكن لمدير الأونلاين البحث برقم الطلب أو بيانات الحساب.',
                  'If the customer lost the return reference, the online manager can search by order or account.',
                )}
              </small>
            </form>

            {order?.return_request ? (
              <div className={styles.requestBanner}>
                <strong>{t('طلب إرجاع مرتبط', 'Linked return request')}</strong>
                <span>
                  {t('المرجع', 'Reference')} <bdi dir="ltr">{order.return_request.reference_code}</bdi>
                </span>
                <span>
                  {toLatinNum(order.return_request.items.length)}{' '}
                  {t('قطع محددة من الزبون', 'pieces selected by the customer')}
                </span>
              </div>
            ) : null}

            {order ? (
              <>
                <div className={styles.inspectionLayout}>
                  <div>
                    <div className={styles.orderHeading}>
                      <div>
                        <h3>
                          {t('قطع الطلب', 'Order items')} <bdi dir="ltr">{order.order_number}</bdi>
                        </h3>
                      </div>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={
                          savingKey !== '' ||
                          currentVisit?.status === 'confirmed' ||
                          !order.items.some((line) =>
                            line.units.some((unit) => unit.available_for_return || unit.open_promise_item_id),
                          )
                        }
                        onClick={toggleAllUnits}
                      >
                        {t('تحديد أو إلغاء تحديد الكل', 'Toggle all')}
                      </Button>
                      <span>
                        {t('الشحن الأصلي:', 'Original shipping')} {formatCurrency(order.shipping_fee ?? 0)} ·{' '}
                        {t(
                          'يُرد مرة واحدة عند اكتمال إرجاع نقدي مؤهل',
                          'Refunded once on a qualifying full cash return',
                        )}
                      </span>
                    </div>

                    <div className={styles.unitList} aria-label={t('وحدات الطلب للفحص', 'Pieces for inspection')}>
                      {order.items.map((line) =>
                        line.units.map((unit) => {
                          const key = unitKey(line.product_cart_id, unit.unit_ordinal);
                          const value = selectedUnits[key] ?? {};
                          const requestItem = requestItemsByUnit.get(key);
                          const blocked = !unit.available_for_return && !unit.open_promise_item_id;
                          return (
                            <article
                              className={styles.unit}
                              key={key}
                              id={'piece-' + key}
                              data-selected={Boolean(value.selected)}
                            >
                              <div className={styles.unitIntro}>
                                {line.snapshot.image ? (
                                  <img
                                    loading="lazy"
                                    width="74"
                                    height="74"
                                    src={line.snapshot.image}
                                    alt={line.snapshot.name ?? ''}
                                  />
                                ) : (
                                  <div className={styles.imageFallback} aria-hidden="true">
                                    <PackageCheck size={22} />
                                  </div>
                                )}
                                <div className={styles.unitIdentity}>
                                  <h3>
                                    {line.snapshot.name ? (
                                      <bdi>{line.snapshot.name}</bdi>
                                    ) : (
                                      t('قطعة من الطلب', 'Order item')
                                    )}
                                  </h3>
                                  <p>
                                    {t('القطعة', 'Piece')} {toLatinNum(unit.unit_ordinal)} ·{' '}
                                    {t('من لقطة الشراء المحفوظة', 'Saved purchase record')}
                                  </p>
                                  <p>
                                    {t('سعر الشراء', 'Purchase price')} {formatCurrency(unit.gross_unit_amount)} ·{' '}
                                    {t('قيمة الاسترداد', 'Refund value')} {formatCurrency(unit.refundable_amount)}
                                  </p>
                                  {requestItem ? (
                                    <small>
                                      {t('سبب الزبون:', 'Customer reason')}{' '}
                                      {REQUEST_REASONS[requestItem.reason] ?? requestItem.reason} ·{' '}
                                      {requestItem.status === 'promised'
                                        ? t('موعد إحضار لاحق', 'Promised for later')
                                        : t('طلب اختياري', 'Optional request')}
                                    </small>
                                  ) : null}
                                  {unit.open_promise_item_id ? (
                                    <small className={styles.promiseNote}>
                                      {t(
                                        'هذه قطعة موعودة. اربط الفحص الحالي بالوعد المفتوح.',
                                        'Match this piece to its open promise.',
                                      )}
                                    </small>
                                  ) : null}
                                </div>
                              </div>
                              <label className={styles.inspectToggle}>
                                <input
                                  type="checkbox"
                                  aria-label={`${t('فحص القطعة', 'Inspect piece')} ${unit.unit_ordinal}: ${line.snapshot.name}`}
                                  checked={Boolean(value.selected)}
                                  disabled={
                                    (blocked && !value.selected) ||
                                    currentVisit?.status === 'confirmed' ||
                                    savingKey !== ''
                                  }
                                  onChange={(event) => toggleUnit(line, unit, event.target.checked)}
                                />
                                <span>
                                  {blocked
                                    ? t('استُلمت هذه القطعة سابقاً', 'Already received')
                                    : t('القطعة حاضرة للفحص', 'Present for inspection')}
                                </span>
                              </label>
                              {value.selected ? (
                                <div className={styles.inspectionFields}>
                                  <fieldset
                                    className={styles.choices}
                                    disabled={savingKey !== '' || currentVisit?.status === 'confirmed'}
                                  >
                                    <legend>{t('قرار الفحص', 'Inspection decision')}</legend>
                                    {[
                                      ['accepted', t('قبول الإرجاع', 'Accept return')],
                                      ['rejected', t('رفض الإرجاع', 'Reject return')],
                                      ['promised', t('وعد بإحضارها لاحقاً', 'Promised for later')],
                                    ].map(([decision, label]) => (
                                      <label key={decision}>
                                        <input
                                          type="radio"
                                          name={`decision-${key}`}
                                          aria-label={`${label}: ${line.snapshot.name}، ${t('القطعة', 'Piece')} ${unit.unit_ordinal}`}
                                          checked={
                                            decision === 'accepted'
                                              ? ['accepted', 'accepted_sellable', 'accepted_damaged'].includes(
                                                  value.decision,
                                                )
                                              : value.decision === decision
                                          }
                                          disabled={blocked && decision !== 'rejected'}
                                          onChange={() => updateUnit(key, { decision })}
                                        />
                                        {label}
                                      </label>
                                    ))}
                                  </fieldset>
                                  {['accepted', 'accepted_sellable', 'accepted_damaged'].includes(value.decision) ? (
                                    <fieldset
                                      className={styles.choices}
                                      disabled={savingKey !== '' || currentVisit?.status === 'confirmed'}
                                    >
                                      <legend>{t('حالة القطعة المقبولة', 'Condition')}</legend>
                                      {[
                                        ['accepted_sellable', t('سليمة', 'Sellable')],
                                        ['accepted_damaged', t('تالفة', 'Damaged')],
                                      ].map(([decision, label]) => (
                                        <label key={decision}>
                                          <input
                                            type="radio"
                                            name={`condition-${key}`}
                                            aria-label={`${label}: ${line.snapshot.name}، ${t('القطعة', 'Piece')} ${unit.unit_ordinal}`}
                                            checked={value.decision === decision}
                                            disabled={blocked}
                                            onChange={() => updateUnit(key, { decision })}
                                          />
                                          {label}
                                        </label>
                                      ))}
                                    </fieldset>
                                  ) : null}
                                  <label>
                                    {t('سبب الإرجاع', 'Return reason')}
                                    <select
                                      aria-label={`${t('سبب الوحدة', 'Reason for piece')} ${unit.unit_ordinal}: ${line.snapshot.name}`}
                                      name={'reason-' + key}
                                      autoComplete="off"
                                      value={value.reason ?? 'customer_preference'}
                                      disabled={savingKey !== '' || currentVisit?.status === 'confirmed'}
                                      onChange={(event) => updateUnit(key, { reason: event.target.value })}
                                    >
                                      {REASONS.map(([reason, label]) => (
                                        <option value={reason} key={reason}>
                                          {label}
                                        </option>
                                      ))}
                                    </select>
                                  </label>
                                  <label className={styles.noteField}>
                                    {t('ملاحظة الفحص', 'Inspection note')}
                                    <textarea
                                      dir="auto"
                                      aria-label={`${t('ملاحظة الوحدة', 'Note for piece')} ${unit.unit_ordinal}: ${line.snapshot.name}`}
                                      rows={2}
                                      maxLength={1000}
                                      name={'note-' + key}
                                      autoComplete="off"
                                      value={value.note ?? ''}
                                      disabled={savingKey !== '' || currentVisit?.status === 'confirmed'}
                                      onChange={(event) => updateUnit(key, { note: event.target.value })}
                                    />
                                  </label>
                                  {value.fulfills_visit_item_id ? (
                                    <input
                                      type="hidden"
                                      value={value.fulfills_visit_item_id}
                                      readOnly
                                      aria-label={`${t('معرّف الوعد للقطعة', 'Promise ID for piece')} ${unit.unit_ordinal}`}
                                    />
                                  ) : null}
                                </div>
                              ) : null}
                            </article>
                          );
                        }),
                      )}
                    </div>
                  </div>
                  <aside
                    id="return-summary"
                    className={'od-summary ' + styles.summary}
                    aria-labelledby="return-summary-heading"
                  >
                    <h3 id="return-summary-heading">{t('ملخّص الاستلام', 'Receipt summary')}</h3>
                    <div className={styles.summaryCount}>
                      <span>{t('القطع المحددة', 'Selected pieces')}</span>
                      <strong>{toLatinNum(selectedItems.length)}</strong>
                    </div>
                    {selectedItems.length ? (
                      <ul>
                        {selectedItems.map((item) => {
                          const line = orderItemsByKey.linesByProductCartId.get(item.product_cart_id);
                          return (
                            <li key={unitKey(item.product_cart_id, item.unit_ordinal)}>
                              <strong>
                                <bdi>{line?.snapshot.name}</bdi> · {t('القطعة', 'Piece')}{' '}
                                {toLatinNum(item.unit_ordinal)}
                              </strong>
                              <a href={'#piece-' + unitKey(item.product_cart_id, item.unit_ordinal)}>
                                {item.decision === 'accepted'
                                  ? t('اختر حالة القطعة', 'Select condition')
                                  : decisionLabel(item.decision) || t('اختر قرار الفحص', 'Choose a decision')}
                              </a>
                            </li>
                          );
                        })}
                      </ul>
                    ) : (
                      <p>{t('اختر قطعة أو أكثر من الطلب للفحص.', 'Select one or more pieces to inspect.')}</p>
                    )}
                    {!currentVisit ? (
                      <Button
                        icon={Check}
                        loading={savingKey === 'draft'}
                        disabled={
                          savingKey !== '' ||
                          !selectedItems.length ||
                          selectedItems.some((item) => !DECISIONS.some(([decision]) => decision === item.decision))
                        }
                        onClick={saveDraft}
                      >
                        {t('حفظ مسودة الفحص', 'Save inspection draft')}
                      </Button>
                    ) : null}
                    <small>
                      {t(
                        'لا تتغير الأرصدة حتى تأكيد الاستلام والصرف.',
                        'Balances change only when you confirm receipt and payout.',
                      )}
                    </small>
                  </aside>
                </div>
                {!currentVisit && selectedItems.length ? (
                  <nav
                    className={'od-review ' + styles.mobileReview}
                    aria-label={t('مراجعة الاختيارات', 'Review selection')}
                  >
                    <span>
                      {toLatinNum(selectedItems.length)} {t('قطع مختارة', 'pieces selected')}
                    </span>
                    <a href="#return-summary">{t('مراجعة الاختيارات', 'Review selection')}</a>
                  </nav>
                ) : null}

                {!currentVisit || currentVisit.status !== 'confirmed' ? (
                  <div className={styles.returnActions}>
                    {!currentVisit ? (
                      <>
                        <p>
                          {t(
                            'المسودة تحفظ قرارات الفحص فقط، ولا تغير المخزون أو الخزينة.',
                            'Saving a draft changes neither stock nor cash.',
                          )}
                        </p>
                      </>
                    ) : (
                      <ReturnInvoice
                        visit={currentVisit}
                        items={selectedItems.map((item) => {
                          const line = orderItemsByKey.linesByProductCartId.get(item.product_cart_id);
                          const unit = orderItemsByKey.unitsByKey.get(
                            unitKey(item.product_cart_id, item.unit_ordinal),
                          );
                          return { ...item, name: line?.snapshot.name, refundable_amount: unit?.refundable_amount };
                        })}
                        dirty={draftDirty}
                        savingKey={savingKey}
                        actualPaid={actualPaid}
                        onActualPaid={setActualPaid}
                        onConfirm={confirmVisit}
                        onSave={saveDraft}
                        inputId="return-actual-paid"
                      />
                    )}
                  </div>
                ) : (
                  <p className={styles.confirmed} role="status">
                    {t('تم تأكيد الإرجاع · المدفوع فعلياً', 'Return confirmed · Actual payout')}{' '}
                    {formatCurrency(currentVisit.actual_paid)}
                  </p>
                )}
              </>
            ) : null}
          </section>
        )}

        {(variant === 'A' || section === 'drafts') &&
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
                <article className={styles.draftRow} key={draft.id}>
                  <div>
                    <strong>
                      <bdi dir="ltr">{draft.order_number}</bdi>
                    </strong>
                    <span>
                      {toLatinNum(draft.items.length)} {t('وحدات ·', 'pieces ·')} {formatDate(draft.created_at)}
                    </span>
                  </div>
                  <div className={styles.draftActions}>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={savingKey !== ''}
                      onClick={() => {
                        setOrder(null);
                        setSelectedUnits({});
                        setCurrentVisit(draft);
                        setActualPaid('');
                      }}
                    >
                      {t('فتح الفاتورة', 'Open invoice')}
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      icon={Trash2}
                      disabled={savingKey !== ''}
                      onClick={() => setDraftToDelete(draft)}
                    >
                      {t('حذف المسودة', 'Delete draft')}
                    </Button>
                  </div>
                </article>
              ))}
              {currentVisit?.status === 'draft' && !order ? (
                <ReturnInvoice
                  visit={currentVisit}
                  items={currentVisit.items.map((item) => ({ ...item, name: item.snapshot.name }))}
                  savingKey={savingKey}
                  actualPaid={actualPaid}
                  onActualPaid={setActualPaid}
                  onConfirm={confirmVisit}
                  onEdit={() => editDraft(currentVisit)}
                  inputId="draft-actual-paid"
                />
              ) : null}
            </section>
          ) : variant !== 'A' ? (
            <p className="od-state">{t('لا توجد مسودات', 'No saved drafts')}</p>
          ) : null)}

        {(variant === 'A' || section === 'damage') && (
          <section className={styles.damageWorkspace} aria-labelledby="damaged-inventory-heading">
            <div className={styles.sectionTitle}>
              <div>
                <h2 id="damaged-inventory-heading">{t('سجل التالف المشترك', 'Shared damage register')}</h2>
                <p>
                  {t(
                    'تظهر هوية من صنّف القطعة والفرع الحالي. لا تدخل القطع التالفة في المتاح للبيع.',
                    'See who classified each piece and its current location. Damaged goods stay out of available stock.',
                  )}
                </p>
              </div>
              <ShieldAlert size={21} aria-hidden="true" />
            </div>

            <form className={styles.damageForm} onSubmit={classifyDamage}>
              <h3>{t('تسجيل تلف داخل الفرع', 'Record in-store damage')}</h3>
              <label htmlFor="damage-product">{t('المنتج', 'Product')}</label>
              <select
                name="product"
                autoComplete="off"
                id="damage-product"
                value={productId}
                onChange={(event) => setProductId(event.target.value)}
                required
              >
                <option value="">{t('اختر منتجاً', 'Select product')}</option>
                {products.map((product) => (
                  <option value={product.id} key={product.id}>
                    {product.name}
                  </option>
                ))}
              </select>
              <div className={styles.damageFormFields}>
                <label>
                  {t('الكمية المتضررة', 'Damaged quantity')}
                  <input
                    type="number"
                    min="1"
                    max="100"
                    name="quantity"
                    value={damageQuantity}
                    onChange={(event) => {
                      setQuantityError('');
                      setDamageQuantity(event.target.value);
                    }}
                    required
                  />
                  {quantityError && (
                    <span className="od-error" role="alert">
                      {quantityError}
                    </span>
                  )}
                </label>
                <label>
                  {t('سبب التلف', 'Cause of damage')}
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
              <label htmlFor="damage-note">
                {t('ملاحظة اختيارية', 'Optional note')}
                <textarea
                  dir="auto"
                  id="damage-note"
                  name="damageNote"
                  autoComplete="off"
                  rows={2}
                  maxLength={1000}
                  value={damageNote}
                  onChange={(event) => setDamageNote(event.target.value)}
                />
              </label>
              <small>
                {t(
                  'تُخصم الكمية من المتاح بعد الحجوزات، ولا يمكن تصنيف القطع المحجوزة كتالف.',
                  'Only available stock can be classified as damaged. Reserved quantities are excluded.',
                )}
              </small>
              <Button
                type="submit"
                icon={ShieldAlert}
                loading={savingKey === 'damage'}
                disabled={savingKey !== '' || !productId}
              >
                {t('تسجيل التالف وخصمه', 'Record and deduct damage')}
              </Button>
            </form>

            {isLoading ? (
              <p className={styles.loading} role="status">
                {t('جارٍ تحميل سجل التالف...', 'Loading damage register…')}
              </p>
            ) : null}
            {!isLoading && damagedItems.length === 0 ? (
              <EmptyState
                icon={PackageCheck}
                title={t('لا توجد قطع تالفة مسجلة', 'No damaged pieces')}
                description={t(
                  'ستظهر هنا القطع المصنفة داخل أي فرع أو المستلمة كتالف من طلب مرتجع.',
                  'Damaged goods from branches and returns will appear here.',
                )}
              />
            ) : null}
            {damagedItems.length ? (
              <div className={styles.damagedList}>
                {damagedItems.map((item) => (
                  <article className={styles.damagedItem} key={item.id}>
                    {item.product_image ? (
                      <img loading="lazy" width="74" height="74" src={item.product_image} alt={item.product_name} />
                    ) : (
                      <div className={styles.imageFallback} aria-hidden="true">
                        <AlertTriangle size={20} />
                      </div>
                    )}
                    <div className={styles.damagedDetails}>
                      <h3>
                        <bdi>{item.product_name}</bdi>
                      </h3>
                      <p>
                        {DAMAGE_REASONS[item.classification_reason] ?? t('سبب غير محدد', 'Unspecified')} ·{' '}
                        {item.status === 'damaged'
                          ? t('بانتظار الإصلاح والفحص', 'Awaiting repair and inspection')
                          : t('عادت إلى المخزون السليم', 'Restocked')}
                      </p>
                      <dl>
                        <div>
                          <dt>{t('صنّفها', 'Classified by')}</dt>
                          <dd>
                            {item.classified_by?.name ? (
                              <bdi>{item.classified_by?.name}</bdi>
                            ) : (
                              t('غير معروف', 'Unknown')
                            )}
                          </dd>
                        </div>
                        <div>
                          <dt>{t('فرع التصنيف', 'Classifying branch')}</dt>
                          <dd>
                            {item.classified_store?.name ? (
                              <bdi>{item.classified_store?.name}</bdi>
                            ) : (
                              t('غير معروف', 'Unknown')
                            )}
                          </dd>
                        </div>
                        <div>
                          <dt>{t('الموقع الحالي', 'Current location')}</dt>
                          <dd>
                            {item.current_store?.name ? (
                              <bdi>{item.current_store?.name}</bdi>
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
                              <bdi>{item.repair_received_store?.name}</bdi>
                            </dd>
                          </div>
                        ) : null}
                      </dl>
                      {item.status === 'damaged' ? (
                        <div className={styles.repairAction}>
                          <label>
                            {t('ملاحظة فحص الإصلاح', 'Repair inspection note')}
                            <input
                              dir="auto"
                              name={'repair-' + item.id}
                              autoComplete="off"
                              value={repairNotes[item.id] ?? ''}
                              onChange={(event) =>
                                setRepairNotes((current) => ({ ...current, [item.id]: event.target.value }))
                              }
                              maxLength={1000}
                            />
                          </label>
                          <Button
                            size="sm"
                            loading={savingKey === `repair-${item.id}`}
                            disabled={savingKey !== ''}
                            onClick={() => receiveRepair(item)}
                          >
                            {t('استلام بعد الإصلاح', 'Receive after repair')}
                          </Button>
                        </div>
                      ) : (
                        <small>
                          {t('أضيفت إلى رصيد', 'Restocked at')}{' '}
                          <bdi>
                            {item.repair_received_store?.name ??
                              item.current_store?.name ??
                              t('الفرع المستلم', 'Receiving branch')}
                          </bdi>{' '}
                          · {formatDate(item.released_to_stock_at)}
                        </small>
                      )}
                    </div>
                  </article>
                ))}
              </div>
            ) : null}
          </section>
        )}

        <ConfirmModal
          isOpen={Boolean(draftToDelete)}
          onClose={() => {
            if (!savingKey) setDraftToDelete(null);
          }}
          onConfirm={deleteDraft}
          title={t('حذف مسودة الإرجاع', 'Delete return draft')}
          message={
            draftToDelete
              ? `${t('ستُحذف مسودة فحص الطلب', 'Delete the inspection draft for order')} ${draftToDelete.order_number} ${t('وقراراتها. لا يتغير المخزون أو الخزينة، ويمكن فحص القطع من جديد.', 'and all decisions? Stock and cash stay unchanged. You can inspect the pieces again.')}`
              : ''
          }
          confirmLabel={t('حذف المسودة', 'Delete draft')}
          cancelLabel={t('تراجع', 'Cancel')}
          loading={Boolean(draftToDelete) && savingKey === `delete-${draftToDelete.id}`}
        />
      </div>
    </Resource>
  );
}

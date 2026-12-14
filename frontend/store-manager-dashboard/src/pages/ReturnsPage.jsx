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

const DECISIONS = [
  ['accepted_sellable', 'قبول وإعادة للسليم'],
  ['accepted_damaged', 'قبول وتسجيل كتالف'],
  ['rejected', 'رفض الإرجاع'],
  ['promised', 'وعد بإحضارها لاحقاً'],
];

const REASONS = [
  ['customer_preference', 'رغبة الزبون'],
  ['store_error', 'خطأ من المتجر'],
  ['arrival_damage', 'تلف عند الوصول'],
  ['customer_damage', 'تلف من الزبون'],
  ['other', 'سبب آخر'],
];

const REQUEST_REASONS = {
  customer_preference: 'رغبة الزبون',
  store_error: 'خطأ من المتجر',
  arrival_damage: 'تلف عند الوصول',
};

// A damaged unit keeps the reason it was classified with: an in-store damage reason, or the
// return reason of the visit that received it.
const DAMAGE_REASONS = {
  in_store_damage: 'تلف داخل الفرع',
  handling_damage: 'تلف أثناء المناولة',
  ...Object.fromEntries(REASONS),
};

// The server refuses a return of an order that was not delivered with a 422 on `order_status`
// (CustomerReturnService); a 422 on `order_number` means its saved amounts need review.
const NOT_DELIVERED = 'يمكن إرجاع الطلبات المسلّمة فقط';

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

function decisionLabel(decision) {
  return DECISIONS.find(([value]) => value === decision)?.[1] ?? decision;
}

function ReturnInvoice({ visit, items, dirty = false, savingKey, actualPaid, onActualPaid, onConfirm, onSave, onEdit, inputId }) {
  return (
    <div className={styles.invoice}>
      <div>
        <h3>تفاصيل الفاتورة · {toLatinNum(items.length)} وحدات مفحوصة</h3>
        <table className={styles.invoiceLines} aria-label="بنود فاتورة الإرجاع">
          <thead><tr><th scope="col">القطعة وقرار الفحص</th><th scope="col">قيمة الاسترداد</th></tr></thead>
          <tbody>{items.map((item) => (
            <tr key={unitKey(item.product_cart_id, item.unit_ordinal)}>
              <td><bdi>{item.name}</bdi>، القطعة {toLatinNum(item.unit_ordinal)}<br /><small>{decisionLabel(item.decision)} · {REASONS.find(([value]) => value === item.reason)?.[1] ?? item.reason} · <bdi>{item.note || 'لا توجد ملاحظات'}</bdi></small></td>
              <td>{formatCurrency(item.refundable_amount ?? 0)}</td>
            </tr>
          ))}</tbody>
        </table>
        {dirty ? <p>احفظ التغييرات لتحديث المبلغ المستحق.</p> : visit.preview_valid ? <p>المستحق المحسوب: {formatCurrency(visit.due_amount)}</p> : <p>تغيرت حالة إحدى القطع. عدّل الفحص قبل التأكيد.</p>}
        {dirty ? <Button icon={Check} loading={savingKey === 'draft'} disabled={savingKey !== ''} onClick={onSave}>حفظ التغييرات</Button> : null}
        <p>المبلغ الفارغ يعتمد المستحق المحسوب بعد استبعاد ما سُوّي سابقاً، والصفر يسجل الاستلام بلا صرف.</p>
      </div>
      <form className={styles.confirmForm} onSubmit={(event) => { event.preventDefault(); onConfirm(); }}>
        <h3>المبلغ المحسوب من الفاتورة</h3>
        <strong>{visit.preview_valid && !dirty ? formatCurrency(visit.due_amount) : 'راجع الفحص أولاً'}</strong>
        <label htmlFor={inputId}>المبلغ المدفوع فعلياً</label>
        <input id={inputId} type="number" min="0" step="0.01" value={actualPaid} onChange={(event) => onActualPaid(event.target.value)} placeholder="اتركه فارغاً لحساب الفاتورة" />
        <Button type="submit" icon={Check} loading={savingKey === `confirm-${visit.id}`} disabled={savingKey !== '' || dirty || !visit.preview_valid}>تأكيد الاستلام والصرف</Button>
        {onEdit ? <Button type="button" variant="outline" loading={savingKey === 'edit-draft'} disabled={savingKey !== ''} onClick={onEdit}>تعديل الفحص</Button> : null}
      </form>
    </div>
  );
}

export default function ReturnsPage() {
  const { request } = useStoreManager();
  const [orderNumber, setOrderNumber] = useState('');
  const [order, setOrder] = useState(null);
  const [selectedUnits, setSelectedUnits] = useState({});
  const [drafts, setDrafts] = useState([]);
  const [damagedItems, setDamagedItems] = useState([]);
  const [products, setProducts] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSearching, setIsSearching] = useState(false);
  const [savingKey, setSavingKey] = useState('');
  const { showToast } = useToast();
  const [error, setError] = useState('');
  // Why the entered order number cannot be opened: a field error, under «رقم الطلب» (#243, 17.3 and Q52).
  const [orderNumberError, setOrderNumberError] = useState('');
  const [notice, setNotice] = useState('');
  const [currentVisit, setCurrentVisit] = useState(null);
  const [draftDirty, setDraftDirty] = useState(false);
  const [actualPaid, setActualPaid] = useState('');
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
    Promise.all([request('returnVisits'), request('damagedInventory'), request('products')])
      .then(([draftData, damageData, productData]) => {
        if (!active) return;
        setDrafts(draftData?.drafts ?? []);
        setDamagedItems(damageData?.items ?? []);
        setProducts(productData?.products ?? []);
      })
      .catch((loadError) => {
        if (!active) return;
        console.error('ReturnsPage.load: failed to retrieve branch returns and damaged stock', {
          status: loadError?.status,
          message: loadError?.message,
        });
        setError('تعذّر تحميل الإرجاعات والمخزون التالف. أعد المحاولة.');
      })
      .finally(() => { if (active) setIsLoading(false); });
    return () => { active = false; };
  }, [request]);

  const requestItemsByUnit = useMemo(() => new Map(
    (order?.return_request?.items ?? []).map((item) => [unitKey(item.product_cart_id, item.unit_ordinal), item]),
  ), [order?.return_request?.items]);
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
      ...(value.fulfills_visit_item_id && ['accepted_sellable', 'accepted_damaged'].includes(value.decision) ? { fulfills_visit_item_id: value.fulfills_visit_item_id } : {}),
      ...(value.return_request_item_id ? { return_request_item_id: value.return_request_item_id } : {}),
    });
  }

  async function lookup(event) {
    event.preventDefault();
    const number = orderNumber.trim();
    if (!number) return;
    setIsSearching(true);
    setError('');
    setOrderNumberError('');
    setNotice('');
    setCurrentVisit(null);
    try {
      const result = await request('lookupReturnOrder', number);
      const loadedOrder = result?.order;
      if (!loadedOrder) throw new Error('لم نعثر على طلب بهذا الرقم. راجع الرقم وحاول مرة أخرى.');
      setOrder(loadedOrder);
      setSelectedUnits({});
    } catch (lookupError) {
      setOrder(null);
      console.error('ReturnsPage.lookup: failed to open the order', { status: lookupError?.status });
      setOrderNumberError(apiErrorMessage(lookupError, {
        lang: 'ar',
        byField: { order_status: NOT_DELIVERED, order_number: 'لا يمكن إرجاع هذا الطلب من هنا لأن مبالغ الشراء المحفوظة تحتاج مراجعة.' },
        byStatus: { 404: 'لم نعثر على طلب بهذا الرقم. راجع الرقم وحاول مرة أخرى.' },
        fallback: 'تعذّر فتح الطلب. راجع الرقم وحاول مرة أخرى.',
      }));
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
        return_request_item_id: requestItem && ['requested', 'promised'].includes(requestItem.status) ? requestItem.id : null,
      },
    }));
  }

  function updateUnit(key, change) {
    setDraftDirty(true);
    setSelectedUnits((current) => ({ ...current, [key]: { ...current[key], ...change } }));
  }

  function toggleAllUnits() {
    const available = order.items.flatMap((line) => line.units
      .filter((unit) => unit.available_for_return || unit.open_promise_item_id)
      .map((unit) => ({ line, unit })));
    const select = available.some(({ line, unit }) => !selectedUnits[unitKey(line.product_cart_id, unit.unit_ordinal)]?.selected);
    available.forEach(({ line, unit }) => toggleUnit(line, unit, select));
  }

  async function saveDraft() {
    if (!order) return;
    const items = selectedItems;
    if (!items.length) {
      setError('اختر القطع التي أحضرها الزبون للفحص.');
      return;
    }
    if (items.some((item) => !DECISIONS.some(([decision]) => decision === item.decision))) {
      setError('أكمل قرار الفحص وحالة القطعة المقبولة قبل حفظ المسودة.');
      return;
    }

    setSavingKey('draft');
    setError('');
    setNotice('');
    try {
      const result = currentVisit
        ? await request('updateReturnVisit', currentVisit.id, { items, preview_fingerprint: currentVisit.preview_fingerprint })
        : await request('createReturnVisit', {
          order_number: order.order_number,
          ...(order.return_request?.status === 'open' ? { return_request_id: order.return_request.id } : {}),
          items,
        });
      setCurrentVisit(result?.visit ?? null);
      setDraftDirty(false);
      setActualPaid('');
      setNotice('حُفظت مسودة الفحص. لم يتغير المخزون أو رصيد الخزينة.');
      await refreshOperations();
    } catch (saveError) {
      console.error('ReturnsPage.saveDraft: failed to save the draft', { visitId: currentVisit?.id, status: saveError?.status });
      if (saveError?.status === 409) await refreshOperations();
      // A refused save is an operation error: the app's toast (#243, owner decisions 17.3 and Q52).
      showToast({
        type: 'error',
        message: saveError?.status === 409
          ? 'تغيّرت الفاتورة. افتح المسودة المحدثة وراجع القطع مجدداً.'
          : saveError?.status === 422 && saveError?.body?.errors?.order_status
            ? NOT_DELIVERED
            : 'تعذّر حفظ المسودة. راجع القطع المحددة وحاول مرة أخرى.',
      });
    } finally {
      setSavingKey('');
    }
  }

  async function confirmVisit(visit = currentVisit) {
    if (!visit) return;
    setSavingKey(`confirm-${visit.id}`);
    setError('');
    setNotice('');
    const payment = actualPaid.trim();
    const payload = { ...(payment === '' ? {} : { actual_paid: payment }), preview_fingerprint: visit.preview_fingerprint };
    try {
      const result = await request('confirmReturnVisit', visit.id, payload);
      const confirmed = result?.visit;
      setCurrentVisit(confirmed ?? visit);
      setNotice(`تم تأكيد الإرجاع. المبلغ المدفوع فعلياً: ${formatCurrency(confirmed?.actual_paid ?? 0)}.`);
      if (order) {
        const refreshed = await request('lookupReturnOrder', order.order_number);
        setOrder(refreshed?.order ?? order);
      }
      await refreshOperations();
    } catch (confirmError) {
      if (confirmError?.status === 409) await refreshOperations();
      setError(confirmError?.status === 409
        ? 'تغيّرت الفاتورة أو لا يكفي رصيد الخزينة. افتح المسودة المحدثة وراجع المبلغ.'
        : 'تعذّر تأكيد الإرجاع. راجع المبلغ والقطع وحاول مرة أخرى.');
    } finally {
      setSavingKey('');
    }
  }

  async function editDraft(visit) {
    setSavingKey('edit-draft');
    setError('');
    try {
      const result = await request('lookupReturnOrder', visit.order_number);
      setOrder(result.order);
      setCurrentVisit(visit);
      setDraftDirty(false);
      const orderItemsByKey = indexOrderItems(result.order.items);
      setSelectedUnits(Object.fromEntries(visit.items.map((item) => [unitKey(item.product_cart_id, item.unit_ordinal), {
        selected: true,
        decision: item.decision,
        reason: item.reason,
        note: item.note ?? '',
        fulfills_visit_item_id: item.fulfills_visit_item_id ?? orderItemsByKey.unitsByKey.get(unitKey(item.product_cart_id, item.unit_ordinal))?.open_promise_item_id ?? null,
        return_request_item_id: item.return_request_item_id,
      }])));
    } catch (editError) {
      console.error('ReturnsPage.editDraft: failed to retrieve order', { visitId: visit.id, status: editError?.status, message: editError?.message });
      setError('تعذّر فتح الفحص للتعديل. حدّث الطلب وحاول مرة أخرى.');
    } finally {
      setSavingKey('');
    }
  }

  async function deleteDraft() {
    const visit = draftToDelete;
    if (!visit) return;
    setSavingKey(`delete-${visit.id}`);
    setError('');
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
      setNotice('حُذفت مسودة الإرجاع. لم يتغير المخزون أو رصيد الخزينة.');
      await refreshOperations();
    } catch (deleteError) {
      console.error('ReturnsPage.deleteDraft: failed to delete the draft', { visitId: visit.id, status: deleteError?.status });
      setDraftToDelete(null);
      if (deleteError?.status === 404 || deleteError?.status === 409) await refreshOperations().catch(() => {});
      // A failed delete is an operation error: the app's toast (#243, owner decisions 17.3 and Q52).
      showToast({
        type: 'error',
        message: deleteError?.status === 409
          ? 'تأكدت هذه الزيارة ولم تعد مسودة، فلا يمكن حذفها.'
          : deleteError?.status === 404
            ? 'لم تعد هذه المسودة موجودة. حُدّثت القائمة.'
            : 'تعذّر حذف المسودة. حاول مرة أخرى.',
      });
    } finally {
      setSavingKey('');
    }
  }

  async function classifyDamage(event) {
    event.preventDefault();
    setSavingKey('damage');
    setError('');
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
      setNotice('نُقلت القطع المتاحة إلى سجل التالف.');
      await refreshOperations();
    } catch (damageError) {
      setError(damageError?.status === 409
        ? 'الكمية المتاحة بعد الحجوزات لا تكفي لهذا التالف.'
        : 'تعذّر تسجيل التالف. راجع المنتج والكمية وحاول مرة أخرى.');
    } finally {
      setSavingKey('');
    }
  }

  async function receiveRepair(item) {
    setSavingKey(`repair-${item.id}`);
    setError('');
    setNotice('');
    try {
      await request('receiveDamagedRepair', item.id, { note: repairNotes[item.id]?.trim() || null });
      setNotice('سُجل الاستلام بعد الفحص وأضيفت قطعة واحدة إلى رصيد هذا الفرع.');
      await refreshOperations();
    } catch (repairError) {
      setError(repairError?.status === 409
        ? 'تغيّرت حالة القطعة. حدّث القائمة قبل إعادة المحاولة.'
        : 'تعذّر تسجيل الاستلام بعد الإصلاح. حاول مرة أخرى.');
    } finally {
      setSavingKey('');
    }
  }

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div className={styles.headerMark} aria-hidden="true"><RotateCcw size={24} /></div>
        <div>
          <h1>الإرجاعات والتالف</h1>
          <p>افحص كل قطعة على حدة، ثم أكد ما دفعه الفرع فعلياً بعد مراجعة الفاتورة والخزينة.</p>
        </div>
      </header>

      {error ? <p className={styles.alert} role="alert"><AlertTriangle size={18} />{error}</p> : null}
      {notice ? <p className={styles.notice} role="status"><Check size={18} />{notice}</p> : null}

      <section className={styles.workspace} aria-labelledby="return-lookup-heading">
        <div className={styles.sectionTitle}>
          <div><h2 id="return-lookup-heading">استلام إرجاع أونلاين</h2><p>يستطيع الفرع بدء الإرجاع مباشرة حتى من دون طلب مسبق.</p></div>
          {order ? <span className={styles.balance}>الخزينة الحالية · {formatCurrency(order.treasury_balance ?? 0)}</span> : null}
        </div>
        <form className={styles.searchForm} onSubmit={lookup}>
          <label htmlFor="return-order-number">رقم الطلب</label>
          <div className={styles.searchRow}>
            <input
              dir="ltr"
              id="return-order-number"
              value={orderNumber}
              onChange={(event) => { setOrderNumber(event.target.value); setOrderNumberError(''); }}
              placeholder="ORD-…"
              autoComplete="off"
              required
              aria-invalid={orderNumberError ? true : undefined}
              aria-describedby={orderNumberError ? 'return-order-number-error' : undefined}
            />
            <Button type="submit" icon={Search} loading={isSearching} disabled={isSearching}>فتح الطلب</Button>
          </div>
          {orderNumberError ? <p id="return-order-number-error" className={styles.fieldError} role="alert">{orderNumberError}</p> : null}
          <small>إذا لم يتذكر الزبون مرجع طلب الإرجاع، يمكن لمدير الأونلاين البحث برقم الطلب أو بيانات الحساب.</small>
        </form>

        {order?.return_request ? (
          <div className={styles.requestBanner}>
            <strong>طلب إرجاع مرتبط</strong>
            <span>المرجع <bdi>{order.return_request.reference_code}</bdi></span>
            <span>{toLatinNum(order.return_request.items.length)} قطع محددة من الزبون</span>
          </div>
        ) : null}

        {order ? (
          <>
            <div className={styles.inspectionLayout}>
            <div>
            <div className={styles.orderHeading}>
              <div><h3>قطع الطلب <bdi>{order.order_number}</bdi></h3>{order.status_label ? <span>· {order.status_label}</span> : null}</div>
              <Button size="sm" variant="outline" disabled={savingKey !== '' || currentVisit?.status === 'confirmed' || !order.items.some((line) => line.units.some((unit) => unit.available_for_return || unit.open_promise_item_id))} onClick={toggleAllUnits}>تحديد أو إلغاء تحديد الكل</Button>
              <span>الشحن الأصلي: {formatCurrency(order.shipping_fee ?? 0)} · يُرد مرة واحدة عند اكتمال إرجاع نقدي مؤهل</span>
            </div>

            <div className={styles.unitList} aria-label="وحدات الطلب للفحص">
              {order.items.map((line) => line.units.map((unit) => {
                const key = unitKey(line.product_cart_id, unit.unit_ordinal);
                const value = selectedUnits[key] ?? {};
                const requestItem = requestItemsByUnit.get(key);
                const blocked = !unit.available_for_return && !unit.open_promise_item_id;
                return (
                  <article className={styles.unit} key={key}>
                    <div className={styles.unitIntro}>
                      {line.snapshot.image ? <img src={line.snapshot.image} alt={line.snapshot.name ?? ''} /> : <div className={styles.imageFallback} aria-hidden="true"><PackageCheck size={22} /></div>}
                      <div className={styles.unitIdentity}>
                        <h3 dir={line.snapshot.name ? 'auto' : undefined}>{line.snapshot.name || 'قطعة من الطلب'}</h3>
                        <p>القطعة {toLatinNum(unit.unit_ordinal)} · من لقطة الشراء المحفوظة</p>
                        <p>سعر الشراء {formatCurrency(unit.gross_unit_amount)} · قيمة الاسترداد {formatCurrency(unit.refundable_amount)}</p>
                        {requestItem ? <small>سبب الزبون: {REQUEST_REASONS[requestItem.reason] ?? requestItem.reason} · {requestItem.status === 'promised' ? 'موعد إحضار لاحق' : 'طلب اختياري'}</small> : null}
                        {unit.open_promise_item_id ? <small className={styles.promiseNote}>هذه قطعة موعودة. اربط الفحص الحالي بالوعد المفتوح.</small> : null}
                      </div>
                    </div>
                    <label className={styles.inspectToggle}>
                      <input
                        type="checkbox"
                        aria-label={`فحص القطعة ${unit.unit_ordinal}: ${line.snapshot.name}`}
                        checked={Boolean(value.selected)}
                        disabled={(blocked && !value.selected) || currentVisit?.status === 'confirmed' || savingKey !== ''}
                        onChange={(event) => toggleUnit(line, unit, event.target.checked)}
                      />
                      <span>{blocked ? 'استُلمت هذه القطعة سابقاً' : 'القطعة حاضرة للفحص'}</span>
                    </label>
                    {value.selected ? (
                      <div className={styles.inspectionFields}>
                        <fieldset className={styles.choices} disabled={savingKey !== '' || currentVisit?.status === 'confirmed'}>
                          <legend>قرار الفحص</legend>
                          {[['accepted', 'قبول الإرجاع'], ['rejected', 'رفض الإرجاع'], ['promised', 'وعد بإحضارها لاحقاً']].map(([decision, label]) => (
                            <label key={decision}><input type="radio" name={`decision-${key}`} aria-label={`${label}: ${line.snapshot.name}، القطعة ${unit.unit_ordinal}`} checked={decision === 'accepted' ? ['accepted', 'accepted_sellable', 'accepted_damaged'].includes(value.decision) : value.decision === decision} disabled={blocked && decision !== 'rejected'} onChange={() => updateUnit(key, { decision })} />{label}</label>
                          ))}
                        </fieldset>
                        {['accepted', 'accepted_sellable', 'accepted_damaged'].includes(value.decision) ? (
                          <fieldset className={styles.choices} disabled={savingKey !== '' || currentVisit?.status === 'confirmed'}>
                            <legend>حالة القطعة المقبولة</legend>
                            {[["accepted_sellable", 'سليمة'], ['accepted_damaged', 'تالفة']].map(([decision, label]) => (
                              <label key={decision}><input type="radio" name={`condition-${key}`} aria-label={`${label}: ${line.snapshot.name}، القطعة ${unit.unit_ordinal}`} checked={value.decision === decision} disabled={blocked} onChange={() => updateUnit(key, { decision })} />{label}</label>
                            ))}
                          </fieldset>
                        ) : null}
                        <label>
                          سبب الإرجاع
                          <select
                            aria-label={`سبب الوحدة ${unit.unit_ordinal}: ${line.snapshot.name}`}
                            value={value.reason ?? 'customer_preference'}
                            disabled={savingKey !== '' || currentVisit?.status === 'confirmed'}
                            onChange={(event) => updateUnit(key, { reason: event.target.value })}
                          >
                            {REASONS.map(([reason, label]) => <option value={reason} key={reason}>{label}</option>)}
                          </select>
                        </label>
                        <label className={styles.noteField}>
                          ملاحظة الفحص
                          <textarea
                            dir="auto"
                            aria-label={`ملاحظة الوحدة ${unit.unit_ordinal}: ${line.snapshot.name}`}
                            rows={2}
                            maxLength={1000}
                            value={value.note ?? ''}
                            disabled={savingKey !== '' || currentVisit?.status === 'confirmed'}
                            onChange={(event) => updateUnit(key, { note: event.target.value })}
                          />
                        </label>
                        {value.fulfills_visit_item_id ? <input type="hidden" value={value.fulfills_visit_item_id} readOnly aria-label={`معرّف الوعد للقطعة ${unit.unit_ordinal}`} /> : null}
                      </div>
                    ) : null}
                  </article>
                );
              }))}
            </div>
            </div>
            <aside id="return-summary" className={styles.summary} aria-labelledby="return-summary-heading">
              <h3 id="return-summary-heading">ملخّص الاستلام</h3>
              <div className={styles.summaryCount}><span>القطع المحددة</span><strong>{toLatinNum(selectedItems.length)}</strong></div>
              {selectedItems.length ? <ul>{selectedItems.map((item) => {
                const line = orderItemsByKey.linesByProductCartId.get(item.product_cart_id);
                return <li key={unitKey(item.product_cart_id, item.unit_ordinal)}><strong><bdi>{line?.snapshot.name}</bdi>، القطعة {toLatinNum(item.unit_ordinal)}</strong><span>{item.decision === 'accepted' ? 'اختر حالة القطعة' : decisionLabel(item.decision) || 'اختر قرار الفحص'}</span></li>;
              })}</ul> : <p>اختر قطعة أو أكثر من الطلب للفحص.</p>}
              {!currentVisit ? <Button icon={Check} loading={savingKey === 'draft'} disabled={savingKey !== '' || !selectedItems.length || selectedItems.some((item) => !DECISIONS.some(([decision]) => decision === item.decision))} onClick={saveDraft}>حفظ مسودة الفحص</Button> : null}
              <small>لا تتغير الأرصدة حتى تأكيد الاستلام والصرف.</small>
            </aside>
            </div>
            {!currentVisit && selectedItems.length ? <nav className={styles.mobileReview} aria-label="مراجعة الاختيارات"><span>{toLatinNum(selectedItems.length)} قطع مختارة</span><a href="#return-summary">مراجعة الاختيارات</a></nav> : null}

            {!currentVisit || currentVisit.status !== 'confirmed' ? (
              <div className={styles.returnActions}>
                {!currentVisit ? (
                  <>
                    <p>المسودة تحفظ قرارات الفحص فقط، ولا تغير المخزون أو الخزينة.</p>
                  </>
                ) : (
                  <ReturnInvoice visit={currentVisit} items={selectedItems.map((item) => {
                    const line = orderItemsByKey.linesByProductCartId.get(item.product_cart_id);
                    const unit = orderItemsByKey.unitsByKey.get(unitKey(item.product_cart_id, item.unit_ordinal));
                    return { ...item, name: line?.snapshot.name, refundable_amount: unit?.refundable_amount };
                  })} dirty={draftDirty} savingKey={savingKey} actualPaid={actualPaid} onActualPaid={setActualPaid} onConfirm={confirmVisit} onSave={saveDraft} inputId="return-actual-paid" />
                )}
              </div>
            ) : (
              <p className={styles.confirmed} role="status">تم تأكيد الإرجاع · المدفوع فعلياً {formatCurrency(currentVisit.actual_paid)}</p>
            )}
          </>
        ) : null}
      </section>

      {drafts.length ? (
        <section className={styles.drafts} aria-labelledby="drafts-heading">
          <div className={styles.sectionTitle}><div><h2 id="drafts-heading">مسودات بانتظار التأكيد</h2><p>يمكن استكمال الفاتورة هنا بعد حفظ المسودة.</p></div><span>{toLatinNum(drafts.length)}</span></div>
          {drafts.map((draft) => (
            <article className={styles.draftRow} key={draft.id}>
              <div><strong dir="ltr">{draft.order_number}</strong><span>{toLatinNum(draft.items.length)} وحدات · {formatDate(draft.created_at)}</span></div>
              <div className={styles.draftActions}>
                <Button size="sm" variant="outline" disabled={savingKey !== ''} onClick={() => { setOrder(null); setCurrentVisit(draft); setActualPaid(''); }}>فتح الفاتورة</Button>
                <Button size="sm" variant="ghost" icon={Trash2} disabled={savingKey !== ''} onClick={() => setDraftToDelete(draft)}>حذف المسودة</Button>
              </div>
            </article>
          ))}
          {currentVisit?.status === 'draft' && !order ? (
            <ReturnInvoice visit={currentVisit} items={currentVisit.items.map((item) => ({ ...item, name: item.snapshot.name }))} savingKey={savingKey} actualPaid={actualPaid} onActualPaid={setActualPaid} onConfirm={confirmVisit} onEdit={() => editDraft(currentVisit)} inputId="draft-actual-paid" />
          ) : null}
        </section>
      ) : null}

      <section className={styles.damageWorkspace} aria-labelledby="damaged-inventory-heading">
        <div className={styles.sectionTitle}>
          <div><h2 id="damaged-inventory-heading">سجل التالف المشترك</h2><p>تظهر هوية من صنّف القطعة والفرع الحالي. لا تدخل القطع التالفة في المتاح للبيع.</p></div>
          <ShieldAlert size={21} aria-hidden="true" />
        </div>

        <form className={styles.damageForm} onSubmit={classifyDamage}>
          <h3>تسجيل تلف داخل الفرع</h3>
          <label htmlFor="damage-product">المنتج</label>
          <select id="damage-product" value={productId} onChange={(event) => setProductId(event.target.value)} required>
            <option value="">اختر منتجاً</option>
            {products.map((product) => <option dir="auto" value={product.id} key={product.id}>{product.name}</option>)}
          </select>
          <div className={styles.damageFormFields}>
            <label>الكمية المتضررة<input type="number" min="1" max="100" value={damageQuantity} onChange={(event) => setDamageQuantity(event.target.value)} required /></label>
            <label>سبب التلف<select value={damageReason} onChange={(event) => setDamageReason(event.target.value)}><option value="in_store_damage">تلف داخل الفرع</option><option value="handling_damage">تلف أثناء المناولة</option><option value="other">سبب آخر</option></select></label>
          </div>
          <label htmlFor="damage-note">ملاحظة اختيارية<textarea dir="auto" id="damage-note" rows={2} maxLength={1000} value={damageNote} onChange={(event) => setDamageNote(event.target.value)} /></label>
          <small>تُخصم الكمية من المتاح بعد الحجوزات، ولا يمكن تصنيف القطع المحجوزة كتالف.</small>
          <Button type="submit" icon={ShieldAlert} loading={savingKey === 'damage'} disabled={savingKey !== '' || !productId}>تسجيل التالف وخصمه</Button>
        </form>

        {isLoading ? <p className={styles.loading} role="status">جارٍ تحميل سجل التالف...</p> : null}
        {!isLoading && damagedItems.length === 0 ? <EmptyState icon={PackageCheck} title="لا توجد قطع تالفة مسجلة" description="ستظهر هنا القطع المصنفة داخل أي فرع أو المستلمة كتالف من طلب مرتجع." /> : null}
        {damagedItems.length ? (
          <div className={styles.damagedList}>
            {damagedItems.map((item) => (
              <article className={styles.damagedItem} key={item.id}>
                {item.product_image ? <img src={item.product_image} alt={item.product_name} /> : <div className={styles.imageFallback} aria-hidden="true"><AlertTriangle size={20} /></div>}
                <div className={styles.damagedDetails}>
                  <h3 dir="auto">{item.product_name}</h3>
                  <p>{DAMAGE_REASONS[item.classification_reason] ?? 'سبب غير محدد'} · {item.status === 'damaged' ? 'بانتظار الإصلاح والفحص' : 'عادت إلى المخزون السليم'}</p>
                  <dl>
                    <div><dt>صنّفها</dt><dd dir={item.classified_by?.name ? 'auto' : undefined}>{item.classified_by?.name ?? 'غير معروف'}</dd></div>
                    <div><dt>فرع التصنيف</dt><dd dir={item.classified_store?.name ? 'auto' : undefined}>{item.classified_store?.name ?? 'غير معروف'}</dd></div>
                    <div><dt>الموقع الحالي</dt><dd dir={item.current_store?.name ? 'auto' : undefined}>{item.current_store?.name ?? 'غير معروف'}</dd></div>
                    {item.repair_received_by ? <div><dt>استلمها بعد الإصلاح</dt><dd><bdi>{item.repair_received_by.name}</bdi> · <bdi>{item.repair_received_store?.name}</bdi></dd></div> : null}
                  </dl>
                  {item.status === 'damaged' ? (
                    <div className={styles.repairAction}>
                      <label>
                        ملاحظة فحص الإصلاح
                        <input dir="auto" value={repairNotes[item.id] ?? ''} onChange={(event) => setRepairNotes((current) => ({ ...current, [item.id]: event.target.value }))} maxLength={1000} />
                      </label>
                      <Button size="sm" loading={savingKey === `repair-${item.id}`} disabled={savingKey !== ''} onClick={() => receiveRepair(item)}>استلام بعد الإصلاح</Button>
                    </div>
                  ) : <small>أضيفت إلى رصيد <bdi>{item.repair_received_store?.name ?? item.current_store?.name ?? 'الفرع المستلم'}</bdi> · {formatDate(item.released_to_stock_at)}</small>}
                </div>
              </article>
            ))}
          </div>
        ) : null}
      </section>

      <ConfirmModal
        isOpen={Boolean(draftToDelete)}
        onClose={() => { if (!savingKey) setDraftToDelete(null); }}
        onConfirm={deleteDraft}
        title="حذف مسودة الإرجاع"
        message={draftToDelete ? `ستُحذف مسودة فحص الطلب ${draftToDelete.order_number} وقراراتها. لا يتغير المخزون أو الخزينة، ويمكن فحص القطع من جديد.` : ''}
        confirmLabel="حذف المسودة"
        cancelLabel="تراجع"
        loading={Boolean(draftToDelete) && savingKey === `delete-${draftToDelete.id}`}
      />
    </div>
  );
}

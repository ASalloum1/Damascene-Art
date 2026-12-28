import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { Trash2 } from 'lucide-react';
import { apiErrorMessage } from '../../../shared/apiErrorMessages.mjs';
import { countWords } from '../../../shared/countWords.mjs';
import { storeDisplayName } from '../../../shared/storeDisplayName.mjs';
import { useDesk } from '../../../shared/staff-orders/deskContext.js';
import Desk, { Resource } from '../../../shared/staff-orders/Desk.jsx';
import { Parcels } from '../../../shared/staff-orders/Parcels.jsx';
import Tabs from '../../../shared/ui/Tabs.jsx';
import ProductsFailure from '../components/ProductsFailure.jsx';
import Button from '../components/ui/Button.jsx';
import ConfirmModal from '../components/ui/ConfirmModal.jsx';
import { useToast } from '../components/ui/toastContext.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useStoreManager, useStoreResource } from '../context/StoreManagerContext.jsx';
import { formatCurrency, formatDate } from '../utils/formatters.js';
import { matchingSales, readNumber } from '../utils/returnNumber.mjs';
import DamageDialog from './returns/DamageDialog.jsx';
import DamageRegister from './returns/DamageRegister.jsx';
import Drafts from './returns/Drafts.jsx';
import PosReturnReceipt from './returns/PosReturnReceipt.jsx';
import RecentSales from './returns/RecentSales.jsx';
import Refund from './returns/Refund.jsx';
import ReturnReceipt from './returns/ReturnReceipt.jsx';
import ReturnSearch from './returns/ReturnSearch.jsx';
import { returnDone } from './returns/returnDone.js';
import { expiredOrderMessage, visitItem } from './returnVisit.js';
import useRefusedParcels from './useRefusedParcels.js';
import styles from './ReturnsPage.module.css';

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

  return {
    DECISIONS,
    REASONS,
    REQUEST_REASONS,
    DAMAGE_REASONS,
    NOT_DELIVERED,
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
        // The server keeps that a piece was rejected, not in which condition: the decision stands without it.
        kept: item.decision === 'rejected',
        amount: (item.refund_amount ?? item.refundable_amount).toFixed(2),
        selected: true,
        condition,
        choice: item.decision === 'promised' ? '' : item.decision === 'rejected' ? 'reject' : 'accept',
      }];
    }),
  );
}

const NOTHING_OPEN = { receipt: null, invoice: null, posDraft: null };
const openedIn = (query) => JSON.stringify([query.receipt ?? null, query.invoice ?? null, query.posDraft ?? null]);

export default function ReturnsPage({ navigationOptions: query, onFilterChange, draftGuard }) {
  const { showToast } = useToast();
  // The page starts anew for another record in the address, but not for the one it opened itself and only wrote there.
  const address = openedIn(query);
  // `left` counts how often Back took away what was open.
  const [visit, setVisit] = useState({ address, written: address, id: 0, left: 0 });
  if (visit.address !== address) {
    const own = visit.written === address;
    const back = !own && address === openedIn(NOTHING_OPEN);
    setVisit({ address, written: address, id: own || back ? visit.id : visit.id + 1, left: visit.left + (back ? 1 : 0) });
  }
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
      <BranchReturns key={visit.id} catalog={catalog} left={visit.left} write={(record) => {
        const next = { ...NOTHING_OPEN, ...record };
        setVisit((current) => ({ ...current, written: openedIn(next) }));
        onFilterChange(next);
      }} />
    </Desk>
  );
}

const SECTIONS = ['receipt', 'parcels', 'drafts', 'damage'];

/**
 * @param {(record: { receipt?: string }) => void} write — keeps in the address what is open, as a step that Back undoes
 * @param {number} left — goes up when Back took away what was open
 */
function BranchReturns({ catalog, write, left }) {
  const { t, english, query, change, confirmDiscard, showToast, products = [] } = useDesk();
  const { user } = useAuth();
  const { DECISIONS, REASONS, REQUEST_REASONS, DAMAGE_REASONS, NOT_DELIVERED, windowEnded, lookupFailure } = returnLabels(t);
  const section = SECTIONS.includes(query.section) ? query.section : query.open ? 'parcels' : 'receipt';
  const refused = useRefusedParcels();
  const incoming = refused.parcels.filter((parcel) => !parcel.received_at).length;
  const recent = useStoreResource('recentSales');
  const sales = recent.data ?? [];
  const recentList = useRef(null);
  const [loadError, setLoadError] = useState(false);
  const [reload, setReload] = useState(0);
  const { request } = useStoreManager();
  // What stands in the search: the typed text, or the number of what is open.
  const [arrival] = useState(query);
  const [typed, setTyped] = useState(query.receipt || '');
  // The opened in-store sale, `{ sale, draft, scanned, key }`, or the opened online order. Never both.
  const [opened, setOpened] = useState(null);
  const [saleDirty, setSaleDirty] = useState(false);
  const [saleFailure, setSaleFailure] = useState(null);
  const [reviewing, setReviewing] = useState(false);
  const onPage = useRef(false);
  useEffect(() => {
    onPage.current = true;
    return () => { onPage.current = false; };
  }, []);
  const counter = useRef(null);
  const [order, setOrder] = useState(null);
  const [selectedUnits, setSelectedUnits] = useState({});
  const [drafts, setDrafts] = useState([]);
  const [damagedItems, setDamagedItems] = useState([]);

  const [isLoading, setIsLoading] = useState(true);
  const [isSearching, setIsSearching] = useState(false);
  const [savingKey, setSavingKey] = useState('');
  const setError = (message) => showToast({ type: 'error', message });
  // Why the entered order number cannot be opened: a field error under the search (#243, 17.3 and Q52).
  const [orderNumberError, setOrderNumberError] = useState(null);
  const [currentVisit, setCurrentVisit] = useState(null);
  // The order could not reopen after a confirmed visit (#297: it became «مرتجع»); the payout window
  // stays open on the confirmed visit, and the order closes when the manager closes it.
  const reopenFailure = useRef(null);
  const [draftDirty, setDraftDirty] = useState(false);
  const [recording, setRecording] = useState(false);
  const [repairNotes, setRepairNotes] = useState({});
  const [draftToDelete, setDraftToDelete] = useState(null);
  const [repairElsewhere, setRepairElsewhere] = useState(null);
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
  const edited = inspectionEdited || saleDirty || Object.values(repairNotes).some(Boolean)
    || Object.keys(refundChanges).length > 0;

  const refreshOperations = useCallback(async () => {
    const [draftData, damageData, returns] = await Promise.all([request('returnVisits'), request('damagedInventory'), request('posReturns')]);
    setDrafts([...(draftData?.drafts ?? []), ...returns]);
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

  const named = Boolean(query.receipt || query.invoice || query.posDraft);
  const rejectLookup = useEffectEvent((number, error, expiredOn) => {
    if (!named) return;
    setTyped(number);
    closeOrder(error, expiredOn, number);
  });
  // What the address asked for has arrived. Back may have taken it out of the address on the way.
  const showArrival = useEffectEvent((found, saleFound) => {
    if (!named) return;
    if (saleFound) {
      setTyped(saleFound.failure?.number ?? saleFound.sale.sale_number);
      setSaleFailure(saleFound.failure ?? null);
      if (saleFound.sale) setOpened(saleFound);
    }
    if (found) showOrder(found.order, found.visit);
  });

  // Back from an opened purchase leads to the recent sales. A number the page itself took out of the address keeps its reason.
  const leaveRecord = useEffectEvent(() => {
    // Words typed for the list stay; the number of a purchase that is open, or was still on its way, goes.
    if (named || !opened && !order && !saleFailure && !orderNumberError && typed !== arrival.receipt) return;
    closeAll();
    setTyped('');
  });
  useEffect(() => { if (left) leaveRecord(); }, [left]);

  useEffect(() => {
    let active = true;
    const visits = request('returnVisits');
    const saleReturns = request('posReturns');
    // A draft or the till names an in-store sale.
    async function openSale() {
      const linked = arrival.posDraft ? undefined : readNumber(arrival.receipt ?? '')?.sale;
      const draft = arrival.posDraft || linked
        ? (await saleReturns).find((row) => (linked ? row.sale_number === linked : String(row.id) === arrival.posDraft)) : undefined;
      const number = draft?.sale_number ?? linked;
      if (!number) return null;
      try {
        return { sale: await request('returnSale', number), draft };
      } catch (error) {
        return { failure: { number, draft, error } };
      }
    }
    async function openOrder() {
      // The draft identifies the order. A direct receipt link can load alongside both lists.
      const linked = readNumber(arrival.receipt ?? '');
      const wanted = linked?.sale ? null : linked?.order ?? arrival.receipt;
      const visit = arrival.invoice || wanted
        ? (await visits).drafts?.find((draft) => (arrival.invoice ? String(draft.id) === arrival.invoice : draft.order_number === wanted))
        : null;
      const number = visit?.order_number ?? wanted;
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
    Promise.all([visits, request('damagedInventory'), saleReturns, openOrder(), openSale()])
      .then(([draftData, damageData, returns, initial, initialSale]) => {
        if (!active) return;
        setDrafts([...(draftData?.drafts ?? []), ...returns]);
        setDamagedItems(damageData?.items ?? []);
        showArrival(initial, initialSale);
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
  }, [request, arrival, reload]);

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

  function closeAll() {
    setOrder(null);
    setOpened(null);
    setSaleDirty(false);
    setSaleFailure(null);
    setOrderNumberError(null);
    setDraftDirty(false);
    setCurrentVisit(null);
    setSelectedUnits({});
    reopenFailure.current = null;
  }

  // A rejected lookup closes the order it replaces, so no stale units stay selectable, and says why.
  function closeOrder(lookupError, expiredOn, number) {
    closeAll();
    setOrderNumberError({ error: lookupError, expiredOn, number });
  }

  /** Shows an order, with the decisions of its saved draft when it has one. */
  function showOrder(found, visit) {
    setOrder(found);
    setTyped(found.order_number);
    if (!visit) return;
    setCurrentVisit(visit);
    setSelectedUnits(restoreSelection(visit));
    // The pieces come first. Only a draft whose pieces changed since opens on the window that says so.
    setDraftDirty(visit.preview_valid);
  }

  // The marks of unsaved text are gone before the address changes, so nobody is asked a second time.
  function put(change, record) {
    if (!onPage.current) return; // the answer came after somebody left for another page
    flushSync(change);
    write(record);
  }

  const mayLeave = async () => !(inspectionEdited || saleDirty) || await confirmDiscard();

  /** Opens an invoice or an order, and goes on with its draft. `scanned` is the product whose scan found the sale. */
  async function openNumber(number, { draft, scanned } = {}) {
    if (!await mayLeave()) return;
    setTyped(number.sale ?? number.order);
    setOrderNumberError(null);
    setSaleFailure(null);
    setIsSearching(true);
    try {
      if (number.sale) {
        const sale = await request('returnSale', number.sale);
        const saved = draft ?? drafts.find((row) => row.sale_number === sale.sale_number);
        put(() => {
          closeAll();
          setOpened({ sale, draft: saved, scanned, key: Date.now() });
          setTyped(sale.sale_number);
        }, { receipt: sale.sale_number });
      } else {
        const { order: found } = await request('lookupReturnOrder', number.order);
        const saved = drafts.find((row) => row.order_number === found.order_number);
        // A different piece on this order may have a promise that still permits lookup.
        const expiredOn = found.return_window?.open === false && saved?.return_expired_on;
        put(() => {
          if (expiredOn) {
            closeOrder(null, expiredOn, found.order_number);
          } else {
            closeAll();
            showOrder(found, saved);
          }
        }, expiredOn ? {} : { receipt: found.order_number });
      }
    } catch (error) {
      console.error('ReturnsPage.openNumber: failed to open the purchase', { status: error?.status });
      put(() => {
        closeOrder(error, null, number.order);
        if (number.sale) {
          setOrderNumberError(null);
          setSaleFailure({ number: number.sale, draft, error });
        }
      }, {});
    } finally {
      setIsSearching(false);
    }
  }

  /** Back to the recent sales, with nothing open. */
  async function showRecent(words = '') {
    if (!await mayLeave()) return false;
    put(() => {
      closeAll();
      setTyped(words);
    }, {});
    return true;
  }

  function openWords() {
    const found = matchingSales(sales, typed);
    if (!found.length) return false;
    if (found.length === 1) openNumber({ sale: found[0].sale_number });
    else if (opened || order) showRecent(typed);
    else recentList.current?.querySelector('button')?.focus();
    return true;
  }

  /** A scanned piece: it is ticked in what is open, or it finds the sale it came from. */
  function takeProduct(code) {
    const product = products.find((row) => row.qr_code?.toUpperCase() === code);
    const say = (message) => showToast({ type: 'warning', message });
    if (!product) {
      say(t(`الرمز \u2068${code}\u2069 ليس لمنتج من منتجاتنا.`, `The code \u2068${code}\u2069 is not one of the store's products.`));
      return;
    }
    if (opened || order) {
      const taken = opened ? counter.current?.take(product.id) : takeOrdered(product.id);
      const number = opened?.sale.sale_number ?? order.order_number;
      // It says from which purchase: the next customer's piece may lie on the counter while the last receipt is still open.
      if (taken) showToast({ type: 'info', message: t(`اختيرت قطعة «${product.name}» من \u2068${number}\u2069.`, `One “${product.name}” selected from \u2068${number}\u2069.`) });
      else say(t(`لا قطعة أخرى من «${product.name}» لتُختار هنا.`, `There is no other “${product.name}” to select here.`));
      return;
    }
    const found = sales.filter((sale) => sale.items.some((item) => item.product_id === product.id && item.returned < item.quantity));
    if (found.length === 1) openNumber({ sale: found[0].sale_number }, { scanned: product.id });
    else if (found.length) setTyped(product.name);
    else say(t(`لم يُبع «${product.name}» في هذا الفرع خلال آخر 3 أيام.`, `“${product.name}” was not sold at this branch in the last 3 days.`));
  }

  function takeOrdered(productId) {
    const entry = units.find(({ line, value, complete, closed }) => line.snapshot.product_id === productId && !value.selected && !complete && !closed);
    if (!entry || locked) return false;
    toggleUnit(entry.line, entry.unit, true);
    return true;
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
      await refreshAfterSave('saveDraft');
      // The refund window opens when nothing is under way any more, so its first field can take the keyboard.
      setCurrentVisit(result?.visit ?? null);
      setDraftDirty(false);
      setRefundChanges({});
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

    try {
      if (visit.sale_number) await request('deletePosReturn', visit.id, visit.revision);
      else await request('deleteReturnVisit', visit.id);
      if (!visit.sale_number && currentVisit?.id === visit.id) {
        setCurrentVisit(null);
        setSelectedUnits({});
        setDraftDirty(false);
      }
      if (visit.sale_number) setOpened((current) => current?.draft?.id === visit.id ? { ...current, draft: undefined, scanned: undefined } : current);
      setDraftToDelete(null);
      showToast({ type: 'success', message: t('حُذفت مسودة الإرجاع. لم يتغير المخزون أو رصيد الخزينة.', 'Draft deleted. Stock and cash are unchanged.') });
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

  async function classifyDamage(damage) {
    setSavingKey('damage');
    try {
      await request('classifyDamagedInventory', damage);
      setRecording(false);
      showToast({ type: 'success', message: t('نُقلت القطع المتاحة إلى سجل التالف.', 'Pieces moved to damaged inventory.') });
      await refreshAfterSave('classifyDamage');
    } catch (damageError) {
      if (damageError?.status === 409) return 'unavailable';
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

    try {
      await request('receiveDamagedRepair', item.id, { note: repairNotes[item.id]?.trim() || null });
      setRepairNotes((current) => ({ ...current, [item.id]: '' }));
      showToast({ type: 'success', message: t('سُجل الاستلام بعد الفحص وأضيفت قطعة واحدة إلى رصيد هذا الفرع.', 'Inspected and received. One piece added to branch stock.') });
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
  const busy = Boolean(savingKey) || isSearching;

  // The sale is in the books. The address may still name it, and would open it again on a reload.
  function finishSale() {
    put(() => {
      closeAll();
      setTyped('');
    }, {});
    recent.refresh();
  }

  function closeRefund(changes) {
    // Closing after the payout ends this receipt; closing before it reopens the pieces.
    if (currentVisit.status === 'confirmed') {
      const failure = reopenFailure.current;
      showToast({ type: 'success', message: returnDone(t, formatCurrency, order.order_number, currentVisit.actual_paid) });
      put(() => {
        closeAll();
        if (failure) setOrderNumberError({ error: failure });
        else setTyped('');
      }, {});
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
  }

  // The number that did not open is still in the field, and the recent sales under it are the next thing to look at.
  const refusedNumber = Boolean(orderNumberError || saleFailure);
  const refusedParcel = orderNumberError?.error?.body?.errors?.order_status
    ? refused.parcels.find((parcel) => parcel.order_number === orderNumberError.number && (parcel.can_receive || parcel.received_at)) : undefined;
  const waiting = damagedItems.filter((item) => item.status === 'damaged').length;
  const words = (kind, count) => countWords(kind, count, english ? 'en' : 'ar');
  const tabs = [
    { id: 'receipt', label: t('استلام الإرجاع', 'Receive return') },
    {
      id: 'parcels', label: t('طرود المندوب', 'Courier parcels'), count: refused.loading || refused.error ? '—' : incoming, alert: incoming > 0,
      countLabel: incoming ? t(`${incoming} بانتظار الاستلام`, `${incoming} awaiting`) : undefined,
    },
    { id: 'drafts', label: t('المسودات', 'Drafts'), count: drafts.length, countLabel: words('draft', drafts.length) },
    { id: 'damage', label: t('التالف', 'Damage'), count: waiting, countLabel: words('piece', waiting) },
  ];

  const receipt = (
    <div className={styles.returning}>
      <ReturnSearch
        typed={typed}
        onType={(value) => { setTyped(value); setOrderNumberError(null); setSaleFailure(null); }}
        busy={busy}
        paused={reviewing || Boolean(order && currentVisit && !draftDirty)}
        error={refusedParcel ? (
          <>
            {t('رفض العميل هذا الطلب عند التسليم، وطرده في «طرود المندوب».', 'The customer refused this order at delivery. Its parcel is in “Courier parcels”.')}{' '}
            <button type="button" className={styles.lead} onClick={() => change({ section: 'parcels', open: String(refusedParcel.id) })}>{t('افتح الطرد', 'Open the parcel')}</button>
          </>
        ) : orderNumberError && lookupFailure(orderNumberError)}
        failure={saleFailure}
        onNumber={(number, draft) => openNumber(number, { draft })}
        onWords={openWords}
        onProduct={takeProduct}
        onRecent={opened || order ? () => showRecent() : undefined}
      />
      {opened ? (
        <PosReturnReceipt key={`${opened.sale.id}:${opened.key}`} ref={counter} opened={opened} onDraft={(draft) => setOpened((current) => current && { ...current, draft })} dirty={saleDirty} setDirty={setSaleDirty} setReviewing={setReviewing}
          refresh={refreshAfterSave} setSavingKey={setSavingKey} onDone={finishSale} />
      ) : order ? (
        <ReturnReceipt
          key={order.order_number}
          order={order}
          facts={(
            <>
              <span>{t('طلب مسلّم للعميل.', 'Order delivered to the customer.')}</span>
              {order.return_window?.open ? <span>{t('آخر يوم للإرجاع', 'Last day for a return')} <bdi dir="ltr">{formatDate(order.return_window.ends_on)}</bdi></span> : null}
              {order.return_request ? <span>{t('طلب إرجاع مرتبط', 'Linked return request')} <bdi dir="ltr">{order.return_request.reference_code}</bdi></span> : null}
            </>
          )}
          units={units}
          busy={savingKey === 'draft'}
          toggleAll={toggleAllUnits}
          toggle={toggleUnit}
          update={updateUnit}
          commit={saveDraft}
          requestReasons={REQUEST_REASONS}
          locked={locked}
          saved={currentVisit?.status === 'draft' && !inspectionEdited}
        >
          {currentVisit && !draftDirty ? (
            <Refund
              key={currentVisit.id}
              order={order}
              visit={currentVisit}
              reasons={REASONS}
              changed={refundChanges}
              setChanged={setRefundChanges}
              busy={Boolean(savingKey)}
              onClose={closeRefund}
              onPay={confirmVisit}
            />
          ) : null}
        </ReturnReceipt>
      ) : (
        <div ref={recentList}>
          <RecentSales resource={recent} sales={refusedNumber ? sales : matchingSales(sales, typed)} typed={refusedNumber ? '' : typed} busy={busy} open={(sale) => openNumber({ sale: sale.sale_number })} />
        </div>
      )}
    </div>
  );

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
      <div className={styles.page} data-record-pane>
        <Tabs
          tabs={tabs}
          activeTab={section}
          onChange={(key) => { if (!busy) change({ section: key, open: null }); }}
          label={t('أقسام الإرجاع', 'Return sections')}
          panelId={() => 'returns-panel'}
          tabId={(id) => `returns-tab-${id}`}
        />
        <div role="tabpanel" id="returns-panel" className={styles.panel} data-edited={edited} aria-labelledby={`returns-tab-${section}`}>
          {section === 'receipt' ? receipt : null}
          {section === 'parcels' ? (
            <Resource loading={refused.loading} error={refused.error} retry={refused.reload}>
              <Parcels
                location={user.storeName}
                parcels={refused.parcels}
                receive={async (id, parcel) => {
                  const done = await refused.receive(id, parcel);
                  // A damaged piece joins the damage register.
                  if (done) await refreshAfterSave('receiveRefusedParcel');
                  return done;
                }}
                pending={refused.pending}
              />
            </Resource>
          ) : null}
          {section === 'drafts' ? (
            <Drafts drafts={drafts} busy={busy} onDelete={setDraftToDelete}
              onOpen={(draft) => change(draft.sale_number
                ? { section: 'receipt', posDraft: String(draft.id), invoice: null, receipt: null }
                : { section: 'receipt', invoice: String(draft.id), receipt: null, posDraft: null })} />
          ) : null}
          {section === 'damage' ? (
            <DamageRegister items={damagedItems} storeId={user.storeId} reasons={DAMAGE_REASONS} notes={repairNotes} savingKey={savingKey} onRecord={() => setRecording(true)}
              onRepair={(item) => (String(item.current_store?.id) === String(user.storeId) ? receiveRepair(item) : setRepairElsewhere(item))}
              onNote={(id, note) => setRepairNotes((current) => ({ ...current, [id]: note }))} />
          ) : null}
        </div>

        {recording ? (
          <DamageDialog catalog={catalog} products={products} saving={savingKey === 'damage'} onSave={classifyDamage} onClose={() => setRecording(false)} />
        ) : null}

        <ConfirmModal
          isOpen={Boolean(repairElsewhere)}
          onClose={() => setRepairElsewhere(null)}
          onConfirm={() => { receiveRepair(repairElsewhere); setRepairElsewhere(null); }}
          title={t('القطعة مسجلة في موقع آخر', 'The piece is recorded at another location')}
          danger={false}
          message={repairElsewhere ? t(
            `«\u2068${repairElsewhere.product_name ?? repairElsewhere.name}\u2069» مسجلة الآن في \u2068${repairElsewhere.current_store?.name ? storeDisplayName(repairElsewhere.current_store, false) : 'موقع غير معروف'}\u2069. إن كانت القطعة عندك وأُصلحت، تُضاف إلى رصيد فرعك.`,
            `“\u2068${repairElsewhere.product_name ?? repairElsewhere.name}\u2069” is now recorded at \u2068${repairElsewhere.current_store?.name ? storeDisplayName(repairElsewhere.current_store, true) : 'an unknown location'}\u2069. If you have the repaired piece, it joins your branch stock.`,
          ) : ''}
          confirmLabel={t('القطعة عندي، استلمها', 'I have it, receive it')}
          cancelLabel={t('تراجع', 'Cancel')}
        />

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
    </Resource>
  );
}

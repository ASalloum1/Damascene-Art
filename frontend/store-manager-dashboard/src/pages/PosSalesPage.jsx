import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { echo } from '@laravel/echo-react';
import { staffSession } from '../../../shared/browserStaffSession.mjs';
import { Camera, Check, MonitorSmartphone, Plus, RotateCcw, Search, Smartphone, Undo2, X } from 'lucide-react';
import { apiErrorMessage } from '../../../shared/apiErrorMessages.mjs';
import { focusWasLost, returnFocus } from '../../../shared/focusWasLost.js';
import { countWords } from '../../../shared/countWords.mjs';
import { useAuthPreferences } from '../../../shared/authPreferencesContext.js';
import LoadFailure from '../../../shared/LoadFailure.jsx';
import PageHead from '../../../shared/staffShell/PageHead.jsx';
import PageActions from '../../../shared/ui/PageActions.jsx';
import useSettled from '../../../shared/useSettled.js';
import Button from '../components/ui/Button.jsx';
import { useToast } from '../components/ui/toastContext.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useStoreManager } from '../context/StoreManagerContext.jsx';
import DisabledBranchNotice from '../components/DisabledBranchNotice.jsx';
import { formatCurrency } from '../utils/formatters.js';
import { matchingProducts, meantProduct, typedWords } from '../utils/posSearch.mjs';
import { typedAmount, saleTotals } from '../utils/posTotals.mjs';
import { createScannerKeys } from '../utils/scannerKeys.mjs';
import EnterKey from './pos/EnterKey.jsx';
import InvoiceLines from './pos/InvoiceLines.jsx';
import PaymentDialog from './pos/PaymentDialog.jsx';
import ProductList from './pos/ProductList.jsx';
import SaleReceipt from './pos/SaleReceipt.jsx';
import PosCameraScannerModal from './PosCameraScannerModal.jsx';
import PosCouponPanel from './PosCouponPanel.jsx';
import PhonePairingControls from './PhonePairingControls.jsx';
import styles from './PosSalesPage.module.css';

const leaseReleaseKey = 'damascene-pos-lease-release';
const CATALOG_PAGE = 50; // the products of one answer
// `page` is the last page asked for: a product that moved between two answers must not make the same page come again.
const NOTHING_FOUND = { term: '', page: 1, products: [], total: 0 };
const foundOf = (term, data, page = 1) => ({ term, page, products: data?.products ?? [], total: data?.total ?? data?.products?.length ?? 0 });
const DOUBLE_PRESS = 300; // ms: two Enters closer than this are one

function notifyLeaseRelease() {
  try {
    localStorage.setItem(leaseReleaseKey, window.crypto.randomUUID());
  } catch {
    // Other tabs still check the lease every 5 seconds if storage is unavailable.
  }
}

function confirmationKey() {
  return window.crypto.randomUUID();
}

/** A keyboard and a mouse: then the typing always has a place to go. On a touch screen it would only open the keyboard. */
const withKeyboard = () => window.matchMedia('(hover: hover) and (pointer: fine)').matches;

export default function PosSalesPage({ onNavigate }) {
  const { preferences } = useAuthPreferences();
  const english = preferences.language === 'en';
  const { request, branchDisabled } = useStoreManager();
  const { storeName, user } = useAuth();
  const { showToast } = useToast();
  const [search, setSearch] = useState('');
  // R-PH (#90): a phone scan shows a short toast on the laptop and highlights the line it changed.
  const [phoneToast, setPhoneToast] = useState(null);
  const [highlightedId, setHighlightedId] = useState(null);
  const phoneToastTimerRef = useRef(null);
  const highlightTimerRef = useRef(null);
  // The products in stock, and the server's answer to the last typed text.
  // The branch's products as far as they came, and what the server found for the typed text. `total` counts what is not here too.
  const [catalog, setCatalog] = useState(NOTHING_FOUND);
  const [found, setFound] = useState(NOTHING_FOUND);
  const [isAdding, setIsAdding] = useState(false);
  const [isAsking, setIsAsking] = useState(true);
  const [hurried, setHurried] = useState(null); // the words whose wait Enter ended
  const [intoResults, setIntoResults] = useState(false); // Enter goes there once the answer is drawn
  const [catalogError, setCatalogError] = useState(null);
  const [catalogAttempt, setCatalogAttempt] = useState(0);
  const [cart, setCart] = useState([]);
  const [appliedCoupon, setAppliedCoupon] = useState(null);
  const [manualTotal, setManualTotal] = useState('');
  const agreedTotal = useRef('');
  agreedTotal.current = manualTotal;
  const [cash, setCash] = useState('');
  const [reviewOpen, setReviewOpen] = useState(false);
  const [isConfirming, setIsConfirming] = useState(false);
  const [sale, setSale] = useState(null);
  const [currentConfirmationKey, setCurrentConfirmationKey] = useState(confirmationKey);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [phone, setPhone] = useState(() => window.matchMedia('(max-width: 760px)').matches);
  const [opening, setOpening] = useState(false); // the payment window is on its way
  const searchField = useRef(null);
  const productList = useRef(null);
  const invoiceBox = useRef(null);
  const couponPanel = useRef(null);
  const wordsDone = useRef(false); // the typed words have done their work: a product of theirs was added
  const questionUnderWay = useRef(null); // what the server is being asked, for the search and for Enter
  const lastEnter = useRef(-Infinity);
  const scansUnderWay = useRef(Promise.resolve());
  const scannerActionRef = useRef(null);
  const cartRef = useRef(cart);
  const tabIdRef = useRef(window.crypto.randomUUID());
  const revisionRef = useRef(0);
  const queueRef = useRef(Promise.resolve());
  const activeRef = useRef(false);
  const arrivedRef = useRef(false); // this visit to the page has read the invoice
  const realtimeRef = useRef(false);
  // Set from pagehide until a back/forward-cache restore: the lease was released.
  const leaseReleasedRef = useRef(false);
  const [editingDraft, setDraftReady] = useState(false);
  const draftReady = editingDraft && !branchDisabled;
  const [opened, setOpened] = useState(false); // the invoice of this store arrived once
  // HTTP status of the last failed lease renewal (409: the draft is open in another tab or
  // device), or null while this tab holds the lease.
  const [leaseFailure, setLeaseFailure] = useState(null);
  const leaseBlocked = leaseFailure === 409;
  cartRef.current = cart;

  const enqueueDraft = useCallback((action) => {
    const next = queueRef.current.then(action);
    queueRef.current = next.catch(() => {});
    return next;
  }, []);

  const syncDraft = useCallback(async () => {
    // A leaving page fires visibilitychange after pagehide (HTML spec,
    // https://html.spec.whatwg.org/multipage/document-lifecycle.html#unload-a-document).
    // Renewing then would take back the lease it just released and lock out the reloaded page.
    if (leaseReleasedRef.current) return null;
    const lease = { tab_id: tabIdRef.current, realtime_ready: realtimeRef.current && !document.hidden };
    let snapshot = await request('posLease', lease);
    if (!activeRef.current) return snapshot;
    if (!arrivedRef.current && snapshot.state === 'review') {
      // The payment was left open on an earlier visit. Its window must not wait for the next customer's Enter.
      await request('posEdit', { tab_id: tabIdRef.current, revision: snapshot.revision });
      snapshot = await request('posLease', lease);
      if (!activeRef.current) return snapshot;
    }
    arrivedRef.current = true;
    setLeaseFailure(null);
    revisionRef.current = snapshot.revision;
    setDraftReady(snapshot.state === 'editing');
    setOpened(true);
    setAppliedCoupon(snapshot.coupon ?? null);
    if (snapshot.coupon) setManualTotal('');
    setReviewOpen(snapshot.state === 'review');
    setSale(snapshot.sale || null);
    if (snapshot.sale) setManualTotal(''); // it belonged to this sale, not to the next one
    const productsById = new Map(snapshot.products.map((product) => [product.id, product]));
    const nextCart = snapshot.lines.map((line) => {
      const product = productsById.get(line.product_id) ?? {
        id: line.product_id, name: english ? `Unavailable product #${line.product_id}` : `منتج غير متاح #${line.product_id}`,
        price: 0, available_quantity: 0, unavailable: true,
      };
      const old = cartRef.current.find((item) => item.product.id === line.product_id);
      return { product, quantity: line.quantity, unitPrice: snapshot.coupon ? '' : old?.unitPrice ?? '' };
    });
    // The server moves a changed line to the end. Here each line keeps its place, so a second press on
    // the same spot changes the same product.
    const places = new Map(cartRef.current.map((line, index) => [line.product.id, index]));
    const changed = nextCart.length !== cartRef.current.length
      || nextCart.some((line) => cartRef.current.find((item) => item.product.id === line.product.id)?.quantity !== line.quantity);
    // A round sum was agreed for these pieces, not for others.
    if (changed && snapshot.state === 'editing' && agreedTotal.current.trim() !== '') {
      setManualTotal('');
      const agreed = <bdi dir="ltr">{formatCurrency(typedAmount(agreedTotal.current) ?? 0)}</bdi>;
      if (!snapshot.coupon) showToast({ type: 'warning', message: english ? <>The invoice changed, so the agreed total of {agreed} no longer applies.</> : <>تغيّرت قطع الفاتورة، فأُلغي الإجمالي المتفق عليه {agreed}.</> });
    }
    nextCart.sort((a, b) => (places.get(a.product.id) ?? places.size) - (places.get(b.product.id) ?? places.size));
    cartRef.current = nextCart;
    setCart(nextCart);
    return snapshot;
  }, [english, request, showToast]);

  const refreshDraft = useCallback(() => enqueueDraft(syncDraft).catch((error) => {
    if (!activeRef.current) return;
    setDraftReady(false);
    setLeaseFailure(error?.body?.code === 'branch_disabled' ? null : error?.status ?? 0);
    if (error?.status !== 409) console.error('PosSalesPage.syncDraft: failed', { status: error?.status });
  }), [enqueueDraft, syncDraft]);

  useEffect(() => {
    if (!leaseBlocked) return;
    let retry;
    const onRelease = (event) => {
      if (event.key !== leaseReleaseKey) return;
      refreshDraft();
      // The pagehide signal can reach us before the keepalive DELETE commits.
      window.clearTimeout(retry);
      retry = window.setTimeout(refreshDraft, 250);
    };
    window.addEventListener('storage', onRelease);
    return () => {
      window.removeEventListener('storage', onRelease);
      window.clearTimeout(retry);
    };
  }, [leaseBlocked, refreshDraft]);

  useEffect(() => {
    activeRef.current = true;
    const tabId = tabIdRef.current;
    const refresh = refreshDraft;
    refresh();
    const timer = window.setInterval(refresh, 5000);
    const onPageHide = () => {
      leaseReleasedRef.current = true;
      staffSession.request('/api/store-manager/pos/draft/lease', {
        method: 'DELETE', keepalive: true, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ tab_id: tabId }),
      }).catch(() => {});
      notifyLeaseRelease();
    };
    const onPageShow = (event) => {
      if (!event.persisted) return;
      leaseReleasedRef.current = false;
      refresh();
    };
    window.addEventListener('pagehide', onPageHide);
    window.addEventListener('pageshow', onPageShow);
    return () => {
      activeRef.current = false;
      window.clearInterval(timer);
      window.removeEventListener('pagehide', onPageHide);
      window.removeEventListener('pageshow', onPageShow);
      enqueueDraft(() => request('posRelease', { tab_id: tabId })).then(notifyLeaseRelease).catch(() => {});
    };
  }, [enqueueDraft, refreshDraft, request]);

  // Marks the line that a scan or an «إضافة» just changed, and brings it into sight.
  const showLine = useCallback((productId) => {
    setHighlightedId(productId);
    window.clearTimeout(highlightTimerRef.current);
    highlightTimerRef.current = window.setTimeout(() => setHighlightedId(null), 1400);
  }, []);
  useEffect(() => {
    if (highlightedId === null) return;
    invoiceBox.current?.querySelector(`[data-line="${highlightedId}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [highlightedId, cart]);

  const showPhoneScan = useCallback((result) => {
    if (!result?.outcome) return;
    const name = result.name ?? '';
    const text = result.outcome === 'added'
      ? (english ? <>Scanned by phone: <bdi>{name}</bdi> (invoice qty: {result.quantity})</> : <>مسح من الهاتف: <bdi>{name}</bdi> (الكمية في الفاتورة: {result.quantity})</>)
      : result.outcome === 'stock_limit'
        ? (english ? <>Phone scan: <bdi>{name}</bdi> reached the available stock ({result.quantity}).</> : <>مسح من الهاتف: بلغ «<bdi>{name}</bdi>» الحد المتاح بالمخزون ({result.quantity}).</>)
        : (english ? 'Phone scan: the code is not in the branch catalog.' : 'مسح من الهاتف: الرمز غير موجود في كتالوج الفرع.');
    setPhoneToast({ kind: result.outcome === 'added' ? 'ok' : 'warn', text });
    window.clearTimeout(phoneToastTimerRef.current);
    phoneToastTimerRef.current = window.setTimeout(() => setPhoneToast(null), 4200);
    if (result.outcome === 'added' && result.product_id) showLine(result.product_id);
  }, [english, showLine]);
  useEffect(() => () => { window.clearTimeout(phoneToastTimerRef.current); window.clearTimeout(highlightTimerRef.current); }, []);

  useEffect(() => {
    if (!user?.id || !user?.broadcastChannelKey) return undefined;
    const instance = echo();
    const channel = instance.private(`App.Models.User.${user.id}.${user.broadcastChannelKey}`);
    const subscription = channel.subscription;
    const connection = instance.connector?.pusher?.connection;
    const updateRealtime = () => {
      realtimeRef.current = Boolean(subscription?.subscribed && connection?.state === 'connected' && !document.hidden);
      enqueueDraft(syncDraft).catch(() => {});
    };
    subscription?.bind('pusher:subscription_succeeded', updateRealtime);
    connection?.bind('state_change', updateRealtime);
    document.addEventListener('visibilitychange', updateRealtime);
    updateRealtime();
    const onScan = ({ scan_id: scanId }) => {
      enqueueDraft(async () => {
        const result = await request('posAcknowledge', scanId, { tab_id: tabIdRef.current });
        await syncDraft();
        showPhoneScan(result);
      }).catch((error) => console.error('PosSalesPage.acknowledgePhoneScan: failed', { status: error?.status }));
    };
    channel.listen('.pos.phone.scan.requested', onScan);
    return () => {
      realtimeRef.current = false;
      subscription?.unbind('pusher:subscription_succeeded', updateRealtime);
      connection?.unbind('state_change', updateRealtime);
      document.removeEventListener('visibilitychange', updateRealtime);
      channel.stopListening('.pos.phone.scan.requested', onScan);
    };
  }, [enqueueDraft, request, showPhoneScan, syncDraft, user?.id, user?.broadcastChannelKey]);

  useEffect(() => {
    const media = window.matchMedia('(max-width: 760px)');
    const update = () => setPhone(media.matches);
    update();
    media.addEventListener?.('change', update);
    return () => media.removeEventListener?.('change', update);
  }, []);

  const typedTerm = typedWords(search);
  const settledTerm = useSettled(typedTerm);
  // What the server is asked for: the whole catalog at once, and words when nobody types on or Enter is pressed. Null while somebody types.
  const wantedTerm = !typedTerm || typedTerm === settledTerm || typedTerm === hurried ? typedTerm : null;
  // From the first letter to the answer: words that the server has not answered yet are never «no results».
  const isSearching = isAsking || found.term !== typedTerm;

  /** The server's answer for these words. Who asks for the same ones while it is on its way gets that answer. */
  const ask = useCallback((term) => {
    if (questionUnderWay.current?.term === term) return questionUnderWay.current;
    const controller = new AbortController();
    const question = { term, answer: request('posProducts', { search: term }, controller.signal).then((data) => foundOf(term, data)), kept: false, cancel: () => controller.abort() };
    questionUnderWay.current = question;
    const over = () => { if (questionUnderWay.current === question) questionUnderWay.current = null; };
    question.answer.then(over, over);
    return question;
  }, [request]);

  useEffect(() => {
    if (sale) return undefined;
    if (wantedTerm === null) return undefined;

    setIsAsking(true);
    const question = ask(wantedTerm);
    let wanted = true;
    question.answer
      .then((answer) => {
        if (!wanted) return;
        setFound(answer);
        if (!wantedTerm) setCatalog(answer);
        setCatalogError(null);
        setIsAsking(false);
      })
      .catch((error) => {
        if (!wanted) return;
        console.error('PosSalesPage.searchProducts: failed', { status: error?.status });
        setFound({ ...NOTHING_FOUND, term: wantedTerm });
        setCatalogError({ status: error?.status });
        setIsAsking(false);
      });

    return () => {
      wanted = false;
      // Enter adds what was meant also when somebody types on before the answer.
      if (question.kept) return;
      question.cancel();
      if (questionUnderWay.current === question) questionUnderWay.current = null;
    };
  }, [ask, wantedTerm, sale, catalogAttempt]);

  const products = useMemo(
    () => matchingProducts(catalog.products, found.term === typedTerm ? found.products : [], typedTerm),
    [catalog, found, typedTerm],
  );
  const answered = typedTerm ? found : catalog;
  const productTotal = Math.max(products.length, answered.term === typedTerm ? answered.total : 0);
  const missing = productTotal - products.length;

  async function showMore() {
    setIsAdding(true);
    try {
      const page = answered.page + 1;
      const next = foundOf(typedTerm, await request('posProducts', { search: typedTerm, page }), page);
      const grow = (current) => (current.term === typedTerm
        ? { ...next, products: [...current.products, ...next.products.filter(({ id }) => !current.products.some((product) => product.id === id))] }
        : current);
      if (typedTerm) setFound(grow);
      else setCatalog(grow);
      // With the last ones here the button goes, and the keyboard goes back to the search.
      returnFocus(() => (withKeyboard() ? searchField.current : null), { preventScroll: true });
    } catch (error) {
      console.error('PosSalesPage.showMore: failed', { status: error?.status });
      showToast({ type: 'error', message: apiErrorMessage({ status: error?.status }, { lang: english ? 'en' : 'ar' }) });
    } finally {
      setIsAdding(false);
    }
  }
  const inInvoice = useMemo(() => new Map(cart.map((line) => [line.product.id, line.quantity])), [cart]);

  const agreedPricesTyped = !sale && cart.length > 0 && (manualTotal !== '' || cart.some((line) => line.unitPrice !== ''));
  const { subtotal, total, catalogTotal, discountPercent } = useMemo(() => saleTotals(cart, appliedCoupon, manualTotal), [cart, appliedCoupon, manualTotal]);
  const itemCount = cart.reduce((sum, line) => sum + line.quantity, 0);

  async function changeCoupon(code) {
    await enqueueDraft(async () => {
      try {
        await request('posDraftCoupon', { tab_id: tabIdRef.current, revision: revisionRef.current, coupon_code: code });
      } finally {
        await syncDraft();
      }
    });
  }

  function setDraftQuantity(productId, quantity) {
    return enqueueDraft(async () => {
      const current = cartRef.current.find((line) => line.product.id === productId)?.quantity ?? 0;
      const nextQuantity = typeof quantity === 'function' ? quantity(current) : quantity;
      await request('posDraftLine', { tab_id: tabIdRef.current, revision: revisionRef.current, product_id: productId, quantity: nextQuantity });
      await syncDraft();
      return true;
    }).catch(async (error) => {
      if (error?.body?.code === 'branch_disabled') return;
      console.error('PosSalesPage.setDraftQuantity: failed', { status: error?.status });
      showToast({ message: english ? 'Invoice changed. Please try again.' : 'تغيرت الفاتورة، حاول مرة أخرى.', type: 'warning' });
      await enqueueDraft(syncDraft).catch(() => {});
      return false;
    });
  }

  /** The keyboard goes back to the search, where the next name or code is typed. */
  const focusSearch = useCallback(() => {
    if (!withKeyboard()) return;
    searchField.current?.focus({ preventScroll: true });
    searchField.current?.select();
  }, []);
  /** Where the keyboard goes when a window over the till closes: to the search, or on a touch screen to the pressed button. */
  const backToSearch = () => (withKeyboard() && searchField.current) || true;
  const editing = !sale && !reviewOpen;
  // Only when nothing else has it: while the till was loading, somebody may have gone to the menu. The button that
  // was pressed can go with its line, or turn off with the last piece. A window over the till keeps its own.
  useEffect(() => { if (editing && focusWasLost() && !document.activeElement?.closest('[role="dialog"]')) focusSearch(); }, [cart, editing, focusSearch]);

  /** Why the product cannot join the invoice, as a sentence, or null when it can. */
  function whyNot(product) {
    if (product.available_quantity < 1) return english ? <>“<bdi>{product.name}</bdi>” is out of stock in this branch.</> : <>«<bdi>{product.name}</bdi>» غير متوفر في الفرع الآن.</>;
    const taken = cartRef.current.find((line) => line.product.id === product.id)?.quantity ?? 0;
    if (taken < product.available_quantity) return null;
    return english
      ? <>All {product.available_quantity} of “<bdi>{product.name}</bdi>” are already in the invoice.</>
      : <>أضفت كل المتاح من «<bdi>{product.name}</bdi>» ({product.available_quantity}).</>;
  }

  /** Adds one piece, or says why it cannot. `typed`: the words typed for it are done with, so the next Enter pays. */
  async function addOrSay(product, { typed } = {}) {
    if (branchDisabled) return;
    const reason = draftReady ? whyNot(product) : (english ? 'Not added. The invoice is not ready yet, try again in a moment.' : 'لم يُضف المنتج. الفاتورة غير جاهزة بعد، أعد المحاولة بعد لحظة.');
    if (reason) {
      showToast({ type: 'warning', message: reason });
      return;
    }
    if (!await setDraftQuantity(product.id, (quantity) => quantity + 1)) return;
    // On a slow answer the next name may stand there by now.
    if (typed !== undefined) setSearch((now) => (typedWords(now) === typed ? '' : now));
    showLine(product.id);
  }

  function pressProduct(product, event) {
    addOrSay(product, { typed: event.detail === 0 ? typedTerm : undefined });
    // The next name is typed over this one. On a touch screen the words are taken at the next press on the field.
    wordsDone.current = true;
    focusSearch();
  }

  function takeDoneWords() {
    // After the click: Chrome drops a selection that already stood when the press began.
    if (wordsDone.current) setTimeout(() => searchField.current?.select());
    wordsDone.current = false;
  }

  function leaveSearch() {
    productList.current?.querySelector('button:not(:disabled)')?.focus();
  }

  useEffect(() => {
    if (!intoResults || found.term !== typedTerm) return;
    setIntoResults(false);
    leaveSearch();
  }, [intoResults, found, typedTerm]);

  // Enter in the search always answers: it adds the product that is meant, goes into the results when several fit,
  // and goes on to the payment when nothing is typed.
  async function enterInSearch() {
    if (!typedTerm) {
      pay();
      return;
    }
    let answer = found.term === typedTerm ? found.products : null;
    let meant = meantProduct(matchingProducts(catalog.products, answer ?? [], typedTerm), typedTerm);
    // A branch with more products than the first answer holds may have another match, or this one, on the server.
    if (!answer && (!meant || catalog.total > catalog.products.length)) {
      try {
        const question = ask(typedTerm);
        question.kept = true;
        setHurried(typedTerm);
        answer = (await question.answer).products;
      } catch (error) {
        console.error('PosSalesPage.enterInSearch: failed', { status: error?.status });
        showToast({ type: 'error', message: apiErrorMessage({ status: error?.status }, { lang: english ? 'en' : 'ar' }) });
        return;
      }
      meant = meantProduct(matchingProducts(catalog.products, answer, typedTerm), typedTerm);
    }
    if (meant) {
      if (typedWords(searchField.current?.value ?? '') === typedTerm) searchField.current?.select();
      await addOrSay(meant, { typed: typedTerm });
    } else {
      setIntoResults(true);
    }
  }

  function searchKeys(event) {
    if (event.nativeEvent.isComposing) return;
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      leaveSearch();
    } else if (event.key === 'Enter') {
      event.preventDefault();
      enterInSearch();
    }
  }

  // One press of Enter is one step. A held or doubled key would run through the payment and sell.
  function oneEnter(event) {
    if (event.key !== 'Enter') return;
    const again = event.repeat || event.timeStamp - lastEnter.current < DOUBLE_PRESS;
    lastEnter.current = event.timeStamp;
    if (!again) return;
    event.preventDefault();
    event.stopPropagation();
  }

  function handleScannedCode(rawCode) {
    const scan = addScanned(rawCode);
    scansUnderWay.current = Promise.allSettled([scansUnderWay.current, scan]);
    return scan;
  }

  async function addScanned(rawCode) {
    if (branchDisabled) return;
    const code = String(rawCode).trim().toUpperCase();
    if (!/^QR-DA-\d{3,}$/.test(code)) return;
    // ADR 0016 keeps scans out of a reviewed invoice and a receipt. Say so, or the piece leaves unsold.
    if (sale || reviewOpen || !draftReady) {
      showToast({
        type: 'warning',
        message: sale
          ? (english ? 'Not added. Press “New sale” first, then scan again.' : 'لم يُضف المنتج. اضغط «بيع جديد» أولاً، ثم أعد المسح.')
          : reviewOpen
            ? (english ? 'Not added. Go back to editing, then scan again.' : 'لم يُضف المنتج. عُد إلى تعديل الفاتورة، ثم أعد المسح.')
            : (english ? 'Not added. The invoice is not ready yet, scan again in a moment.' : 'لم يُضف المنتج. الفاتورة غير جاهزة بعد، أعد المسح بعد لحظة.'),
      });
      return;
    }

    try {
      const result = await request('posProducts', { search: code });
      const product = result?.products?.find((item) => item.qr_code?.toUpperCase() === code);
      if (product) await addOrSay(product);
      else showToast({ message: english ? <>No product for sale in this branch has the code <bdi dir="ltr">{code}</bdi>.</> : <>لا يوجد في الفرع منتج للبيع برمز <bdi dir="ltr">{code}</bdi>.</>, type: 'warning' });
    } catch (error) {
      console.error('PosSalesPage.addScanned: product lookup failed', { status: error?.status });
      showToast({ message: english ? 'Could not read this product code. Try again.' : 'تعذّر العثور على المنتج بهذا الرمز، حاول مرة أخرى.', type: 'error' });
    }
  }

  // The code on a receipt opens the return of that sale. The open invoice waits on the server.
  function handleInvoiceNumber(number) {
    if (reviewOpen) {
      showToast({ type: 'warning', message: english ? 'The receipt was not opened. Confirm this sale or go back to editing, then scan again.' : 'لم تُفتح الفاتورة الممسوحة. ثبّت هذا البيع أو عُد إلى تعديله، ثم أعد المسح.' });
    } else {
      onNavigate('returns', { receipt: number });
    }
  }

  function handleOtherCode(code) {
    showToast({ message: english ? <>The code <bdi dir="ltr">{code}</bdi> is not one of the store's products.</> : <>الرمز <bdi dir="ltr">{code}</bdi> ليس لمنتج من منتجاتنا.</>, type: 'warning' });
  }

  scannerActionRef.current = { onCode: handleScannedCode, onOtherCode: handleOtherCode, onInvoice: handleInvoiceNumber };

  useEffect(() => {
    const handleKeydown = createScannerKeys({
      onCode: (code) => scannerActionRef.current.onCode(code),
      onOtherCode: (code) => scannerActionRef.current.onOtherCode(code),
      onInvoice: (number) => scannerActionRef.current.onInvoice(number),
    });
    document.addEventListener('keydown', handleKeydown, true);
    return () => document.removeEventListener('keydown', handleKeydown, true);
  }, []);

  function changeQuantity(productId, quantity) {
    const line = cartRef.current.find((item) => item.product.id === productId);
    if (line) setDraftQuantity(productId, Math.min(line.product.available_quantity, Math.max(1, quantity)));
  }

  function updateLinePrice(productId, unitPrice) {
    setCart((current) => current.map((line) => line.product.id === productId
      ? { ...line, unitPrice }
      : line));
  }

  function removeProduct(productId) {
    setDraftQuantity(productId, 0);
  }

  async function confirmSale() {
    if (branchDisabled || !cart.length || isConfirming) return;
    setIsConfirming(true);

    const payload = {
      tab_id: tabIdRef.current,
      revision: revisionRef.current,
      confirmation_key: currentConfirmationKey,
      prices: cart.filter((line) => typedAmount(line.unitPrice) !== null).map((line) => ({
        product_id: line.product.id,
        unit_price: typedAmount(line.unitPrice),
      })),
      ...(appliedCoupon ? { coupon_code: appliedCoupon.code } : typedAmount(manualTotal) === null ? {} : { final_total: typedAmount(manualTotal) }),
    };

    try {
      const data = await enqueueDraft(() => request('posDraftSale', payload));
      setSale(data.sale);
      setReviewOpen(false);
    } catch (error) {
      if (error?.body?.code === 'branch_disabled') return;
      console.error('PosSalesPage.confirmSale: failed', { status: error?.status });
      if (appliedCoupon) await enqueueDraft(syncDraft).catch(() => {});
      const message = appliedCoupon && error?.status === 422
        ? (english ? 'Coupon unavailable. Return to editing and remove it or apply it again.' : 'الكوبون غير متاح. عُد للتعديل وأزله أو أعد تطبيقه.')
        : error?.status === 409
        ? (english ? 'Available stock changed. Review the quantity and try again.' : 'تغير الرصيد المتاح؛ راجع الكمية ثم حاول مرة أخرى.')
        : error?.status === 422
          ? (english ? 'Check the entered prices and quantities, then try again.' : 'تحقق من الأسعار والكمية المدخلة ثم حاول مرة أخرى.')
          : (english ? 'Could not confirm the sale. Try again.' : 'تعذّر تثبيت البيع، حاول مرة أخرى.');
      // A refused sale is an operation error: the app's toast; the review stays open (#243, 17.3 and Q52).
      showToast({ message, type: 'error' });
    } finally {
      setIsConfirming(false);
    }
  }

  async function startNewSale() {
    setManualTotal(''); // agreed for the sale that is done, so nobody hears that it was dropped
    try {
      await enqueueDraft(() => request('posEdit', { tab_id: tabIdRef.current, revision: revisionRef.current }));
      await enqueueDraft(syncDraft);
    } catch (error) {
      if (error?.body?.code === 'branch_disabled') return;
      console.error('PosSalesPage.startNewSale: failed', { status: error?.status });
      showToast({ message: english ? 'Could not start a new sale. Try again.' : 'تعذّر بدء بيع جديد، أعد المحاولة.', type: 'error' });
      return;
    }
    setSale(null);
    setAppliedCoupon(null);
    setCart([]);
    setSearch('');
    setManualTotal('');
    setCash('');
    setReviewOpen(false);
    setCurrentConfirmationKey(confirmationKey());
  }

  // The main button, and Enter in the empty search. A coupon that was typed and not applied yet counts too.
  async function pay() {
    if (!draftReady || opening || isConfirming) return;
    setOpening(true);
    try {
      await scansUnderWay.current; // a piece scanned a moment ago belongs to this invoice
      if (!cartRef.current.length || cartRef.current.some((line) => line.product.unavailable)) return;
      if (await couponPanel.current?.applyTyped() !== false) await openReview();
    } finally {
      setOpening(false);
    }
  }

  async function openReview() {
    try {
      await enqueueDraft(() => request('posReview', { tab_id: tabIdRef.current, revision: revisionRef.current }));
      setDraftReady(false);
      setReviewOpen(true);
    } catch (error) {
      if (error?.body?.code === 'branch_disabled') return;
      console.error('PosSalesPage.openReview: failed', { status: error?.status });
      await enqueueDraft(syncDraft).catch(() => {});
      showToast({ message: english ? 'Invoice changed. Please review it again.' : 'تغيرت الفاتورة، راجعها مجدداً.', type: 'warning' });
    }
  }

  async function closeReview() {
    if (branchDisabled) {
      arrivedRef.current = false;
      setReviewOpen(false);
      return;
    }
    try {
      await enqueueDraft(() => request('posEdit', { tab_id: tabIdRef.current, revision: revisionRef.current }));
      await enqueueDraft(syncDraft);
      setReviewOpen(false);
    } catch (error) {
      if (error?.body?.code === 'branch_disabled') return;
      console.error('PosSalesPage.closeReview: failed', { status: error?.status });
      showToast({ message: english ? 'Could not return to editing. Try again.' : 'تعذّر العودة إلى تعديل الفاتورة، أعد المحاولة.', type: 'error' });
    }
  }

  const searchName = english ? 'Search products by name' : 'البحث عن منتج بالاسم';
  const searchBox = (
    <label className={styles.search}>
      <Search size={18} strokeWidth={1.75} aria-hidden="true" />
      <span className="visually-hidden">{searchName}</span>
      <input ref={searchField} dir="auto" aria-label={searchName} type="search" value={search} onKeyDown={searchKeys}
        onChange={(event) => { wordsDone.current = false; setHurried(null); setIntoResults(false); setSearch(event.target.value); }}
        onClick={takeDoneWords}
        placeholder={phone ? (english ? 'Product name or code' : 'اسم المنتج أو رمزه') : (english ? 'Product name or code, or scan it' : 'اسم المنتج أو رمزه، أو امسح الرمز بالقارئ')} autoComplete="off" />
      {search ? <button type="button" className={styles.clear} aria-label={english ? 'Clear search' : 'مسح البحث'} onClick={() => { setSearch(''); searchField.current?.focus(); }}><X size={16} strokeWidth={1.75} aria-hidden="true" /></button> : null}
    </label>
  );

  return (
    // The invoice lines are kept on the server; the agreed prices are only here until the sale is confirmed.
    <div className={styles.page} lang={english ? 'en' : 'ar'} dir={english ? 'ltr' : 'rtl'} data-auth-theme={preferences.theme} data-edited={agreedPricesTyped} onKeyDownCapture={oneEnter}>
      <PageHead />
      {branchDisabled && !reviewOpen && <DisabledBranchNotice />}

      {phoneToast ? (
        <p className={styles.phoneScan} data-refused={phoneToast.kind === 'warn'} role="status"><Smartphone size={17} strokeWidth={1.75} aria-hidden="true" /><span>{phoneToast.text}</span></p>
      ) : null}

      {leaseFailure !== null && !leaseBlocked ? (
        <div className={styles.offline} role="alert">
          <span>{apiErrorMessage({ status: leaseFailure }, { lang: english ? 'en' : 'ar' })}</span>
          <Button variant="outline" icon={RotateCcw} onClick={refreshDraft}>{english ? 'Try again' : 'إعادة المحاولة'}</Button>
        </div>
      ) : null}

      {sale ? (
        <SaleReceipt sale={sale} cash={cash} onCash={setCash} onNewSale={branchDisabled ? undefined : startNewSale} onReturn={() => onNavigate('returns', { receipt: sale.sale_number })} keyboard={withKeyboard()} english={english} />
      ) : (
        // A press on a button leaves the typing where it is, so a name can be typed right after. A window opened from here
        // hears its presses through React too, but there a pressed button takes the focus as everywhere.
        <div className={styles.till} onMouseDown={(event) => { if (event.currentTarget.contains(event.target) && event.target.closest('button')) event.preventDefault(); }}>
          <section className={styles.products} aria-labelledby="pos-catalog-title">
            <div className={styles.heading}>
              <h2 id="pos-catalog-title">{english ? 'Branch Products' : 'منتجات الفرع'}</h2>
              <span>{catalogError || (isSearching && !products.length) ? '—' : countWords('product', productTotal, english ? 'en' : 'ar')}</span>
              <PageActions>
                <PhonePairingControls request={request} english={english} storeName={storeName} theme={preferences.theme} finalFocus={backToSearch} />
                <Button variant="outline" icon={Undo2} onClick={() => onNavigate('returns')}>
                  {english ? 'Returns & Damaged Goods' : 'الإرجاعات والتالف'}
                </Button>
              </PageActions>
            </div>
            {phone ? null : searchBox}

            {catalogError ? (
              <LoadFailure
                inPanel
                compact
                title={english ? 'Could not load the branch products' : 'تعذّر تحميل منتجات الفرع'}
                cause={apiErrorMessage(catalogError, { lang: english ? 'en' : 'ar' })}
                onRetry={() => setCatalogAttempt((attempt) => attempt + 1)}
                retrying={isSearching}
              />
            ) : null}
            {isSearching && !catalogError && products.length === 0 ? <p className={styles.note} role="status">{english ? 'Searching…' : 'جارٍ البحث…'}</p> : null}
            {!isSearching && !catalogError && products.length === 0 ? (
              <p className={styles.note} role="status">{english ? (typedTerm ? 'No matching product was found in this branch.' : 'No products are available in this branch.') : typedTerm ? 'لا يوجد منتج بهذا الاسم في فرعك.' : 'لا توجد منتجات متاحة في فرعك.'}</p>
            ) : null}
            {products.length ? (
              <div className={styles.scroll}>
                <ProductList list={productList} products={products} inInvoice={inInvoice} ready={draftReady} onAdd={pressProduct} onLeave={focusSearch} english={english} />
                {missing ? (
                  <Button className={styles.more} variant="ghost" loading={isAdding} onClick={showMore}>
                    {english ? countWords('product', Math.min(missing, CATALOG_PAGE), 'en').replace(/^(\S+) /, 'Show $1 more ') : `عرض ${countWords('product', Math.min(missing, CATALOG_PAGE), 'ar')} أيضاً`}
                  </Button>
                ) : null}
              </div>
            ) : null}
          </section>

          {leaseBlocked ? (
            <section className={`${styles.invoice} ${styles.locked}`} role="status">
              <MonitorSmartphone size={32} strokeWidth={1.5} aria-hidden="true" />
              <h2>{english ? 'The sale is open somewhere else' : 'البيع مفتوح في مكان آخر'}</h2>
              <p>{english
                ? 'This branch’s invoice is open now in another window on this device or on another device. Close it there, and it opens here by itself within seconds, with its products.'
                : 'فاتورة الفرع مفتوحة الآن في نافذة أخرى على هذا الجهاز أو على جهاز آخر. أغلقها هناك، فتُفتح هنا وحدها خلال ثوانٍ مع منتجاتها.'}</p>
            </section>
          ) : (
            <section className={styles.invoice} aria-labelledby="pos-ticket-title">
              {phone ? (
                <section className={styles.quick} aria-label={english ? 'Quick add from catalog' : 'إضافة سريعة من الكتالوج'}>
                  {searchBox}
                  {products.slice(0, 2).map((product) => (
                    <button type="button" key={product.id} aria-label={english ? `Add ${product.name}` : `إضافة ${product.name}`} disabled={!draftReady || product.available_quantity < 1 || inInvoice.get(product.id) >= product.available_quantity} onClick={(event) => pressProduct(product, event)}>
                      <span><bdi>{product.name}</bdi></span><strong><bdi dir="ltr">{formatCurrency(product.price)}</bdi></strong><Plus size={17} strokeWidth={1.75} aria-hidden="true" />
                    </button>
                  ))}
                </section>
              ) : null}
              <div className={styles.heading}>
                <h2 id="pos-ticket-title">{english ? 'Current Invoice' : 'الفاتورة الحالية'}</h2>
                <span>{countWords('piece', itemCount, english ? 'en' : 'ar')}</span>
                {phone ? <Button variant="outline" icon={Camera} disabled={branchDisabled} onClick={() => setCameraOpen(true)}>{english ? 'Scan with camera' : 'مسح بالكاميرا'}</Button> : null}
              </div>

              {cart.length === 0 ? (
                <div className={styles.empty}>
                  {branchDisabled ? null : opened || leaseFailure !== null ? <>
                    <p>{english ? 'Invoice is empty' : 'الفاتورة فارغة'}</p>
                    <span>{english ? 'Scan a product, or press it in the list.' : 'امسح المنتج بالقارئ، أو اضغط عليه في القائمة.'}</span>
                  </> : <span role="status">{english ? 'Opening the invoice…' : 'جارٍ فتح الفاتورة…'}</span>}
                </div>
              ) : (
                <div ref={invoiceBox} className={styles.scroll} data-invoice-lines="">
                  <InvoiceLines disabled={branchDisabled} lines={cart} highlighted={highlightedId} onQuantity={changeQuantity} onRemove={removeProduct} english={english} />
                </div>
              )}

              <PosCouponPanel
                ref={couponPanel}
                key={appliedCoupon?.code ?? 'empty'}
                line
                english={english}
                appliedCoupon={appliedCoupon}
                onChange={changeCoupon}
                disabled={!draftReady || isConfirming}
                warning={agreedPricesTyped ? (english ? 'A coupon replaces the prices you agreed on.' : 'الكوبون يُلغي الأسعار التي اتفقت عليها.') : undefined}
              />
              <div className={styles.foot}>
                <section className={styles.sums} aria-label={english ? 'Invoice total' : 'إجمالي الفاتورة'}>
                  {total === subtotal ? null : (
                    <div>
                      <span>{english ? 'Items subtotal' : 'مجموع البنود'}</span>
                      <bdi dir="ltr">{formatCurrency(subtotal)}</bdi>
                    </div>
                  )}
                  {appliedCoupon ? (
                    <div>
                      <span>{english ? 'Coupon discount' : 'حسم الكوبون'} <bdi dir="ltr">{appliedCoupon.code}</bdi></span>
                      <bdi dir="ltr">−{formatCurrency(Math.round((subtotal - total) * 100) / 100)}</bdi>
                    </div>
                  ) : null}
                  <div className={styles.total}>
                    <span>{english ? 'Invoice total' : 'إجمالي الفاتورة'}{discountPercent ? <small>{english ? `Total disc ${discountPercent}` : `حسم إجمالي ${discountPercent}`}{catalogTotal === subtotal ? null : <> {english ? 'off' : 'عن'} <bdi dir="ltr">{formatCurrency(catalogTotal)}</bdi></>}</small> : null}</span>
                    <strong><bdi dir="ltr">{formatCurrency(total)}</bdi></strong>
                  </div>
                </section>
                <Button fullWidth size="lg" icon={Check} onClick={pay} loading={isConfirming || opening}
                  disabled={!draftReady || !cart.length || cart.some((line) => line.product.unavailable)}>
                  {english ? 'Review invoice' : 'مراجعة الفاتورة'}<EnterKey />
                </Button>
              </div>
            </section>
          )}
        </div>
      )}

      <PaymentDialog
        isOpen={reviewOpen}
        refusal={branchDisabled && <DisabledBranchNotice />}
        lines={cart}
        coupon={appliedCoupon}
        totals={{ subtotal, total }}
        agreedTotal={manualTotal}
        onAgreedTotal={setManualTotal}
        cash={cash}
        onCash={setCash}
        onPrice={updateLinePrice}
        onClose={closeReview}
        onConfirm={confirmSale}
        confirming={isConfirming}
        keyboard={withKeyboard()}
        phone={phone}
        finalFocus={backToSearch}
        english={english}
        theme={preferences.theme}
      />
      {cameraOpen && !branchDisabled ? (
        <PosCameraScannerModal
          isOpen
          onClose={() => setCameraOpen(false)}
          onCode={handleScannedCode}
          total={total}
          totalUnits={itemCount}
          english={english}
          theme={preferences.theme}
        />
      ) : null}
    </div>
  );
}

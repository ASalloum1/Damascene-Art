import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { echo } from '@laravel/echo-react';
import { staffSession } from '../../../shared/browserStaffSession.mjs';
import { Camera, Check, Minus, Package, Plus, Printer, RotateCcw, Search, Smartphone, Trash2, Undo2 } from 'lucide-react';
import { apiErrorMessage } from '../../../shared/apiErrorMessages.mjs';
import { countWords } from '../../../shared/countWords.mjs';
import { productCategoryNames } from '../../../shared/displayCategoryName.mjs';
import { isMoneyAmount, moneyAmountMessage } from '../../../shared/moneyAmount.mjs';
import { searchText } from '../../../shared/searchText.mjs';
import { dateTimeText } from '../../../shared/staffDateTime.mjs';
import { STORE_NAME } from '../../../shared/storeBrand.mjs';
import { toLatinDecimal } from '../../../shared/toLatinDigits.mjs';
import { useAuthPreferences } from '../../../shared/authPreferencesContext.js';
import LoadFailure from '../../../shared/LoadFailure.jsx';
import Button from '../components/ui/Button.jsx';
import Modal from '../components/ui/Modal.jsx';
import { useToast } from '../components/ui/toastContext.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useStoreManager } from '../context/StoreManagerContext.jsx';
import { formatCurrency as displayCurrency, toLatinNum } from '../utils/formatters.js';
import { resolveImageUrl } from '../utils/imageUrl.js';
import { createScannerKeys } from '../utils/scannerKeys.mjs';
import PosCameraScannerModal from './PosCameraScannerModal.jsx';
import PosCouponPanel from './PosCouponPanel.jsx';
import PhonePairingControls from './PhonePairingControls.jsx';
import pairStyles from './PhonePairing.module.css';
import styles from './PosSalesPage.module.css';

const leaseReleaseKey = 'damascene-pos-lease-release';
const CATALOG_PAGE = 50; // the most products one answer holds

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

function lineSubtotal(line) {
  const unitPrice = line.unitPrice === '' ? Number(line.product.price) : Number(line.unitPrice);
  return Math.round(unitPrice * line.quantity * 100) / 100;
}

function discountPercentLabel(basePrice, currentPrice, precision = 1) {
  if (basePrice <= 0 || currentPrice >= basePrice) return null;
  const scale = 10 ** precision;
  const percentage = Math.floor(((basePrice - currentPrice) / basePrice) * 100 * scale) / scale;
  if (percentage <= 0) return null;
  const raw = percentage.toFixed(precision).replace(/\.?0+$/, '');
  return `${toLatinNum(raw)}%`;
}

function displayNumber(value) {
  return toLatinNum(value);
}

function ProductPhoto({ product }) {
  const [failed, setFailed] = useState(false);
  const src = resolveImageUrl(product.image);
  return <span className={styles.productPhoto}>{src && !failed
    ? <img src={src} alt="" width="52" height="52" loading="lazy" onError={() => setFailed(true)} />
    : <Package size={22} aria-label={`لا توجد صورة لـ ${product.name}`} />}</span>;
}

/** What the customer handed over and what goes back to them. Worked out here only: the sale never stores it. */
function CashChange({ total, cash, setCash, english }) {
  const typed = cash.trim();
  const valid = isMoneyAmount(typed, { zero: true });
  const change = valid ? Math.round(Number(typed) * 100 - total * 100) / 100 : null;
  return (
    <div className={styles.cashChange}>
      <label className={styles.moneyField}>
        <span>{english ? 'Cash from the customer' : 'أعطاك العميل'} <small>({english ? 'optional' : 'اختياري'})</small></span>
        <span className={styles.moneyInputWrap}>
          <input type="text" dir="ltr" inputMode="decimal" autoComplete="off" value={cash} onChange={(event) => setCash(toLatinDecimal(event.target.value))} />
          <small>$</small>
        </span>
      </label>
      <p className={styles.changeAnswer} role="status" data-short={change < 0}>
        {typed && !valid ? moneyAmountMessage(english, { zero: true }) : null}
        {change === null ? null : <>
          <span>{change < 0 ? (english ? 'Still missing' : 'ينقص') : (english ? 'Give back' : 'أعد له')}</span>{' '}
          <strong><bdi dir="ltr">{displayCurrency(Math.abs(change))}</bdi></strong>
        </>}
      </p>
    </div>
  );
}

function ReviewDialog({
  cash,
  setCash,
  isOpen,
  onClose,
  lines,
  updateLinePrice,
  appliedCoupon,
  manualTotal,
  setManualTotal,
  subtotal,
  total,
  isConfirming,
  onConfirm,
  english,
  theme,
}) {
  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={english ? 'Review invoice prices' : 'مراجعة أسعار الفاتورة'}
      size="lg"
      theme={theme}
      closeLabel={english ? 'Close' : 'إغلاق'}
      closeOnBackdrop={false}
      footer={(
        <div className={styles.modalActions}>
          <Button variant="ghost" size="lg" onClick={onClose} disabled={isConfirming}>{english ? 'Back to editing' : 'العودة للتعديل'}</Button>
          <Button size="lg" icon={Check} onClick={onConfirm} loading={isConfirming}>{english ? 'Confirm sale' : 'تثبيت البيع'}</Button>
        </div>
      )}
    >
      <div className={styles.reviewContent}>
        {appliedCoupon ? <p className={styles.reviewHint}>{english ? 'Coupon' : 'كوبون'} <bdi dir="ltr">{appliedCoupon.code}</bdi></p> : <p className={styles.reviewHint}>{english ? 'Review each line price, then enter the agreed total if it differs from the sum.' : 'راجع سعر كل بند، ثم أدخل الإجمالي المتفق عليه إن اختلف عن المجموع.'}</p>}
        <div className={styles.reviewLines} aria-label={english ? 'Invoice items' : 'بنود الفاتورة'}>
          {lines.map((line) => (
            <div className={styles.reviewLine} key={line.product.id}>
              <div className={styles.reviewProduct}>
                <h3><bdi>{line.product.name}</bdi></h3>
                <span>{english ? 'Catalog price' : 'سعر الكتالوج'} <bdi dir="ltr">{displayCurrency(line.product.price)}</bdi></span>
              </div>
              {!appliedCoupon ? <label className={styles.moneyField}>
                <span>{english ? 'Agreed unit price' : 'سعر الوحدة المتفق عليه'} <small>({english ? 'optional' : 'اختياري'})</small></span>
                <span className={styles.moneyInputWrap}>
                  <input
                    aria-label={english ? `Agreed unit price for ${line.product.name}` : `سعر البيع المتفق عليه لـ ${line.product.name}`}
                    type="number"
                    min="0"
                    step="0.01"
                    inputMode="decimal"
                    value={line.unitPrice}
                    onChange={(event) => updateLinePrice(line.product.id, event.target.value)}
                    placeholder={english ? 'Use catalog price' : 'كما في الكتالوج'}
                  />
                  <small>$</small>
                </span>
              </label> : null}
              <div className={styles.reviewLineTotal}>
                <span>{english ? `Quantity ${displayNumber(line.quantity)}` : `الكمية ${displayNumber(line.quantity)}`}</span>
                <strong>{displayCurrency(lineSubtotal(line))}</strong>
              </div>
            </div>
          ))}
        </div>

        <section className={styles.reviewTotals} aria-label={english ? 'Invoice total' : 'إجمالي الفاتورة'}>
          <div>
            <span>{english ? 'Items after price review' : 'مجموع البنود بعد مراجعة الأسعار'}</span>
            <strong>{displayCurrency(subtotal)}</strong>
          </div>
          {!appliedCoupon ? <label className={styles.moneyField} htmlFor="agreed-invoice-total">
            <span>{english ? 'Agreed invoice total' : 'الإجمالي المتفق عليه'} <small>({english ? 'optional' : 'اختياري'})</small></span>
            <span className={styles.moneyInputWrap}>
              <input
                id="agreed-invoice-total"
                aria-label={english ? 'Agreed invoice total' : 'الإجمالي المتفق عليه'}
                type="number"
                min="0"
                step="0.01"
                inputMode="decimal"
                value={manualTotal}
                onChange={(event) => setManualTotal(event.target.value)}
                placeholder={english ? 'Leave unchanged' : 'اتركه كما هو'}
              />
              <small>$</small>
            </span>
          </label> : null}
        </section>
        {/* In sight however many lines the invoice has. */}
        <div className={styles.settle}>
          <div className={styles.finalTotal}>
            <span>{english ? 'Final total' : 'الإجمالي النهائي'}</span>
            <strong>{displayCurrency(total)}</strong>
          </div>
          <CashChange total={total} cash={cash} setCash={setCash} english={english} />
        </div>
      </div>
    </Modal>
  );
}

function QuantityControl({ line, onChange, english }) {
  return (
    <div className={styles.quantityControl} aria-label={english ? `Quantity of ${line.product.name}` : `كمية ${line.product.name}`}>
      <button
        type="button"
        aria-label={english ? `Decrease ${line.product.name} quantity` : `إنقاص كمية ${line.product.name}`}
        onClick={() => onChange(line.quantity - 1)}
        disabled={line.product.unavailable || line.quantity <= 1}
      >
        <Minus size={18} aria-hidden="true" />
      </button>
      <span aria-live="polite">{displayNumber(line.quantity)}</span>
      <button
        type="button"
        aria-label={english ? `Increase ${line.product.name} quantity` : `زيادة كمية ${line.product.name}`}
        onClick={() => onChange(line.quantity + 1)}
        disabled={line.quantity >= line.product.available_quantity}
      >
        <Plus size={18} aria-hidden="true" />
      </button>
    </div>
  );
}

/** Gives the printed receipt an 80 mm roll's page. A roll has no fixed length, so the page is as long as the receipt. */
function useReceiptPaper() {
  const receipt = useRef(null);
  useEffect(() => {
    const page = document.createElement('style');
    const fitPage = () => {
      if (!receipt.current) return;
      receipt.current.dataset.paper = 'roll';
      const height = Math.ceil(receipt.current.getBoundingClientRect().height * 25.4 / 96);
      page.textContent = `@page { size: 80mm ${height}mm; margin: 0; }`;
      document.head.append(page);
    };
    const restore = () => {
      if (receipt.current) delete receipt.current.dataset.paper;
      page.remove();
    };
    window.addEventListener('beforeprint', fitPage);
    window.addEventListener('afterprint', restore);
    return () => {
      window.removeEventListener('beforeprint', fitPage);
      window.removeEventListener('afterprint', restore);
      page.remove();
    };
  }, []);
  return receipt;
}

function SaleReceipt({ sale, onNewSale, cash, setCash, english }) {
  const receipt = useReceiptPaper();
  return (
    <section className={styles.receiptPanel} aria-labelledby="confirmed-sale-title">
      <div className={styles.confirmationBanner} role="status">
        <div>
          <strong>{english ? `Sale ${sale.sale_number} confirmed` : `تم تثبيت البيع ${sale.sale_number}`}</strong>
          <span>{english ? 'Branch stock and treasury were updated.' : 'تم تحديث رصيد الفرع والخزينة.'}</span>
        </div>
        <CashChange total={Number(sale.total)} cash={cash} setCash={setCash} english={english} />
        <div className={styles.receiptActions}>
          <Button variant="outline" size="lg" icon={Printer} onClick={() => window.print()}>{english ? 'Print receipt' : 'طباعة الفاتورة'}</Button>
          <Button size="lg" icon={Plus} onClick={onNewSale}>{english ? 'New sale' : 'بيع جديد'}</Button>
        </div>
      </div>

      <article ref={receipt} className={styles.printReceipt} aria-label={english ? 'Confirmed sale receipt' : 'فاتورة البيع المؤكد'}>
        <header className={styles.receiptHeader}>
          <div>
            <h2 id="confirmed-sale-title">{STORE_NAME}</h2>
            <p><bdi>{sale.store.name}</bdi></p>
          </div>
          <div className={styles.receiptMeta}>
            <strong>{english ? 'In-store sale receipt' : 'فاتورة بيع حضوري'}</strong>
            <span>{english ? `Number ${sale.sale_number}` : `رقم ${sale.sale_number}`}</span>
            <span>{dateTimeText(sale.confirmed_at, english)}</span>
          </div>
        </header>

        <div className={styles.receiptLines}>
          {sale.items.map((line) => (
            <div className={styles.receiptLine} key={`${line.product_id}-${line.product_name}`}>
              <div>
                <strong><bdi>{line.product_name}</bdi></strong>
                <span>{displayNumber(line.quantity)} × {displayCurrency(line.unit_price)}</span>
              </div>
              <strong>{displayCurrency(line.line_total)}</strong>
            </div>
          ))}
        </div>

        <div className={styles.receiptSubtotal}>
          <span>{english ? 'Subtotal' : 'مجموع البنود'}</span>
          <strong>{displayCurrency(sale.subtotal)}</strong>
        </div>
        {sale.coupon_code ? (
          <div className={styles.receiptSubtotal}>
            <span>{english ? 'Coupon discount' : 'حسم الكوبون'} <bdi dir="ltr">{sale.coupon_code}</bdi></span>
            <strong><bdi dir="ltr">−{displayCurrency(sale.coupon_discount)}</bdi></strong>
          </div>
        ) : null}
        <div className={styles.receiptTotal}>
          <span>{english ? 'Collected total' : 'المبلغ المقبوض'}</span>
          <strong>{displayCurrency(sale.total)}</strong>
        </div>
        <p className={styles.receiptThanks}>
          {english
            ? 'Products can be returned within 3 days at the same branch with this invoice.'
            : 'يمكن إرجاع المنتجات خلال 3 أيام في الفرع نفسه مع هذه الفاتورة'}
        </p>
        <p className={styles.receiptThanks}>{english ? 'Thank you for visiting' : 'شكراً لزيارتكم'}</p>
      </article>
    </section>
  );
}

export default function PosSalesPage({ onNavigate }) {
  const { preferences } = useAuthPreferences();
  const english = preferences.language === 'en';
  const { request } = useStoreManager();
  const { storeName, user } = useAuth();
  const { showToast } = useToast();
  const [search, setSearch] = useState('');
  // R-PH (#90): a phone scan shows a short toast on the laptop and highlights the line it changed.
  const [phoneToast, setPhoneToast] = useState(null);
  const [highlightedId, setHighlightedId] = useState(null);
  const phoneToastTimerRef = useRef(null);
  const highlightTimerRef = useRef(null);
  // The products in stock, and the server's answer to the last typed text.
  const [catalog, setCatalog] = useState([]);
  const [found, setFound] = useState({ term: '', products: [] });
  const [isSearching, setIsSearching] = useState(true);
  const [catalogError, setCatalogError] = useState(null);
  const [catalogAttempt, setCatalogAttempt] = useState(0);
  const [cart, setCart] = useState([]);
  const [appliedCoupon, setAppliedCoupon] = useState(null);
  const [manualTotal, setManualTotal] = useState('');
  const [cash, setCash] = useState('');
  const [reviewOpen, setReviewOpen] = useState(false);
  const [isConfirming, setIsConfirming] = useState(false);
  const [sale, setSale] = useState(null);
  const [currentConfirmationKey, setCurrentConfirmationKey] = useState(confirmationKey);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [showCameraButton, setShowCameraButton] = useState(() => window.matchMedia('(max-width: 760px)').matches);
  const scannerActionRef = useRef(null);
  const cartRef = useRef(cart);
  const tabIdRef = useRef(window.crypto.randomUUID());
  const revisionRef = useRef(0);
  const queueRef = useRef(Promise.resolve());
  const activeRef = useRef(false);
  const realtimeRef = useRef(false);
  // Set from pagehide until a back/forward-cache restore: the lease was released.
  const leaseReleasedRef = useRef(false);
  const [draftReady, setDraftReady] = useState(false);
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
    const snapshot = await request('posLease', { tab_id: tabIdRef.current, realtime_ready: realtimeRef.current && !document.hidden });
    if (!activeRef.current) return snapshot;
    setLeaseFailure(null);
    revisionRef.current = snapshot.revision;
    setDraftReady(snapshot.state === 'editing');
    setAppliedCoupon(snapshot.coupon ?? null);
    if (snapshot.coupon) setManualTotal('');
    setReviewOpen(snapshot.state === 'review');
    setSale(snapshot.sale || null);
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
    nextCart.sort((a, b) => (places.get(a.product.id) ?? places.size) - (places.get(b.product.id) ?? places.size));
    cartRef.current = nextCart;
    setCart(nextCart);
    return snapshot;
  }, [english, request]);

  const refreshDraft = useCallback(() => enqueueDraft(syncDraft).catch((error) => {
    if (!activeRef.current) return;
    setDraftReady(false);
    setLeaseFailure(error?.status ?? 0);
    if (error?.status !== 409) console.error('PosSalesPage.syncDraft: failed', { status: error?.status });
  }), [enqueueDraft, syncDraft]);

  useEffect(() => {
    if (!leaseBlocked) return;
    return showToast({
      duration: 0,
      message: english
        ? 'The POS is open in another tab or on another device. Close it there and the invoice will open here automatically.'
        : 'نقطة البيع مفتوحة في تبويب أو جهاز آخر. أغلقها هناك لتفتح الفاتورة هنا تلقائيًا.',
    });
  }, [english, leaseBlocked, showToast]);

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
    document.querySelector(`.${styles.desktopCart} [data-line="${highlightedId}"]`)?.scrollIntoView({ block: 'nearest' });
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
    const update = () => setShowCameraButton(media.matches);
    update();
    media.addEventListener?.('change', update);
    return () => media.removeEventListener?.('change', update);
  }, []);

  useEffect(() => {
    if (sale) return;

    const term = search.trim();
    const controller = new AbortController();
    setIsSearching(true);
    request('posProducts', term, controller.signal)
      .then((data) => {
        const products = data?.products || [];
        setFound({ term, products });
        if (!term) setCatalog(products);
        setCatalogError(null);
      })
      .catch((error) => {
        if (error?.name === 'AbortError') return;
        console.error('PosSalesPage.searchProducts: failed', { status: error?.status });
        setFound({ term, products: [] });
        setCatalogError({ status: error?.status });
      })
      .finally(() => {
        if (!controller.signal.aborted) setIsSearching(false);
      });

    return () => controller.abort();
  }, [request, search, sale, catalogAttempt]);

  const typedTerm = search.trim();
  // The server compares names letter by letter. The products already here answer at once and also match
  // without vowel marks or by code; the server's answer adds what is out of stock.
  const products = useMemo(() => {
    if (!typedTerm) return catalog;
    const answer = new Map((found.term === typedTerm ? found.products : []).map((product) => [product.id, product]));
    const text = searchText(typedTerm);
    const here = catalog.filter((product) => searchText(`${product.name} ${product.qr_code ?? ''}`).includes(text));
    const hereIds = new Set(here.map((product) => product.id));
    return [...here.map((product) => answer.get(product.id) ?? product), ...[...answer.values()].filter((product) => !hereIds.has(product.id))];
  }, [catalog, found, typedTerm]);

  const agreedPricesTyped = !sale && cart.length > 0 && (manualTotal !== '' || cart.some((line) => line.unitPrice !== ''));
  const subtotal = useMemo(
    () => cart.reduce((sum, line) => sum + lineSubtotal(line), 0),
    [cart],
  );
  // R-PH clears negotiated prices when a coupon is applied. Use cents for the real currency.
  const cents = Math.round(subtotal * 100);
  const couponValue = Math.round((appliedCoupon?.value ?? 0) * 100);
  const discountedTotal = appliedCoupon?.type === 'percentage'
    ? Math.round(cents * (10000 - couponValue) / 10000) / 100
    : Math.max(0, cents - couponValue) / 100;
  const total = appliedCoupon ? discountedTotal : manualTotal === '' ? subtotal : Number(manualTotal);
  const originalSubtotal = cart.reduce((sum, line) => sum + Number(line.product.price) * line.quantity, 0);
  const overallDiscountPercent = discountPercentLabel(originalSubtotal, total, 2);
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
    }).catch((error) => {
      console.error('PosSalesPage.setDraftQuantity: failed', { status: error?.status });
      showToast({ message: english ? 'Invoice changed. Please try again.' : 'تغيرت الفاتورة، حاول مرة أخرى.', type: 'warning' });
      return enqueueDraft(syncDraft).catch(() => {});
    });
  }

  function addProduct(product) {
    const existing = cartRef.current.find((line) => line.product.id === product.id);
    if (!draftReady || (existing?.quantity ?? 0) >= product.available_quantity) return;
    return setDraftQuantity(product.id, (quantity) => quantity + 1).then(() => showLine(product.id));
  }

  // Enter in the search adds the product when only one is left. A branch with more products than the first
  // answer holds waits for the server: another match may still be on its way.
  function addOnlyResult(event) {
    if (event.key !== 'Enter' || event.nativeEvent.isComposing || !typedTerm) return;
    event.preventDefault();
    if (products.length !== 1 || (catalog.length >= CATALOG_PAGE && found.term !== typedTerm)) return;
    addProduct(products[0]);
    event.currentTarget.select();
  }

  async function handleScannedCode(rawCode) {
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
      const result = await request('posProducts', code);
      const product = result?.products?.find((item) => item.qr_code?.toUpperCase() === code);
      if (!product) {
        showToast({ message: english ? <>No product for sale in this branch has the code <bdi dir="ltr">{code}</bdi>.</> : <>لا يوجد في الفرع منتج للبيع برمز <bdi dir="ltr">{code}</bdi>.</>, type: 'warning' });
        return;
      }
      const existing = cartRef.current.find((line) => line.product.id === product.id);
      if (product.available_quantity < 1 || existing?.quantity >= product.available_quantity) {
        showToast({
          type: 'warning',
          message: product.available_quantity < 1
            ? (english ? <>“<bdi>{product.name}</bdi>” is out of stock in this branch.</> : <>«<bdi>{product.name}</bdi>» غير متوفر في الفرع الآن.</>)
            : (english ? <>All {displayNumber(product.available_quantity)} of “<bdi>{product.name}</bdi>” are already in the invoice.</> : <>أضفت كل المتاح من «<bdi>{product.name}</bdi>» ({displayNumber(product.available_quantity)}).</>),
        });
        return;
      }
      await addProduct(product);
    } catch (error) {
      console.error('PosSalesPage.handleScannedCode: product lookup failed', { status: error?.status });
      showToast({ message: english ? 'Could not read this product code. Try again.' : 'تعذّر العثور على المنتج بهذا الرمز، حاول مرة أخرى.', type: 'error' });
    }
  }

  function handleOtherCode(code) {
    showToast({ message: english ? <>The code <bdi dir="ltr">{code}</bdi> is not one of the store's products.</> : <>الرمز <bdi dir="ltr">{code}</bdi> ليس لمنتج من منتجاتنا.</>, type: 'warning' });
  }

  scannerActionRef.current = { onCode: handleScannedCode, onOtherCode: handleOtherCode };

  useEffect(() => {
    const handleKeydown = createScannerKeys({
      onCode: (code) => scannerActionRef.current.onCode(code),
      onOtherCode: (code) => scannerActionRef.current.onOtherCode(code),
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
    if (!cart.length || isConfirming) return;
    setIsConfirming(true);

    const payload = {
      tab_id: tabIdRef.current,
      revision: revisionRef.current,
      confirmation_key: currentConfirmationKey,
      prices: cart.filter((line) => line.unitPrice !== '').map((line) => ({
        product_id: line.product.id,
        unit_price: Number(line.unitPrice),
      })),
      ...(appliedCoupon ? { coupon_code: appliedCoupon.code } : manualTotal === '' ? {} : { final_total: Number(manualTotal) }),
    };

    try {
      const data = await enqueueDraft(async () => {
        if (appliedCoupon && !reviewOpen) {
          await request('posReview', { tab_id: payload.tab_id, revision: payload.revision });
          setDraftReady(false);
        }
        return request('posDraftSale', payload);
      });
      setSale(data.sale);
      setReviewOpen(false);
      showToast({ message: english ? `Sale ${data.sale.sale_number} confirmed.` : `تم تثبيت البيع ${data.sale.sale_number}`, type: 'success' });
    } catch (error) {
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
    try {
      await enqueueDraft(() => request('posEdit', { tab_id: tabIdRef.current, revision: revisionRef.current }));
      await enqueueDraft(syncDraft);
    } catch (error) {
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

  async function openReview() {
    try {
      await enqueueDraft(() => request('posReview', { tab_id: tabIdRef.current, revision: revisionRef.current }));
      setDraftReady(false);
      setReviewOpen(true);
    } catch (error) {
      console.error('PosSalesPage.openReview: failed', { status: error?.status });
      await enqueueDraft(syncDraft).catch(() => {});
      showToast({ message: english ? 'Invoice changed. Please review it again.' : 'تغيرت الفاتورة، راجعها مجدداً.', type: 'warning' });
    }
  }

  async function closeReview() {
    try {
      await enqueueDraft(() => request('posEdit', { tab_id: tabIdRef.current, revision: revisionRef.current }));
      await enqueueDraft(syncDraft);
      setReviewOpen(false);
    } catch (error) {
      console.error('PosSalesPage.closeReview: failed', { status: error?.status });
      showToast({ message: english ? 'Could not return to editing. Try again.' : 'تعذّر العودة إلى تعديل الفاتورة، أعد المحاولة.', type: 'error' });
    }
  }

  const cartList = <ul className={styles.cartLines} aria-label={english ? 'Products in invoice' : 'المنتجات المضافة للفاتورة'}>
    {cart.map((line) => (
      <li className={`${styles.cartLine} ${highlightedId === line.product.id ? styles.lineHighlighted : ''}`} data-line={line.product.id} key={line.product.id}>
        <div className={styles.cartLineInfo}>
          <ProductPhoto product={line.product} />
          <div className={styles.cartLineDetails}>
            <strong><bdi>{line.product.name}</bdi></strong>
            <strong className={styles.cartLineTotal}>{line.product.unavailable ? '—' : displayCurrency(lineSubtotal(line))}</strong>
            <p>
              {line.product.unavailable ? (english ? 'Remove this item to continue' : 'احذف هذا المنتج للمتابعة') : <>{displayNumber(line.quantity)} × {displayCurrency(line.product.price)}</>}
              {line.product.qr_code ? <small className={styles.qrCodeText}><bdi dir="ltr">{line.product.qr_code}</bdi></small> : null}
            </p>
          </div>
        </div>
        <div className={styles.cartLineActions}>
          <QuantityControl line={line} english={english} onChange={(quantity) => changeQuantity(line.product.id, quantity)} />
          <button type="button" className={styles.removeButton} aria-label={english ? `Remove ${line.product.name} from invoice` : `حذف ${line.product.name} من الفاتورة`} onClick={() => removeProduct(line.product.id)}><Trash2 size={18} aria-hidden="true" /></button>
        </div>
      </li>
    ))}
  </ul>;

  return (
    // The invoice lines are kept on the server; the agreed prices are only here until the sale is confirmed.
    <div className={styles.page} lang={english ? 'en' : 'ar'} dir={english ? 'ltr' : 'rtl'} data-auth-theme={preferences.theme} data-edited={agreedPricesTyped}>
      <header className={styles.pageHeader}>
        <div className={styles.pageHeading}>
          <h1>{english ? 'In-Store Sale (POS)' : 'البيع الحضوري'}</h1>
          <p>{english ? 'In-store cash sale, physical QR scanner & mobile camera' : 'تسجيل البيع الحضوري ومسح QR وإصدار الفاتورة'}</p>
        </div>
        <div className={styles.bandActions}>
          <PhonePairingControls request={request} english={english} storeName={storeName} theme={preferences.theme} />
          <Button variant="outline" icon={Undo2} onClick={() => onNavigate('returns')}>
            {english ? 'Returns & Damaged Goods' : 'الإرجاعات والتالف'}
          </Button>
        </div>
      </header>

      {phoneToast ? (
        <div className={`${pairStyles.phoneScanToast} ${phoneToast.kind === 'warn' ? pairStyles.phoneScanToastWarn : ''}`} role="status">
          <span className={pairStyles.phoneScanToastMain}><Smartphone size={16} aria-hidden="true" /><span>{phoneToast.text}</span></span>
        </div>
      ) : null}

      {leaseFailure !== null && !leaseBlocked ? (
        <div className={`${styles.errorMessage} ${styles.leaseAlert}`} role="alert">
          <span>{apiErrorMessage({ status: leaseFailure }, { lang: english ? 'en' : 'ar' })}</span>
          <Button variant="outline" icon={RotateCcw} onClick={refreshDraft}>{english ? 'Try again' : 'إعادة المحاولة'}</Button>
        </div>
      ) : null}

      {sale ? (
        <SaleReceipt sale={sale} onNewSale={startNewSale} cash={cash} setCash={setCash} english={english} />
      ) : (
        <div className={styles.workbench}>
          <section className={styles.catalogPanel} aria-labelledby="pos-catalog-title">
            <div className={styles.sectionHeading}>
              <h2 id="pos-catalog-title">{english ? 'Branch Products' : 'منتجات الفرع'}</h2>
              <span className={styles.countLabel}>{catalogError || (isSearching && !products.length) ? '—' : countWords('product', products.length, english ? 'en' : 'ar')}</span>
            </div>

            <label className={`${styles.searchField} ${styles.catalogSearch}`}>
              <Search size={17} aria-hidden="true" />
              <span className="visually-hidden">{english ? 'Search products by name' : 'البحث عن منتج بالاسم'}</span>
              <input
                dir="auto"
                aria-label={english ? 'Search products by name' : 'البحث عن منتج بالاسم'}
                type="search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                onKeyDown={addOnlyResult}
                placeholder={english ? 'Product name or code, or scan it' : 'اسم المنتج أو رمزه، أو امسح الرمز بالقارئ'}
                autoComplete="off"
              />
            </label>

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
            {isSearching && !catalogError && products.length === 0 ? <p className={styles.loadingMessage} role="status">{english ? 'Searching…' : 'جارٍ البحث…'}</p> : null}
            {!isSearching && !catalogError && products.length === 0 ? (
              <p className={styles.emptyMessage}>{english ? (search.trim() ? 'No matching product was found in this branch.' : 'No products are available in this branch.') : search.trim() ? 'لا يوجد منتج بهذا الاسم في فرعك.' : 'لا توجد منتجات متاحة في فرعك.'}</p>
            ) : null}

            {products.length ? (
              <ul className={styles.productList} aria-label={english ? 'Product search results' : 'نتائج البحث عن المنتجات'}>
                {products.map((product) => {
                  const inCart = cart.find((line) => line.product.id === product.id);
                  const unavailable = product.available_quantity < 1;
                  const maxReached = inCart?.quantity >= product.available_quantity;

                  return (
                    <li className={styles.productRow} key={product.id}>
                      <ProductPhoto product={product} />
                      <div className={styles.productInfo}>
                        <strong><bdi>{product.name}</bdi></strong>
                        <span>
                          {product.category ? <><bdi>{english ? productCategoryNames(product).categoryNameEn : product.category}</bdi> · </> : null}
                          <span>{english ? `Available ${displayNumber(product.available_quantity)}` : `المتاح في الفرع ${displayNumber(product.available_quantity)}`}</span>
                          {product.qr_code ? <> · <code><bdi dir="ltr">{product.qr_code}</bdi></code></> : null}
                        </span>
                      </div>
                      <strong className={styles.productPrice}>{displayCurrency(product.price)}</strong>
                      <Button
                        variant="outline"
                        icon={Plus}
                        aria-label={english ? `Add ${product.name}` : `إضافة ${product.name}`}
                        onClick={() => addProduct(product)}
                        disabled={!draftReady || unavailable || maxReached}
                      >
                        {english ? (inCart ? 'Add another' : 'Add') : (inCart ? 'إضافة أخرى' : 'إضافة')}
                      </Button>
                    </li>
                  );
                })}
              </ul>
            ) : null}
          </section>

          <section className={styles.ticketPanel} aria-labelledby="pos-ticket-title">
            <section className={styles.mobileQuick} aria-label={english ? 'Quick add from catalog' : 'إضافة سريعة من الكتالوج'}>
              <strong>{english ? 'Add a product from the catalog' : 'أضف منتجاً من الكتالوج'}</strong>
              <label className={styles.searchField}><Search size={17} aria-hidden="true" /><span className="visually-hidden">{english ? 'Search products by name' : 'البحث عن منتج بالاسم'}</span><input dir="auto" aria-label={english ? 'Search products by name' : 'البحث عن منتج بالاسم'} type="search" value={search} onChange={(event) => setSearch(event.target.value)} onKeyDown={addOnlyResult} placeholder={english ? 'Product name or code' : 'اسم المنتج أو رمزه'} autoComplete="off" /></label>
              {products.slice(0, 2).map((product) => {
                const inCart = cart.find((line) => line.product.id === product.id);
                return <button type="button" key={product.id} aria-label={english ? `Add ${product.name}` : `إضافة ${product.name}`} disabled={!draftReady || product.available_quantity < 1 || inCart?.quantity >= product.available_quantity} onClick={() => addProduct(product)}><span><bdi>{product.name}</bdi></span><strong>{displayCurrency(product.price)}</strong><Plus size={15} aria-hidden="true" /></button>;
              })}
            </section>
            <div className={styles.sectionHeading}>
              <div>
                <h2 id="pos-ticket-title">{english ? 'Current Invoice' : 'الفاتورة الحالية'}</h2>
                <p>{countWords('piece', itemCount, english ? 'en' : 'ar')}</p>
              </div>
              {showCameraButton ? <Button variant="outline" icon={Camera} onClick={() => setCameraOpen(true)}>{english ? 'Scan with camera' : 'مسح بالكاميرا'}</Button> : null}
              <strong className={styles.invoiceSubtotal}>{displayCurrency(total)}</strong>
            </div>

            {cart.length ? (
              <>
                <div className={styles.desktopCart}>{cartList}</div>
                <div className={styles.mobileCart}>
                  {cart.map((line) => <div className={styles.mobileCartLine} key={line.product.id}><span><bdi>{line.product.name}</bdi> × {displayNumber(line.quantity)}</span><strong>{displayCurrency(lineSubtotal(line))}</strong></div>)}
                  <details aria-label={english ? 'Edit invoice items' : 'تعديل بنود الفاتورة'}><summary>{english ? 'Edit quantities or remove products' : 'تعديل الكميات أو حذف منتج'}</summary>{cartList}</details>
                </div>
              </>
            ) : (
              <div className={styles.emptyCart}>
                <p>{english ? 'Invoice is empty' : 'الفاتورة فارغة'}</p>
                <span>{english ? 'Add a product from the search results to begin.' : 'أضف منتجاً من نتائج البحث لتبدأ البيع.'}</span>
              </div>
            )}

            <PosCouponPanel
              key={appliedCoupon?.code ?? 'empty'}
              english={english}
              appliedCoupon={appliedCoupon}
              onChange={changeCoupon}
              disabled={!draftReady || isConfirming}
            />
            <div className={styles.ticketFooter}>
              <section className={styles.summaryRows} aria-label={english ? 'Invoice total' : 'إجمالي الفاتورة'}>
                <div>
                  <span>{english ? 'Items subtotal' : 'مجموع البنود'}</span>
                  <strong>{displayCurrency(subtotal)}</strong>
                </div>
                {appliedCoupon ? (
                  <div>
                    <span>{english ? 'Coupon discount' : 'حسم الكوبون'} <bdi dir="ltr">{appliedCoupon.code}</bdi></span>
                    <strong><bdi dir="ltr">−{displayCurrency(Math.round((subtotal - total) * 100) / 100)}</bdi></strong>
                  </div>
                ) : null}
                <div className={styles.summaryTotal}>
                  <span>{english ? 'Invoice total' : 'إجمالي الفاتورة'}</span>
                  <div>
                    <strong>{displayCurrency(total)}</strong>
                    {overallDiscountPercent ? <small>{english ? `Total disc ${overallDiscountPercent}` : `حسم إجمالي ${overallDiscountPercent}`}</small> : null}
                  </div>
                </div>
              </section>
              <Button fullWidth size="lg" icon={Check} onClick={appliedCoupon ? confirmSale : openReview} loading={isConfirming}
                disabled={!draftReady || !cart.length || cart.some((line) => line.product.unavailable)}>
                {appliedCoupon ? (english ? 'Confirm sale' : 'تثبيت البيع') : (english ? 'Review invoice' : 'مراجعة الفاتورة')}
              </Button>
            </div>
          </section>
        </div>
      )}

      <ReviewDialog
        isOpen={reviewOpen}
        cash={cash}
        setCash={setCash}
        onClose={closeReview}
        lines={cart}
        updateLinePrice={updateLinePrice}
        appliedCoupon={appliedCoupon}
        manualTotal={manualTotal}
        setManualTotal={setManualTotal}
        subtotal={subtotal}
        total={total}
        isConfirming={isConfirming}
        onConfirm={confirmSale}
        english={english}
        theme={preferences.theme}
      />
      {cameraOpen ? (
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

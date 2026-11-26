// Approved Variant A POS page for Issue #85:
//   - Preserved POS A manual sale + "+" button on invoice line
//   - Passive background hardware QR scanner (instant add/increment, no Enter press needed)
//   - Mobile-only continuous camera QR scanner modal (multi-item scan before returning to invoice)
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  Check,
  Minus,
  Plus,
  Printer,
  QrCode,
  ReceiptText,
  ScanLine,
  Search,
  ShoppingBag,
  Smartphone,
  Store,
  TicketPercent,
  Trash2,
} from 'lucide-react';
import Button from '../components/ui/Button.jsx';
import Modal from '../components/ui/Modal.jsx';
import productContactSheet from '../assets/product-catalog-demo.png';
import { displayCount, displayMoney, displayName, qrCodeFor } from './qrLabelPrototypeUtils.jsx';
import { formatConnectedPhonesBadge } from './phonePairingPrototypeState.js';
import styles from './PosPrototypePage.module.css';
import qrStyles from './QrPosLabelsPrototype.module.css';
import pairStyles from './PhonePairingPrototype.module.css';

const DEMO_PRODUCTS = [
  { id: 'DA-518', name: 'صندوق موزاييك يدوي', category: 'خشب مطعّم', price: 240, stock: 5, imageSprite: 'spriteMosaic' },
  { id: 'DA-409', name: 'صينية نحاس محفورة', category: 'نحاسيات', price: 185, stock: 4, imageSprite: 'spriteMirror' },
  { id: 'DA-312', name: 'مزهرية زجاج منفوخ', category: 'زجاج منفوخ', price: 120, stock: 3, imageSprite: 'spriteCarved' },
  { id: 'DA-205', name: 'طاولة زهر مطعّمة', category: 'خشب مطعّم', price: 310, stock: 6, imageSprite: 'spriteCandle' },
];

function SearchField({ id, value, onChange, placeholder }) {
  return (
    <div className={styles.searchField}>
      <Search size={17} aria-hidden="true" />
      <label className="visually-hidden" htmlFor={id}>{placeholder}</label>
      <input
        id={id}
        type="search"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        autoComplete="off"
      />
    </div>
  );
}

function QuantityControls({ quantity, onChange, productName, disabled = false, variant = 'A', lang = 'ar', atMax = false }) {
  const isEn = lang === 'en';
  return (
    <div className={styles.quantityControls} aria-label={(isEn ? 'Quantity of ' : 'كمية ') + productName}>
      <button
        type="button"
        className={styles.quantityButton}
        onClick={() => onChange(quantity - 1)}
        disabled={disabled}
        aria-label={(isEn ? 'Decrease quantity of ' : 'إنقاص كمية ') + productName}
      >
        <Minus size={14} />
      </button>
      <span aria-live="polite">{displayCount(quantity, lang)}</span>
      {variant === 'B' ? (
        <button
          type="button"
          className={qrStyles.prominentPlusBtn}
          onClick={() => onChange(quantity + 1)}
          disabled={disabled || atMax}
          aria-label={(isEn ? 'Increase quantity of ' : 'زيادة كمية ') + productName}
          title={isEn ? 'Add +1 unit (same shared QR)' : 'زيادة وحدة +1 (نفس رمز QR المشترك)'}
        >
          <Plus size={16} />
        </button>
      ) : (
        <button
          type="button"
          className={styles.quantityButton}
          onClick={() => onChange(quantity + 1)}
          disabled={disabled || atMax}
          aria-label={(isEn ? 'Increase quantity of ' : 'زيادة كمية ') + productName}
        >
          <Plus size={14} />
        </button>
      )}
    </div>
  );
}

function ProductImage({ product, compact = false, lang = 'ar' }) {
  return (
    <span className={compact ? styles.productPhotoCompact : styles.productPhoto}>
      <img
        className={product.image ? styles.integrationPhoto : styles.productSprite + ' ' + styles[product.imageSprite]}
        src={product.image || productContactSheet}
        alt={displayName(product, lang)}
      />
    </span>
  );
}

function CartLine({ line, onQuantityChange, onRemove, compact = false, disabled = false, variant = 'A', lang = 'ar', highlighted = false, stock = 0 }) {
  const isEn = lang === 'en';
  const atMax = line.quantity >= stock;
  const pName = displayName(line.product, lang);
  return (
    <article className={`${compact ? styles.cartLineCompact : styles.cartLine} ${highlighted ? qrStyles.lineHighlighted : ''}`}>
      <div className={styles.cartLineInfo}>
        <ProductImage product={line.product} compact lang={lang} />
        <div className={styles.cartLineDetails}>
          <h4>{pName}</h4>
          <p>
            {displayCount(line.quantity, lang)} × {displayMoney(line.unitPrice, lang)}
            <small className={qrStyles.qrCodeText} dir="ltr" style={{ marginInlineStart: '6px' }}>{qrCodeFor(line.product.id)}</small>
            {line.discountPercent ? <small className={styles.discountLabel}>{isEn ? `Disc ${line.discountPercent}` : `حسم ${line.discountPercent}`}</small> : null}
          </p>
        </div>
      </div>
      <div className={styles.cartLineActions}>
        {variant === 'C' && (
          <button
            type="button"
            className={qrStyles.quickPlusPill}
            onClick={() => onQuantityChange(line.quantity + 1)}
            disabled={disabled || atMax}
            aria-label={isEn ? `Quick +1 ${pName}` : `زيادة سريعة +1 لـ ${pName}`}
          >
            <Plus size={13} />
            <span>1</span>
          </button>
        )}
        <QuantityControls
          quantity={line.quantity}
          productName={pName}
          onChange={onQuantityChange}
          disabled={disabled}
          variant={variant}
          lang={lang}
          atMax={atMax}
        />
        <strong>{displayMoney(line.lineTotal, lang)}</strong>
        <button
          type="button"
          className={styles.removeButton}
          onClick={onRemove}
          disabled={disabled}
          aria-label={(isEn ? 'Remove ' : 'حذف ') + pName}
        >
          <Trash2 size={15} />
        </button>
      </div>
    </article>
  );
}

function EmptyCart({ lang }) {
  const isEn = lang === 'en';
  return (
    <div className={styles.emptyCart}>
      <ShoppingBag size={20} aria-hidden="true" />
      <p>{isEn ? 'Invoice is empty' : 'الفاتورة فاضية'}</p>
      <span>{isEn ? 'Pick a branch product manually or simulate a QR scan to start.' : 'اختر صنفاً يدوياً أو جرّب مسح رمز QR لتبدأ البيع.'}</span>
    </div>
  );
}

function CartLines({ lines, onQuantityChange, onRemove, compact = false, disabled = false, variant = 'A', lang = 'ar', lastScannedId, stockMap }) {
  if (!lines.length) return <EmptyCart lang={lang} />;
  return (
    <div className={styles.cartLines}>
      {lines.map((line) => (
        <CartLine
          key={line.product.id}
          line={line}
          compact={compact}
          disabled={disabled}
          variant={variant}
          lang={lang}
          highlighted={lastScannedId === line.product.id}
          stock={stockMap[line.product.id] || 0}
          onQuantityChange={(quantity) => onQuantityChange(line.product.id, quantity)}
          onRemove={() => onRemove(line.product.id)}
        />
      ))}
    </div>
  );
}

function ProductRow({ product, inCart, onAdd, disabled, lang }) {
  const isEn = lang === 'en';
  const pName = displayName(product, lang);
  return (
    <article className={styles.productRow}>
      <ProductImage product={product} compact lang={lang} />
      <div className={styles.productRowInfo}>
        <h4>{pName}</h4>
        <span>
          {product.category} · {isEn ? `Avail. ${product.stock}` : `المتاح ${product.stock}`} · <code dir="ltr">{qrCodeFor(product.id)}</code>
        </span>
      </div>
      <strong className={styles.productPrice}>{displayMoney(product.price, lang)}</strong>
      <Button
        variant="outline"
        size="sm"
        icon={Plus}
        onClick={onAdd}
        disabled={disabled}
        aria-label={(isEn ? 'Add ' : 'إضافة ') + pName}
      >
        {inCart ? (isEn ? 'Add +1' : 'إضافة أخرى') : (isEn ? 'Add' : 'إضافة')}
      </Button>
    </article>
  );
}

function SummaryRows({ subtotal, finalTotal, discountPercent, lang }) {
  const isEn = lang === 'en';
  return (
    <div className={styles.summaryRows}>
      <div>
        <span>{isEn ? 'Items subtotal' : 'مجموع البنود'}</span>
        <strong>{displayMoney(subtotal, lang)}</strong>
      </div>
      <div className={styles.summaryTotal}>
        <span>{isEn ? 'Invoice total' : 'إجمالي الفاتورة'}</span>
        <div>
          <strong>{displayMoney(finalTotal, lang)}</strong>
          {discountPercent ? <small>{isEn ? `Total disc ${discountPercent}` : `حسم إجمالي ${discountPercent}`}</small> : null}
        </div>
      </div>
    </div>
  );
}

function discountPercentLabel(basePrice, currentPrice, precision = 1) {
  if (basePrice <= 0 || currentPrice >= basePrice) return null;
  const scale = 10 ** precision;
  const percentage = Math.floor(((basePrice - currentPrice) / basePrice) * 100 * scale) / scale;
  if (percentage <= 0) return null;
  const raw = percentage.toFixed(precision).replace(/\.?0+$/, '');
  return `${raw}%`;
}

function ReviewDialog({
  isOpen, onClose, lines, pricedLines, manualTotal,
  setManualTotal, appliedCoupon, finalTotal, overallDiscountPercent, onConfirm, lang,
}) {
  const isEn = lang === 'en';
  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={isEn ? 'Review Invoice Prices' : 'راجع أسعار الفاتورة'}
      size="xl"
      closeOnBackdrop={false}
      footer={(
        <div className={styles.modalActions}>
          <button type="button" className={styles.textButton} onClick={onClose}>{isEn ? 'Back' : 'رجوع للتجميع'}</button>
          <Button icon={Check} onClick={onConfirm} disabled={!lines.length}>{isEn ? 'Confirm Sale' : 'تثبيت الفاتورة'}</Button>
        </div>
      )}
    >
      <div className={styles.reviewContent}>
        <div className={styles.reviewLines}>
          {lines.map((line, index) => {
            const pricedLine = pricedLines[index];
            return (
              <div className={styles.reviewLine} key={line.product.id}>
                <div className={styles.reviewProduct}>
                  <h3>{displayName(line.product, lang)}</h3>
                  <span>{isEn ? `Base ${displayMoney(line.product.price, lang)} / unit` : `الأساسي ${displayMoney(line.product.price, lang)} للوحدة`}</span>
                  {pricedLine.discountPercent ? (
                    <span className={styles.discountLabel}>{isEn ? `Item disc ${pricedLine.discountPercent}` : `حسم القطعة ${pricedLine.discountPercent}`}</span>
                  ) : null}
                </div>
                <label className={styles.moneyField}>
                  <span>{isEn ? 'Negotiated unit price (optional)' : 'سعر الوحدة بعد المفاصلة (اختياري)'}</span>
                  <span className={styles.moneyInputWrap}>
                    <input
                      type="number"
                      min="0"
                      step="1"
                      inputMode="numeric"
                      value={line.negotiatedUnitPrice}
                      onChange={(event) => line.onNegotiatedPrice(event.target.value)}
                      placeholder={isEn ? 'Keep as is' : 'اتركه كما هو'}
                    />
                    <small>$</small>
                  </span>
                </label>
                <div className={styles.reviewLineTotal}>
                  <span className={styles.reviewQuantity}>{isEn ? `Qty ${line.quantity}` : `الكمية ${line.quantity}`}</span>
                  <strong>{displayMoney(pricedLine.finalLineTotal, lang)}</strong>
                </div>
              </div>
            );
          })}
        </div>

        <section className={styles.settlement} aria-label={isEn ? 'Invoice summary' : 'ملخص الفاتورة'}>
          <div className={styles.settlementTotal}>
            <h3>{isEn ? 'Invoice Total' : 'إجمالي الفاتورة'}</h3>
            <strong>{displayMoney(finalTotal, lang)}</strong>
          </div>
          <div className={styles.settlementDetails}>
            {overallDiscountPercent ? <p className={styles.settlementDiscount}>{isEn ? `Overall discount ${overallDiscountPercent}` : `الحسم الإجمالي عن أسعار الكتالوج ${overallDiscountPercent}`}</p> : null}
            {!appliedCoupon ? (
              <div className={styles.settlementEditor}>
                <label className="visually-hidden" htmlFor="agreed-invoice-total">{isEn ? 'Agreed total' : 'الإجمالي المتفق عليه'}</label>
                <div className={styles.agreedTotalEntry}>
                  <span className={styles.moneyInputWrap}>
                    <input id="agreed-invoice-total" type="number" min="0" step="1" inputMode="numeric" value={manualTotal} onChange={(event) => setManualTotal(event.target.value)} placeholder={isEn ? 'Override total (optional)' : 'تعديل الإجمالي (اختياري)'} />
                    <small>$</small>
                  </span>
                  {manualTotal !== '' ? <button type="button" className={styles.textButton} onClick={() => setManualTotal('')}>{isEn ? 'Clear' : 'مسح'}</button> : null}
                </div>
              </div>
            ) : null}
          </div>
        </section>
      </div>
    </Modal>
  );
}

function PrintDialog({ isOpen, onClose, sale, lang, locationName }) {
  if (!sale) return null;
  const isEn = lang === 'en';
  const itemTotal = sale.lines.reduce((total, line) => total + line.finalLineTotal, 0);
  const invoiceAdjustment = sale.finalTotal - itemTotal;

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={isEn ? 'Prototype Receipt' : 'الفاتورة التجريبية'}
      size="md"
      footer={(
        <div className={styles.modalActions}>
          <button type="button" className={styles.textButton} onClick={onClose}>{isEn ? 'Close' : 'إغلاق'}</button>
          <Button icon={Printer} onClick={() => window.print()}>{isEn ? 'Print Receipt' : 'طباعة الفاتورة'}</Button>
        </div>
      )}
    >
      <div className={styles.printSheet}>
        <div className={styles.printBrand}>
          <h2>{isEn ? 'Damascene Art' : 'الفن الدمشقي'}</h2>
          <p>{locationName}</p>
        </div>
        <div className={styles.printMeta}>
          <span>{isEn ? 'In-Store Sale' : 'فاتورة بيع حضوري'}</span>
          <span>{isEn ? `No. ${sale.number}` : `رقم ${sale.number}`}</span>
          <span>{sale.date}</span>
        </div>
        <div className={styles.printLines}>
          {sale.lines.map((line) => (
            <div className={styles.printLine} key={line.product.id}>
              <span>
                {displayName(line.product, lang)} × {displayCount(line.quantity, lang)}
              </span>
              <strong>{displayMoney(line.finalLineTotal, lang)}</strong>
            </div>
          ))}
          {invoiceAdjustment !== 0 ? (
            <div className={styles.printLine}>
              <span>{sale.adjustmentLabel}</span>
              <strong>{displayMoney(Math.abs(invoiceAdjustment), lang)}</strong>
            </div>
          ) : null}
        </div>
        <div className={styles.printTotal}>
          <span>{isEn ? 'Invoice Total' : 'إجمالي الفاتورة'}</span>
          <strong>{displayMoney(sale.finalTotal, lang)}</strong>
        </div>
        <p className={styles.printThankYou}>{isEn ? 'Thank you for visiting' : 'شكراً لزيارتكم'}</p>
      </div>
    </Modal>
  );
}

export default function PosPrototypePage({
  products = DEMO_PRODUCTS,
  onSale,
  locationName = 'فرع الميدان',
  variant = 'A',
  lang = 'ar',
  active = true,
  phonePairing = null,
}) {
  const isEn = lang === 'en';
  const [search, setSearch] = useState('');
  const [cart, setCart] = useState([]);
  const [localStock, setStock] = useState(() => Object.fromEntries(products.map((product) => [product.id, product.stock])));
  const stock = useMemo(
    () => (onSale ? Object.fromEntries(products.map((product) => [product.id, product.stock])) : localStock),
    [onSale, products, localStock],
  );
  const [manualTotal, setManualTotal] = useState('');
  const [couponCode, setCouponCode] = useState('');
  const [appliedCoupon, setAppliedCoupon] = useState(null);
  const [couponError, setCouponError] = useState('');
  const [reviewOpen, setReviewOpen] = useState(false);
  const [printOpen, setPrintOpen] = useState(false);
  const [sale, setSale] = useState(null);
  const [saleSequence, setSaleSequence] = useState(142);
  const [scannerInput, setScannerInput] = useState('');
  const [scanStatus, setScanStatus] = useState('');
  const [lastScannedId, setLastScannedId] = useState(null);
  const [mobileCameraOpen, setMobileCameraOpen] = useState(false); // Continuous multi-scan mobile camera overlay
  const [hardwareSimOpen, setHardwareSimOpen] = useState(false);
  const [notice, setNotice] = useState('');
  const [phoneToast, setPhoneToast] = useState(null);
  const phoneToastTimerRef = useRef(null);
  const scanProcessorRef = useRef(null);
  const hardwareScanRef = useRef(null);

  useEffect(() => {
    if (!active) return undefined;
    document.body.classList.add('pos-prototype-active');
    return () => document.body.classList.remove('pos-prototype-active');
  }, [active]);

  // Passive background hardware QR scanner listener (USB/Bluetooth keyboard-wedge):
  // Captures rapid scanner bursts when not typing in a field and adds directly to invoice without pressing Enter manually.
  useEffect(() => {
    if (!active) return undefined;
    let buffer = '';
    let lastTime = 0;
    const onKeyDown = (event) => {
      const tag = event.target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || event.target?.isContentEditable) return;
      const now = Date.now();
      if (now - lastTime > 120) buffer = '';
      lastTime = now;
      if (event.key === 'Enter' && buffer.length >= 4) {
        const scanned = buffer;
        buffer = '';
        hardwareScanRef.current?.(scanned);
      } else if (event.key.length === 1) {
        buffer += event.key;
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [active]);

  const lines = useMemo(() => cart.map((item) => {
    const product = products.find((entry) => entry.id === item.productId);
    if (!product) return null;
    const negotiatedAmount = item.negotiatedUnitPrice === '' ? null : Number(item.negotiatedUnitPrice);
    const unitPrice = negotiatedAmount === null ? product.price : negotiatedAmount;
    return {
      product,
      quantity: item.quantity,
      negotiatedUnitPrice: item.negotiatedUnitPrice,
      negotiatedAmount,
      unitPrice,
      lineTotal: unitPrice * item.quantity,
      onNegotiatedPrice: (value) => setCart((current) => current.map((line) => (
        line.productId === item.productId ? { ...line, negotiatedUnitPrice: value } : line
      ))),
    };
  }).filter(Boolean), [cart, products]);

  const bargainingSubtotal = lines.reduce((total, line) => total + line.lineTotal, 0);
  const manualAmount = manualTotal === '' ? null : Number(manualTotal);
  const pricedLines = lines.map((line) => ({
    ...line,
    finalUnitPrice: line.unitPrice,
    finalLineTotal: line.unitPrice * line.quantity,
    discountPercent: discountPercentLabel(line.product.price, line.unitPrice, 1, lang),
  }));
  const subtotal = bargainingSubtotal;
  const finalTotal = appliedCoupon
    ? Math.round(bargainingSubtotal * (1 - (appliedCoupon.value / 100)))
    : manualAmount === null
      ? bargainingSubtotal
      : manualAmount;
  const originalSubtotal = lines.reduce((total, line) => total + (line.product.price * line.quantity), 0);
  const overallDiscountPercent = discountPercentLabel(originalSubtotal, finalTotal, 2, lang);
  const displayLines = pricedLines.map((line) => ({
    ...line,
    unitPrice: line.finalUnitPrice,
    lineTotal: line.finalLineTotal,
  }));

  const matchingProducts = products
    .filter((product) => {
      const q = search.trim().toLowerCase();
      if (!q) return true;
      return `${product.name} ${displayName(product, 'en')} ${product.id} ${qrCodeFor(product.id)}`.toLowerCase().includes(q);
    })
    .map((product) => ({ ...product, stock: stock[product.id] ?? 0 }));

  const cartQuantity = (productId) => cart.find((line) => line.productId === productId)?.quantity || 0;
  const canAddProduct = (product) => !sale && cartQuantity(product.id) < (stock[product.id] || 0);

  function addProduct(productId, source = 'manual') {
    if (sale) return;
    const product = products.find((p) => p.id === productId);
    if (!product) return;
    const available = stock[productId] || 0;
    const currentQuantity = cartQuantity(productId);
    if (currentQuantity >= available) {
      const msg = isEn
        ? `Reached available branch stock (${available}) for ${displayName(product, lang)}.`
        : `وصلت للكمية المتاحة بالفرع (${available}) من ${displayName(product, lang)}.`;
      setNotice(msg);
      if (source === 'scan') setScanStatus(msg);
      return;
    }

    const isRepeat = currentQuantity > 0;
    const nextQty = currentQuantity + 1;
    setNotice('');
    setCart((current) => {
      if (isRepeat) {
        return current.map((line) => (line.productId === productId ? { ...line, quantity: line.quantity + 1 } : line));
      }
      return [...current, { productId, quantity: 1, negotiatedUnitPrice: '' }];
    });

    if (source === 'scan') {
      const code = qrCodeFor(productId);
      const msg = isRepeat
        ? (isEn
          ? `Repeated scan (${code}): incremented same invoice line to ${nextQty}.`
          : `مسح متكرر (${code}): زادت الكمية على نفس السطر إلى ${nextQty} (رمز مشترك).`)
        : (isEn
          ? `First scan (${code}): added ${displayName(product, lang)} to invoice.`
          : `مسح أول (${code}): أُضيف «${displayName(product, lang)}» إلى الفاتورة.`);
      setScanStatus(msg);
      setLastScannedId(productId);
      setTimeout(() => setLastScannedId((cur) => (cur === productId ? null : cur)), 1400);
    }
  }

  const posReadiness = reviewOpen
    ? 'review'
    : printOpen
      ? 'receipt'
      : sale
        ? 'confirmed'
        : 'ready';

  const cartQuantities = useMemo(
    () => Object.fromEntries(cart.map((line) => [line.productId, line.quantity])),
    [cart],
  );

  function showLaptopPhoneToast(kind, text) {
    setPhoneToast({ kind, text });
    if (phoneToastTimerRef.current) clearTimeout(phoneToastTimerRef.current);
    phoneToastTimerRef.current = setTimeout(() => setPhoneToast(null), 4200);
  }

  useEffect(() => () => {
    if (phoneToastTimerRef.current) clearTimeout(phoneToastTimerRef.current);
  }, []);

  useEffect(() => {
    scanProcessorRef.current = (phoneLabel, rawCode) => {
      if (posReadiness !== 'ready') {
        return { status: 'not_ready', readiness: posReadiness };
      }
      const normalized = String(rawCode || '').trim().toUpperCase().replace(/^QR-/, '');
      const found = products.find(
        (p) => p.id.toUpperCase() === normalized || qrCodeFor(p.id).toUpperCase() === `QR-${normalized}`,
      );
      if (!found) {
        showLaptopPhoneToast(
          'warn',
          isEn
            ? `${phoneLabel}: code "${rawCode}" not found in branch catalog.`
            : `من «${phoneLabel}»: الرمز ${rawCode} غير موجود في كتالوج الفرع.`,
        );
        return { status: 'not_found' };
      }
      const available = stock[found.id] || 0;
      const currentQuantity = cartQuantity(found.id);
      const pName = displayName(found, lang);
      if (currentQuantity >= available) {
        showLaptopPhoneToast(
          'warn',
          isEn
            ? `${phoneLabel}: reached stock limit (${available}) for ${pName}.`
            : `من «${phoneLabel}»: بلغ «${pName}» الحد المتاح بالمخزون (${available}).`,
        );
        return { status: 'stock_limit', productName: pName, available, quantity: currentQuantity };
      }
      const nextQty = currentQuantity + 1;
      addProduct(found.id, 'scan');
      showLaptopPhoneToast(
        'ok',
        isEn
          ? `Scanned by ${phoneLabel}: ${pName} (invoice qty: ${nextQty})`
          : `مسح من «${phoneLabel}»: ${pName} (الكمية في الفاتورة: ${nextQty})`,
      );
      return {
        status: currentQuantity > 0 ? 'incremented' : 'added',
        productName: pName,
        quantity: nextQty,
        available,
      };
    };
  });

  const onPosBridgeChange = phonePairing?.onPosBridgeChange;
  useEffect(() => {
    if (!onPosBridgeChange) return;
    onPosBridgeChange({
      posReadiness,
      cartQuantities,
      processPhoneScan: (phoneLabel, rawCode) => scanProcessorRef.current?.(phoneLabel, rawCode),
    });
  }, [onPosBridgeChange, posReadiness, cartQuantities]);

  function handleQrScanCode(rawCode) {
    if (sale) {
      setScanStatus(isEn ? 'Sale confirmed. Start a new sale to scan.' : 'البيع مثبّت. ابدأ بيعاً جديداً لتجربة المسح.');
      return;
    }
    const normalized = String(rawCode || scannerInput).trim().toUpperCase().replace(/^QR-/, '');
    if (!normalized) {
      setScanStatus(isEn ? 'Enter a QR code like QR-DA-518 or tap a quick scan chip.' : 'أدخل رمزاً مثل QR-DA-518 أو اضغط أحد أزرار محاكاة المسح.');
      return;
    }
    const found = products.find((p) => p.id.toUpperCase() === normalized || qrCodeFor(p.id).toUpperCase() === `QR-${normalized}`);
    if (!found) {
      setScanStatus(isEn ? `Code "${rawCode || scannerInput}" not found in branch catalog.` : `الرمز «${rawCode || scannerInput}» غير موجود في كتالوج هذا الفرع.`);
      return;
    }
    setScannerInput('');
    addProduct(found.id, 'scan');
  }

  useEffect(() => {
    hardwareScanRef.current = handleQrScanCode;
  });

  function changeQuantity(productId, quantity) {
    if (sale) return;
    if (quantity <= 0) {
      setCart((current) => current.filter((line) => line.productId !== productId));
      return;
    }
    if (quantity > (stock[productId] || 0)) {
      setNotice(isEn ? 'Quantity exceeds available branch stock.' : 'الكمية أكبر من الرصيد المتاح بالفرع.');
      return;
    }
    setNotice('');
    setCart((current) => current.map((line) => (line.productId === productId ? { ...line, quantity } : line)));
  }

  function removeProduct(productId) {
    if (sale) return;
    setCart((current) => current.filter((line) => line.productId !== productId));
  }

  function applyDemoCoupon() {
    if (couponCode.trim().toUpperCase() !== 'REL20') {
      setCouponError(isEn ? 'Invalid code. Try REL20.' : 'الكود غير صالح. للتجربة استخدم REL20.');
      return;
    }
    setManualTotal('');
    setCart((current) => current.map((line) => ({ ...line, negotiatedUnitPrice: '' })));
    setAppliedCoupon({ code: 'REL20', type: 'percentage', value: 20 });
    setCouponError('');
  }

  function confirmSale() {
    if (!cart.length || sale) return;
    const saleLines = pricedLines.map((line) => ({
      product: line.product,
      quantity: line.quantity,
      finalUnitPrice: line.finalUnitPrice,
      finalLineTotal: line.finalLineTotal,
      discountPercent: line.discountPercent,
    }));
    const lineTotal = saleLines.reduce((total, line) => total + line.finalLineTotal, 0);
    const invoiceAdjustment = finalTotal - lineTotal;
    const nextSale = {
      number: 'POS-' + displayCount(String(saleSequence).padStart(3, '0'), lang),
      date: isEn ? '25 Nov 2026' : '25 تشرين الثاني 2026',
      lines: saleLines,
      subtotal: bargainingSubtotal,
      originalSubtotal,
      finalTotal,
      discountPercent: overallDiscountPercent,
      adjustmentLabel: appliedCoupon
        ? `${isEn ? 'Coupon' : 'كوبون'} ${appliedCoupon.code}`
        : invoiceAdjustment < 0
          ? (isEn ? 'Invoice discount' : 'حسم إجمالي')
          : (isEn ? 'Total adjustment' : 'تعديل إجمالي'),
    };
    setStock((current) => ({
      ...current,
      ...Object.fromEntries(cart.map((line) => [line.productId, (current[line.productId] || 0) - line.quantity])),
    }));
    setSale(nextSale);
    onSale?.(cart);
    setSaleSequence((current) => current + 1);
    setReviewOpen(false);
    setPrintOpen(true);
  }

  function startNewSale() {
    setSale(null);
    setCart([]);
    setSearch('');
    setManualTotal('');
    setCouponCode('');
    setAppliedCoupon(null);
    setCouponError('');
    setScanStatus('');
    setNotice('');
  }

  const scanDemoProducts = products.slice(0, 3);

  const couponPanel = (
    <section className={styles.couponPanel} aria-labelledby="coupon-title">
      <div className={styles.couponHeading}>
        <div>
          <h3 id="coupon-title">{isEn ? 'Discount Coupon' : 'كوبون خصم'}</h3>
          <span>{isEn ? 'Optional' : 'اختياري'}</span>
        </div>
        {appliedCoupon ? (
          <button type="button" className={styles.textButton} onClick={() => setAppliedCoupon(null)}>
            {isEn ? 'Remove' : 'إزالة الكوبون'}
          </button>
        ) : null}
      </div>
      <div className={styles.couponEntry}>
        <label className="visually-hidden" htmlFor="coupon-code">{isEn ? 'Coupon code' : 'رمز الكوبون'}</label>
        <input
          id="coupon-code"
          type="text"
          value={couponCode}
          onChange={(event) => setCouponCode(event.target.value)}
          placeholder={isEn ? 'Try REL20' : 'جرّب REL20'}
          autoComplete="off"
          disabled={Boolean(appliedCoupon)}
        />
        <Button variant="outline" size="sm" icon={TicketPercent} onClick={applyDemoCoupon} disabled={Boolean(appliedCoupon)}>
          {isEn ? 'Apply' : 'تطبيق الكوبون'}
        </Button>
      </div>
      {couponError ? <p className={styles.couponError} role="alert">{couponError}</p> : null}
      {appliedCoupon ? (
        <p className={styles.couponApplied} role="status">
          {appliedCoupon.code}: {isEn ? `${appliedCoupon.value}% off total` : `حسم ${appliedCoupon.value}% على الإجمالي`}
        </p>
      ) : null}
    </section>
  );

  const pairedCount = phonePairing?.pairedPhones?.length || 0;

  return (
    <div className={styles.prototypePage} dir={isEn ? 'ltr' : 'rtl'}>
      <header className={styles.pageHeading}>
        <div>
          <h2>{isEn ? 'In-Store Sale (POS A)' : 'البيع الحضوري'}</h2>
        </div>
        <div className={pairStyles.headerMetaGroup}>
          {phonePairing ? (
            pairedCount > 0 ? (
              <button
                type="button"
                className={pairStyles.connectedBadgeBtn}
                onClick={phonePairing.onOpenManageModal}
                aria-label={
                  isEn
                    ? `${formatConnectedPhonesBadge(pairedCount, lang)}, open paired phones management`
                    : `${formatConnectedPhonesBadge(pairedCount, lang)}، فتح إدارة الهواتف المقترنة`
                }
              >
                <span className={pairStyles.connectedPulseDot} aria-hidden="true" />
                <Smartphone size={15} aria-hidden="true" />
                <span>{formatConnectedPhonesBadge(pairedCount, lang)}</span>
              </button>
            ) : (
              <button
                type="button"
                className={pairStyles.pairTriggerBtn}
                onClick={phonePairing.onOpenPairModal}
              >
                <Smartphone size={15} aria-hidden="true" />
                <span>{isEn ? 'Pair Phone Scanner' : 'ربط الهاتف كقارئ'}</span>
              </button>
            )
          ) : null}

          <div className={styles.branchContext}>
            <Store size={17} aria-hidden="true" />
            <span>{locationName}</span>
          </div>
        </div>
      </header>

      {phoneToast ? (
        <div
          className={`${pairStyles.phoneScanToast} ${phoneToast.kind === 'warn' ? pairStyles.phoneScanToastWarn : ''}`}
          role="status"
        >
          <span className={pairStyles.phoneScanToastMain}>
            <Smartphone size={16} aria-hidden="true" />
            <span>{phoneToast.text}</span>
          </span>
        </div>
      ) : null}

      {sale ? (
        <div className={styles.completionNotice} role="status">
          <div>
            <strong>{isEn ? `Confirmed sale ${sale.number}` : `تم تثبيت البيع التجريبي ${sale.number}`}</strong>
            <span>{isEn ? 'Branch stock updated in memory.' : 'نقص رصيد الفرع التجريبي حسب القطع المباعة.'}</span>
          </div>
          <div className={styles.completionActions}>
            <Button variant="outline" icon={Printer} onClick={() => setPrintOpen(true)}>{isEn ? 'Print Receipt' : 'عرض الفاتورة للطباعة'}</Button>
            <button type="button" className={styles.textButton} onClick={startNewSale}>{isEn ? 'New Sale' : 'بيع جديد'}</button>
          </div>
        </div>
      ) : null}

      {/* Approved Variant A: Pure POS A + Passive Hardware Scanner Bar + Mobile-Only Local Camera */}
      <div className={qrStyles.posHardwareBar}>
        <div className={qrStyles.hardwareStatusGroup}>
          <span className={qrStyles.hardwareReadyDot} aria-hidden="true" />
          <strong>{isEn ? 'Hardware QR Scanner Ready (Background)' : 'قارئ QR جاهز بالخلفية'}</strong>
          <span>{isEn ? 'Scan any sticker directly, adds instantly without pressing Enter.' : 'يمسح الملصق ويضيفه للفاتورة فوراً دون لمس الشاشة أو ضغط Enter.'}</span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
          <Button size="sm" variant="outline" icon={ScanLine} onClick={() => setHardwareSimOpen((prev) => !prev)}>
            {isEn ? 'Simulate Hardware Scan' : 'تجربة قارئ QR'}
          </Button>
          <span className={pairStyles.mobileOnlyControl}>
            <Button size="sm" icon={Camera} onClick={() => setMobileCameraOpen(true)}>
              {isEn ? 'Scan with Camera' : 'مسح بالكاميرا'}
            </Button>
          </span>
        </div>
        {hardwareSimOpen && (
          <div style={{ width: '100%', display: 'grid', gap: '8px', paddingBlockStart: '8px', borderBlockStart: '1px solid var(--color-cream-deep)' }}>
            <div className={qrStyles.scanChips}>
              <small style={{ color: 'var(--color-text-secondary)' }}>
                {isEn ? 'Tap to simulate instant hardware scanner beep (1st = add, 2nd = +1 on same line):' : 'اضغط لمحاكاة مسح فوري من جهاز القارئ (الأول يضيف، المتكرر يزيد نفس السطر):'}
              </small>
              {scanDemoProducts.map((p) => (
                <button key={p.id} type="button" className={qrStyles.scanChip} onClick={() => handleQrScanCode(qrCodeFor(p.id))}>
                  <QrCode size={13} aria-hidden="true" />
                  <span>{displayName(p, lang)}</span>
                  {cartQuantity(p.id) > 0 && <strong>×{displayCount(cartQuantity(p.id), lang)}</strong>}
                </button>
              ))}
            </div>
            {scanStatus && (
              <div className={qrStyles.scanFeedback} role="status">
                <span>{scanStatus}</span>
              </div>
            )}
          </div>
        )}
      </div>

      <div className={styles.splitLayout}>
        {/* Invoice Panel */}
        <aside className={styles.ticketPanel} aria-labelledby="ticket-title-a">
          <div className={styles.sectionHeading}>
            <div>
              <h3 id="ticket-title-a">{isEn ? 'Current Invoice' : 'الفاتورة الحالية'}</h3>
              <p>
                {displayCount(lines.reduce((count, line) => count + line.quantity, 0), lang)}{' '}
                {isEn ? 'units' : 'قطعة'}
              </p>
            </div>
            <ReceiptText size={20} aria-hidden="true" />
          </div>

          <div className={styles.desktopCartLines}>
            <CartLines
              lines={displayLines}
              onQuantityChange={changeQuantity}
              onRemove={removeProduct}
              disabled={Boolean(sale)}
              variant={variant}
              lang={lang}
              lastScannedId={lastScannedId}
              stockMap={stock}
            />
          </div>

          <div className={styles.mobileCartSummary}>
            <CartLines
              lines={displayLines}
              onQuantityChange={changeQuantity}
              onRemove={removeProduct}
              compact
              disabled={Boolean(sale)}
              variant={variant}
              lang={lang}
              lastScannedId={lastScannedId}
              stockMap={stock}
            />
          </div>

          {couponPanel}
          <SummaryRows subtotal={subtotal} finalTotal={finalTotal} discountPercent={overallDiscountPercent} lang={lang} />
          <Button
            fullWidth
            icon={Check}
            onClick={appliedCoupon ? confirmSale : () => setReviewOpen(true)}
            disabled={!lines.length || Boolean(sale)}
          >
            {appliedCoupon
              ? (isEn ? 'Print Receipt' : 'طباعة الفاتورة')
              : (isEn ? 'Review Invoice' : 'مراجعة الفاتورة')}
          </Button>
        </aside>

        {/* Catalog / Scanner Panel */}
        <section className={styles.catalogPanel} aria-labelledby="catalog-title-a">
          <div className={styles.sectionHeading}>
            <div>
              <h3 id="catalog-title-a">{isEn ? 'Branch Products' : 'منتجات الفرع'}</h3>
            </div>
            <span className={styles.resultCount}>
              {displayCount(matchingProducts.length, lang)} {isEn ? 'items' : 'أصناف'}
            </span>
          </div>

          <SearchField
            id="pos-search-a"
            value={search}
            onChange={setSearch}
            placeholder={isEn ? 'Search branch product by name...' : 'ابحث باسم الصنف'}
          />

          <div className={styles.productRows}>
            {matchingProducts.map((product) => (
              <ProductRow
                key={product.id}
                product={product}
                inCart={lines.some((line) => line.product.id === product.id)}
                disabled={!canAddProduct(product)}
                onAdd={() => addProduct(product.id, 'manual')}
                lang={lang}
              />
            ))}
            {!matchingProducts.length ? <p className={styles.noResults}>{isEn ? 'No matching product found.' : 'ما لقينا صنف بهالاسم.'}</p> : null}
          </div>
        </section>
      </div>

      {notice ? <p className={styles.notice} role="status">{notice}</p> : null}

      {/* Mobile Continuous Camera QR Scanner Modal (uses shared Modal so Light & Dark themes stay 100% consistent) */}
      <Modal
        isOpen={mobileCameraOpen}
        onClose={() => setMobileCameraOpen(false)}
        title={isEn ? 'Continuous Mobile Camera Scan' : 'مسح QR المتتالي بكاميرا الهاتف'}
        size="md"
        footer={(
          <div style={{ display: 'grid', gap: '10px', width: '100%' }}>
            <div className={qrStyles.cameraRunningBar}>
              <span>
                {(() => {
                  const totalUnits = lines.reduce((c, l) => c + l.quantity, 0);
                  return isEn
                    ? `Invoice: ${totalUnits} ${totalUnits === 1 ? 'unit' : 'units'}`
                    : `الفاتورة الحالية: ${totalUnits} قطعة`;
                })()}
              </span>
              <strong>{displayMoney(finalTotal, lang)}</strong>
            </div>
            <Button fullWidth icon={Check} onClick={() => setMobileCameraOpen(false)}>
              {isEn ? 'Done Scanning, Return to Invoice' : 'إنهاء المسح والعودة للفاتورة'}
            </Button>
          </div>
        )}
      >
        <div style={{ display: 'grid', gap: '14px' }}>
          <div className={qrStyles.cameraViewfinder}>
            <ScanLine size={32} color="var(--color-gold-dark)" style={{ marginInline: 'auto' }} aria-hidden="true" />
            <p style={{ fontSize: '13px', color: 'var(--color-text-secondary)', margin: 0 }}>
              {isEn
                ? 'Camera stays open across scans. Tap any product below to simulate scanning multiple QR codes in a row.'
                : 'تبقى الكاميرا مفتوحة للمسح المتتالي. اضغط أي صنف أدناه لمحاكاة مسح عدة رموز QR متتالية قبل العودة للفاتورة.'}
            </p>
            <div className={qrStyles.scannerCardGrid}>
              {matchingProducts.map((product) => (
                <button
                  key={product.id}
                  type="button"
                  className={qrStyles.cameraCardBtn}
                  disabled={!canAddProduct(product)}
                  onClick={() => handleQrScanCode(qrCodeFor(product.id))}
                >
                  <small dir="ltr">{qrCodeFor(product.id)}</small>
                  <strong>{displayName(product, lang)}</strong>
                  <span>
                    {cartQuantity(product.id) > 0
                      ? (isEn ? `Scanned: ${cartQuantity(product.id)} (tap +1)` : `مضاف: ${cartQuantity(product.id)} (مسح متكرر +1)`)
                      : (isEn ? 'Tap to scan' : 'اضغط للمسح')}
                  </span>
                </button>
              ))}
            </div>
          </div>

          {scanStatus && (
            <div className={qrStyles.scanFeedback} role="status">
              <span>{scanStatus}</span>
            </div>
          )}
        </div>
      </Modal>

      <ReviewDialog
        isOpen={reviewOpen}
        onClose={() => setReviewOpen(false)}
        lines={lines}
        pricedLines={pricedLines}
        manualTotal={manualTotal}
        setManualTotal={setManualTotal}
        appliedCoupon={appliedCoupon}
        finalTotal={finalTotal}
        overallDiscountPercent={overallDiscountPercent}
        onConfirm={confirmSale}
        lang={lang}
      />
      <PrintDialog isOpen={printOpen} onClose={() => setPrintOpen(false)} sale={sale} lang={lang} locationName={locationName} />
    </div>
  );
}

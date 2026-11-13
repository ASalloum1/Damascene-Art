import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  ChevronDown,
  Minus,
  Plus,
  Printer,
  ReceiptText,
  ScanLine,
  Search,
  ShoppingBag,
  Store,
  TicketPercent,
  Trash2,
} from 'lucide-react';
import Button from '../components/ui/Button.jsx';
import Modal from '../components/ui/Modal.jsx';
import productContactSheet from '../assets/product-catalog-demo.png';
import { formatCurrency, toArabicNum } from '../utils/formatters.js';
import styles from './PosPrototypePage.module.css';

const DEMO_PRODUCTS = [
  { id: 'mosaic-box', name: 'صندوق موزاييك يدوي', category: 'صناديق', price: 480000, stock: 5, imageSprite: 'spriteMosaic' },
  { id: 'inlay-mirror', name: 'مرآة صغيرة مطعّمة', category: 'مرايا', price: 210000, stock: 4, imageSprite: 'spriteMirror' },
  { id: 'carved-box', name: 'علبة خشب محفورة', category: 'صناديق', price: 320000, stock: 3, imageSprite: 'spriteCarved' },
  { id: 'brass-candle', name: 'حامل شموع نحاسي', category: 'ديكور', price: 165000, stock: 6, imageSprite: 'spriteCandle' },
];

function SearchField({ id, value, onChange, placeholder = 'ابحث باسم الصنف' }) {
  return (
    <div className={styles.searchField}>
      <Search size={17} aria-hidden="true" />
      <label className="visually-hidden" htmlFor={id}>بحث عن صنف بالاسم</label>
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

function QuantityControls({ quantity, onChange, productName, disabled = false }) {
  return (
    <div className={styles.quantityControls} aria-label={'كمية ' + productName}>
      <button
        type="button"
        className={styles.quantityButton}
        onClick={() => onChange(quantity - 1)}
        disabled={disabled}
        aria-label={'إنقاص كمية ' + productName}
      >
        <Minus size={14} />
      </button>
      <span aria-live="polite">{toArabicNum(quantity)}</span>
      <button
        type="button"
        className={styles.quantityButton}
        onClick={() => onChange(quantity + 1)}
        disabled={disabled}
        aria-label={'زيادة كمية ' + productName}
      >
        <Plus size={14} />
      </button>
    </div>
  );
}

function ProductImage({ product, compact = false }) {
  return (
    <span className={compact ? styles.productPhotoCompact : styles.productPhoto}>
      <img
        className={product.image ? styles.integrationPhoto : styles.productSprite + ' ' + styles[product.imageSprite]}
        src={product.image || productContactSheet}
        alt={'صورة توضيحية لـ' + product.name}
      />
    </span>
  );
}

function CartLine({ line, onQuantityChange, onRemove, compact = false, disabled = false }) {
  return (
    <article className={compact ? styles.cartLineCompact : styles.cartLine}>
      <div className={styles.cartLineInfo}>
        <ProductImage product={line.product} compact />
        <div className={styles.cartLineDetails}>
          <h4>{line.product.name}</h4>
          <p>
            {toArabicNum(line.quantity)} × {formatCurrency(line.unitPrice)}
            {line.discountPercent ? <small className={styles.discountLabel}>حسم {line.discountPercent}</small> : null}
          </p>
        </div>
      </div>
      <div className={styles.cartLineActions}>
        <QuantityControls
          quantity={line.quantity}
          productName={line.product.name}
          onChange={onQuantityChange}
          disabled={disabled}
        />
        <strong>{formatCurrency(line.lineTotal)}</strong>
        <button
          type="button"
          className={styles.removeButton}
          onClick={onRemove}
          disabled={disabled}
          aria-label={'حذف ' + line.product.name + ' من الفاتورة'}
        >
          <Trash2 size={15} />
        </button>
      </div>
    </article>
  );
}

function EmptyCart() {
  return (
    <div className={styles.emptyCart}>
      <ShoppingBag size={20} aria-hidden="true" />
      <p>الفاتورة فاضية</p>
      <span>اختار قطعة من منتجات الفرع لتبدأ البيع.</span>
    </div>
  );
}

function CartLines({ lines, onQuantityChange, onRemove, compact = false, disabled = false }) {
  if (!lines.length) return <EmptyCart />;

  return (
    <div className={styles.cartLines}>
      {lines.map((line) => (
        <CartLine
          key={line.product.id}
          line={line}
          compact={compact}
          disabled={disabled}
          onQuantityChange={(quantity) => onQuantityChange(line.product.id, quantity)}
          onRemove={() => onRemove(line.product.id)}
        />
      ))}
    </div>
  );
}

function ProductRow({ product, inCart, onAdd, disabled }) {
  return (
    <article className={styles.productRow}>
      <ProductImage product={product} compact />
      <div className={styles.productRowInfo}>
        <h4>{product.name}</h4>
        <span>{product.category} · المتاح تجريبياً {toArabicNum(product.stock)}</span>
      </div>
      <strong className={styles.productPrice}>{formatCurrency(product.price)}</strong>
      <Button
        variant="outline"
        size="sm"
        icon={Plus}
        onClick={onAdd}
        disabled={disabled}
        aria-label={'إضافة ' + product.name}
      >
        {inCart ? 'إضافة أخرى' : 'إضافة'}
      </Button>
    </article>
  );
}


function SummaryRows({ subtotal, finalTotal, discountPercent }) {
  return (
    <div className={styles.summaryRows}>
      <div>
        <span>مجموع البنود</span>
        <strong>{formatCurrency(subtotal)}</strong>
      </div>
      <div className={styles.summaryTotal}>
        <span>إجمالي الفاتورة</span>
        <div>
          <strong>{formatCurrency(finalTotal)}</strong>
          {discountPercent ? <small>حسم إجمالي {discountPercent}</small> : null}
        </div>
      </div>
    </div>
  );
}

function SaleLayout({
  products, lines, subtotal, finalTotal, discountPercent, search, setSearch, onAdd, onQuantityChange,
  onRemove, onReview, couponPanel, appliedCoupon, disabledProduct, cartDisabled,
}) {
  const quickProducts = products.slice(0, 2);

  return (
    <div className={styles.splitLayout}>
      <aside className={styles.ticketPanel} aria-labelledby="ticket-title-a">
        <section className={styles.mobileCatalogQuickAdd} aria-label="إضافة سريعة من الكتالوج">
          <strong>أضف قطعة من الكتالوج</strong>
          <SearchField
            id="search-a-mobile"
            value={search}
            onChange={setSearch}
            placeholder="اكتب اسم الصنف"
          />
          <div className={styles.mobileQuickProducts} aria-live="polite">
            {quickProducts.map((product) => (
              <button
                key={product.id}
                type="button"
                className={styles.mobileQuickProduct}
                onClick={() => onAdd(product.id)}
                disabled={disabledProduct(product)}
                aria-label={'إضافة ' + product.name}
              >
                <span>{product.name}</span>
                <strong>{formatCurrency(product.price)}</strong>
                <Plus size={15} aria-hidden="true" />
              </button>
            ))}
            {!products.length ? <p className={styles.noResults}>ما لقينا صنف بهالاسم.</p> : null}
          </div>
        </section>

        <div className={styles.sectionHeading}>
          <div>
            <h3 id="ticket-title-a">الفاتورة الحالية</h3>
            <p>{toArabicNum(lines.reduce((count, line) => count + line.quantity, 0))} قطعة</p>
          </div>
          <ReceiptText size={20} aria-hidden="true" />
        </div>
        <div className={styles.desktopCartLines}>
          <CartLines lines={lines} onQuantityChange={onQuantityChange} onRemove={onRemove} disabled={cartDisabled} />
        </div>
        <div className={styles.mobileCartSummary}>
          <div className={styles.mobileSummaryLines}>
            {lines.map((line) => (
              <div className={styles.mobileSummaryLine} key={line.product.id}>
                <span>{line.product.name} × {toArabicNum(line.quantity)}</span>
                <strong>{formatCurrency(line.lineTotal)}</strong>
              </div>
            ))}
            {!lines.length ? <p>الفاتورة فاضية.</p> : null}
          </div>
          <details className={styles.mobileEditCart}>
            <summary>تعديل الكميات أو حذف صنف</summary>
            <CartLines lines={lines} onQuantityChange={onQuantityChange} onRemove={onRemove} compact disabled={cartDisabled} />
          </details>
        </div>
        {couponPanel}
        <SummaryRows subtotal={subtotal} finalTotal={finalTotal} discountPercent={discountPercent} />
        <Button
          fullWidth
          icon={Check}
          onClick={onReview}
          disabled={!lines.length || cartDisabled}
        >
          {appliedCoupon ? 'طباعة الفاتورة' : 'مراجعة الفاتورة'}
        </Button>
      </aside>

      <section className={styles.catalogPanel} aria-labelledby="catalog-title-a">
        <div className={styles.sectionHeading}>
          <div>
            <h3 id="catalog-title-a">منتجات الفرع</h3>
          </div>
          <span className={styles.resultCount}>{toArabicNum(products.length)} أصناف</span>
        </div>
        <SearchField id="search-a" value={search} onChange={setSearch} />
        <div className={styles.productRows}>
          {products.map((product) => (
            <ProductRow
              key={product.id}
              product={product}
              inCart={lines.some((line) => line.product.id === product.id)}
              disabled={disabledProduct(product)}
              onAdd={() => onAdd(product.id)}
            />
          ))}
          {!products.length ? <p className={styles.noResults}>ما لقينا صنف بهالاسم.</p> : null}
        </div>
      </section>
    </div>
  );
}

function ScannerExperiment({ value, setValue, message, onScan }) {
  return (
    <details className={styles.scannerExperiment}>
      <summary>
        <span><ScanLine size={17} aria-hidden="true" /> تجربة اختيارية لقارئ الملصق</span>
        <ChevronDown size={16} aria-hidden="true" />
      </summary>
      <div className={styles.scannerBody}>
        <p>مطابقة الكتالوج بالاسم، وما بتتطلب رمزاً. هاد مثال لمسح تجريبي فقط.</p>
        <div className={styles.scannerControls}>
          <label className="visually-hidden" htmlFor="scanner-test">رمز الملصق التجريبي</label>
          <input
            id="scanner-test"
            value={value}
            onChange={(event) => setValue(event.target.value)}
            placeholder="TEST-MOSAIC-01"
          />
          <Button variant="outline" size="sm" onClick={onScan}>محاكاة المسح</Button>
        </div>
        {message ? <p className={styles.scannerMessage} role="status">{message}</p> : null}
      </div>
    </details>
  );
}

function discountPercentLabel(basePrice, currentPrice, precision = 1) {
  if (basePrice <= 0 || currentPrice >= basePrice) return null;
  const scale = 10 ** precision;
  const percentage = Math.floor(((basePrice - currentPrice) / basePrice) * 100 * scale) / scale;
  if (percentage <= 0) return null;
  const displayValue = percentage.toFixed(precision).replace(/\.?0+$/, '').replace('.', '٫');
  return toArabicNum(displayValue) + '٪';
}

function ReviewDialog({
  isOpen, onClose, lines, pricedLines, manualTotal,
  setManualTotal, appliedCoupon,
  finalTotal,
  overallDiscountPercent, onConfirm,
}) {

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="راجع أسعار الفاتورة"
      size="xl"
      closeOnBackdrop={false}
      footer={(
        <div className={styles.modalActions}>
          <button type="button" className={styles.textButton} onClick={onClose}>رجوع للتجميع</button>
          <Button icon={Check} onClick={onConfirm} disabled={!lines.length}>تثبيت الفاتورة</Button>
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
                <h3>{line.product.name}</h3>
                <span>الأساسي {formatCurrency(line.product.price)} للوحدة</span>
                {pricedLine.discountPercent ? (
                  <span className={styles.discountLabel}>حسم القطعة {pricedLine.discountPercent}</span>
                ) : null}
              </div>
              <label className={styles.moneyField}>
                <span>سعر الوحدة بعد المفاصلة <small>(اختياري)</small></span>
                <span className={styles.moneyInputWrap}>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    inputMode="numeric"
                    value={line.negotiatedUnitPrice}
                    onChange={(event) => line.onNegotiatedPrice(event.target.value)}
                    placeholder="اتركه كما هو"
                  />
                  <small>$</small>
                </span>
              </label>
              <div className={styles.reviewLineTotal}>
                <span className={styles.reviewQuantity}>الكمية {toArabicNum(line.quantity)}</span>
                <strong>{formatCurrency(pricedLine.finalLineTotal)}</strong>
              </div>
              </div>
            );
          })}
        </div>

        <section className={styles.settlement} aria-label="ملخص الفاتورة">
          <div className={styles.settlementTotal}>
            <h3>إجمالي الفاتورة</h3>
            <strong>{formatCurrency(finalTotal)}</strong>
          </div>
          <div className={styles.settlementDetails}>
          {overallDiscountPercent ? <p className={styles.settlementDiscount}>الحسم الإجمالي عن أسعار الكتالوج {overallDiscountPercent}</p> : null}
          {!appliedCoupon ? (
            <div className={styles.settlementEditor}>
              <label className="visually-hidden" htmlFor="agreed-invoice-total">الإجمالي المتفق عليه</label>
              <div className={styles.agreedTotalEntry}>
                <span className={styles.moneyInputWrap}>
                  <input id="agreed-invoice-total" type="number" min="0" step="1" inputMode="numeric" value={manualTotal} onChange={(event) => setManualTotal(event.target.value)} placeholder="تعديل الإجمالي (اختياري)" />
                  <small>$</small>
                </span>
                {manualTotal !== '' ? <button type="button" className={styles.textButton} aria-label="إعادة لمجموع القطع" onClick={() => setManualTotal('')}>مسح</button> : null}
              </div>
            </div>
          ) : null}
          </div>
        </section>
      </div>
    </Modal>
  );
}

function PrintDialog({ isOpen, onClose, sale }) {
  if (!sale) return null;
  const itemTotal = sale.lines.reduce((total, line) => total + line.finalLineTotal, 0);
  const invoiceAdjustment = sale.finalTotal - itemTotal;

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="الفاتورة التجريبية"
      size="md"
      footer={(
        <div className={styles.modalActions}>
          <button type="button" className={styles.textButton} onClick={onClose}>إغلاق</button>
          <Button icon={Printer} onClick={() => window.print()}>طباعة الفاتورة</Button>
        </div>
      )}
    >
      <div className={styles.printSheet}>
        <div className={styles.printBrand}>
          <h2>الفن الدمشقي</h2>
          <p>فرع دمشق القديمة</p>
        </div>
        <div className={styles.printMeta}>
          <span>فاتورة بيع حضوري</span>
          <span>رقم {sale.number}</span>
          <span>{sale.date}</span>
        </div>
        <div className={styles.printLines}>
          {sale.lines.map((line) => (
            <div className={styles.printLine} key={line.product.id}>
              <span>
                {line.product.name} × {toArabicNum(line.quantity)}
                {line.discountPercent ? <small>حسم القطعة {line.discountPercent}</small> : null}
              </span>
              <strong>{formatCurrency(line.finalLineTotal)}</strong>
            </div>
          ))}
          {invoiceAdjustment !== 0 ? (
            <div className={styles.printLine}>
              <span>{sale.adjustmentLabel}</span>
              <strong>{formatCurrency(Math.abs(invoiceAdjustment))}</strong>
            </div>
          ) : null}
        </div>
        <div className={styles.printTotal}>
          <span>
            إجمالي الفاتورة
            {sale.discountPercent ? <small>الحسم عن أسعار الكتالوج {sale.discountPercent}</small> : null}
          </span>
          <strong>{formatCurrency(sale.finalTotal)}</strong>
        </div>
        <p className={styles.printThankYou}>شكراً لزيارتكم</p>
        <small>معاينة تجريبية ببيانات محلية غير محفوظة.</small>
      </div>
    </Modal>
  );
}

export default function PosPrototypePage({ products = DEMO_PRODUCTS, onSale, locationName = 'فرع دمشق القديمة' }) {
  const [search, setSearch] = useState('');
  const [cart, setCart] = useState(onSale ? [] : [
    { productId: 'mosaic-box', quantity: 1, negotiatedUnitPrice: '' },
    { productId: 'inlay-mirror', quantity: 1, negotiatedUnitPrice: '' },
  ]);
  const [localStock, setStock] = useState(() => Object.fromEntries(products.map((product) => [product.id, product.stock])));
  const stock = onSale ? Object.fromEntries(products.map(product => [product.id, product.stock])) : localStock;
  const [manualTotal, setManualTotal] = useState('');
  const [couponCode, setCouponCode] = useState('');
  const [appliedCoupon, setAppliedCoupon] = useState(null);
  const [couponError, setCouponError] = useState('');
  const [hasOpenedReview, setHasOpenedReview] = useState(false);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [printOpen, setPrintOpen] = useState(false);
  const [sale, setSale] = useState(null);
  const [saleSequence, setSaleSequence] = useState(142);
  const [scannerValue, setScannerValue] = useState('');
  const [scannerMessage, setScannerMessage] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    const url = new URL(window.location.href);
    if (!onSale) url.searchParams.delete('variant');
    window.history.replaceState({}, '', url);
    document.body.classList.add('pos-prototype-active');
    return () => document.body.classList.remove('pos-prototype-active');
  }, [onSale]);

  const lines = useMemo(() => cart.map((item) => {
    const product = products.find((entry) => entry.id === item.productId);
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
  }), [cart, products]);
  const bargainingSubtotal = lines.reduce((total, line) => total + line.lineTotal, 0);
  const manualAmount = manualTotal === '' ? null : Number(manualTotal);
  const pricedLines = lines.map((line) => {
    const finalUnitPrice = line.unitPrice;
    return {
      ...line,
      finalUnitPrice,
      finalLineTotal: finalUnitPrice * line.quantity,
      discountPercent: discountPercentLabel(line.product.price, finalUnitPrice),
    };
  });
  const subtotal = bargainingSubtotal;
  const finalTotal = appliedCoupon
    ? Math.round(bargainingSubtotal * (1 - (appliedCoupon.value / 100)))
    : manualAmount === null
      ? bargainingSubtotal
      : manualAmount;
  const originalSubtotal = lines.reduce((total, line) => total + (line.product.price * line.quantity), 0);
  const overallDiscountPercent = discountPercentLabel(originalSubtotal, finalTotal, 2);
  const displayLines = pricedLines.map((line) => ({
    ...line,
    unitPrice: line.finalUnitPrice,
    lineTotal: line.finalLineTotal,
  }));
  const matchingProducts = products
    .filter((product) => !search.trim() || product.name.includes(search.trim()))
    .map((product) => ({ ...product, stock: stock[product.id] }));

  const cartQuantity = (productId) => cart.find((line) => line.productId === productId)?.quantity || 0;
  const canAddProduct = (product) => !sale && cartQuantity(product.id) < (stock[product.id] || 0);

  function addProduct(productId) {
    if (sale) return;
    const available = stock[productId] || 0;
    const currentQuantity = cartQuantity(productId);
    if (currentQuantity >= available) {
      setNotice('وصلت للكمية المتاحة تجريبياً من هالصنف.');
      return;
    }
    setNotice('');
    setCart((current) => {
      const existing = current.find((line) => line.productId === productId);
      if (existing) {
        return current.map((line) => line.productId === productId
          ? { ...line, quantity: line.quantity + 1 }
          : line);
      }
      return [...current, { productId, quantity: 1, negotiatedUnitPrice: '' }];
    });
  }

  function changeQuantity(productId, quantity) {
    if (sale) return;
    if (quantity <= 0) {
      setCart((current) => current.filter((line) => line.productId !== productId));
      return;
    }
    if (quantity > (stock[productId] || 0)) {
      setNotice('الكمية أكبر من الرصيد التجريبي المتاح بالفرع.');
      return;
    }
    setNotice('');
    setCart((current) => current.map((line) => line.productId === productId
      ? { ...line, quantity }
      : line));
  }

  function removeProduct(productId) {
    if (sale) return;
    setCart((current) => current.filter((line) => line.productId !== productId));
  }

  function applyDemoCoupon() {
    if (couponCode.trim().toUpperCase() !== 'REL20') {
      setCouponError('الكود غير صالح. للتجربة استخدم REL20.');
      return;
    }
    setManualTotal('');
    setCart((current) => current.map((line) => ({ ...line, negotiatedUnitPrice: '' })));
    setAppliedCoupon({ code: 'REL20', type: 'percentage', value: 20 });
    setCouponError('');
  }

  function removeDemoCoupon() {
    setAppliedCoupon(null);
    setCouponError('');
  }

  function openReview() {
    if (!cart.length || sale) return;
    if (!hasOpenedReview && cart.some((line) => line.productId === 'mosaic-box') && cart.some((line) => line.productId === 'inlay-mirror')) {
      setCart((current) => current.map((line) => line.productId === 'mosaic-box'
        ? { ...line, negotiatedUnitPrice: line.negotiatedUnitPrice || '455000' }
        : line));
      setManualTotal('640000');
      setHasOpenedReview(true);
    }
    setReviewOpen(true);
  }

  function simulateScan() {
    if (sale) {
      setScannerMessage('البيع مثبت. ابدأ بيعاً جديداً لتجربة الإضافة.');
      return;
    }
    if (scannerValue.trim().toUpperCase() === 'TEST-MOSAIC-01') {
      addProduct('mosaic-box');
      setScannerMessage('انضاف صندوق الموزاييك عبر مسح تجريبي.');
      return;
    }
    setScannerMessage('للتجربة استخدم TEST-MOSAIC-01، والبحث بالاسم هو المسار المعتمد.');
  }

  function confirmSale() {
    if (!cart.length || sale) return;
    if (cart.some(line => line.quantity > (stock[line.productId] || 0))) {
      setNotice('تغيّر الرصيد المتاح. راجع الكميات قبل تثبيت الفاتورة.');
      setReviewOpen(false);
      return;
    }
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
      number: 'POS-' + toArabicNum(String(saleSequence).padStart(3, '0')),
      date: '١٠ تشرين الثاني ٢٠٢٦',
      lines: saleLines,
      subtotal: bargainingSubtotal,
      originalSubtotal,
      finalTotal,
      discountPercent: overallDiscountPercent,
      adjustmentLabel: appliedCoupon
        ? 'كوبون ' + appliedCoupon.code + ' على الإجمالي'
        : invoiceAdjustment < 0
          ? 'حسم إجمالي'
          : 'تعديل إجمالي',
    };
    setStock((current) => ({
      ...current,
      ...Object.fromEntries(cart.map((line) => [line.productId, current[line.productId] - line.quantity])),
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
    setHasOpenedReview(false);
    setNotice('');
  }

  return (
    <div className={styles.prototypePage} dir="rtl">
      <header className={styles.pageHeading}>
        <div>
          <h2>البيع الحضوري</h2>
        </div>
        <div className={styles.branchContext}>
          <Store size={17} aria-hidden="true" />
          <span>{locationName}</span>
        </div>
      </header>

      <div className={styles.demoNotice}>
        <strong>نموذج تجريبي</strong>
        <span>المنتجات والأسعار والصور والرصيد للتوضيح فقط، وكل التغييرات بالذاكرة.</span>
      </div>

      {sale ? (
        <div className={styles.completionNotice} role="status">
          <div>
            <strong>تم تثبيت البيع التجريبي {sale.number}</strong>
            <span>نقص رصيد الفرع التجريبي حسب القطع المباعة.</span>
          </div>
          <div className={styles.completionActions}>
            <Button variant="outline" icon={Printer} onClick={() => setPrintOpen(true)}>عرض الفاتورة للطباعة</Button>
            <button type="button" className={styles.textButton} onClick={startNewSale}>بيع جديد</button>
          </div>
        </div>
      ) : null}

        <SaleLayout
          products={matchingProducts}
          lines={displayLines}
          subtotal={subtotal}
          finalTotal={finalTotal}
          discountPercent={overallDiscountPercent}
          search={search}
          setSearch={setSearch}
          onAdd={addProduct}
          onQuantityChange={changeQuantity}
          onRemove={removeProduct}
          onReview={appliedCoupon ? confirmSale : openReview}
          appliedCoupon={appliedCoupon}
          couponPanel={(        <section className={styles.couponPanel} aria-labelledby="coupon-title">
          <div className={styles.couponHeading}>
            <div>
              <h3 id="coupon-title">كوبون خصم</h3>
              <span>اختياري</span>
            </div>
            {appliedCoupon ? (
              <button type="button" className={styles.textButton} onClick={removeDemoCoupon}>إزالة الكوبون</button>
            ) : null}
          </div>
          <div className={styles.couponEntry}>
            <label className="visually-hidden" htmlFor="coupon-code">رمز الكوبون</label>
            <input
              id="coupon-code"
              type="text"
              value={couponCode}
              onChange={(event) => setCouponCode(event.target.value)}
              placeholder="جرّب REL20"
              autoComplete="off"
              disabled={Boolean(appliedCoupon)}
            />
            <Button
              variant="outline"
              size="sm"
              icon={TicketPercent}
              onClick={applyDemoCoupon}
              disabled={Boolean(appliedCoupon)}
            >
              تطبيق الكوبون
            </Button>
          </div>
          {couponError ? <p className={styles.couponError} role="alert">{couponError}</p> : null}
          {appliedCoupon ? (
            <>
              <p className={styles.couponApplied} role="status">
                {appliedCoupon.code}: حسم {toArabicNum(appliedCoupon.value)}٪ على إجمالي الفاتورة.
              </p>
              <small className={styles.couponDemoNote}>كوبون تجريبي محلي. لا يجتمع مع الإجمالي اليدوي ولا يُعاد تطبيقه على الإجمالي.</small>
            </>
          ) : null}
        </section>

          )}
          disabledProduct={(product) => !canAddProduct(product)}
          cartDisabled={Boolean(sale)}
        />
      {notice ? <p className={styles.notice} role="status">{notice}</p> : null}

      <ScannerExperiment
        value={scannerValue}
        setValue={setScannerValue}
        message={scannerMessage}
        onScan={simulateScan}
      />

      <ReviewDialog
        isOpen={reviewOpen}
        onClose={() => setReviewOpen(false)}
        lines={lines}
        pricedLines={pricedLines}
        bargainingSubtotal={bargainingSubtotal}
        manualTotal={manualTotal}
        setManualTotal={setManualTotal}
        couponCode={couponCode}
        setCouponCode={setCouponCode}
        appliedCoupon={appliedCoupon}
        couponError={couponError}
        onApplyCoupon={applyDemoCoupon}
        onRemoveCoupon={removeDemoCoupon}
        finalTotal={finalTotal}
        overallDiscountPercent={overallDiscountPercent}
        onConfirm={confirmSale}
      />
      <PrintDialog isOpen={printOpen} onClose={() => setPrintOpen(false)} sale={sale} />
    </div>
  );
}

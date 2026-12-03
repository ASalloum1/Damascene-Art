import { useEffect, useMemo, useRef, useState } from 'react';
import { Camera, Check, Minus, Package, Plus, Printer, Search, Store, Trash2 } from 'lucide-react';
import { useAuthPreferences } from '../../../shared/authPreferencesContext.js';
import Button from '../components/ui/Button.jsx';
import Modal from '../components/ui/Modal.jsx';
import { useToast } from '../components/ui/toastContext.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useStoreManager } from '../context/StoreManagerContext.jsx';
import { formatCurrency, formatDate, formatTime, toArabicNum } from '../utils/formatters.js';
import { resolveImageUrl } from '../utils/imageUrl.js';
import PosCameraScannerModal from './PosCameraScannerModal.jsx';
import styles from './PosSalesPage.module.css';

function confirmationKey() {
  return window.crypto.randomUUID();
}

function lineSubtotal(line) {
  const unitPrice = line.unitPrice === '' ? Number(line.product.price) : Number(line.unitPrice);
  return Math.round(unitPrice * line.quantity * 100) / 100;
}

function displayCurrency(amount, english) {
  if (!english) return formatCurrency(amount);
  if (amount === null || amount === undefined || Number.isNaN(Number(amount))) return '—';
  return `${Number(amount).toLocaleString('en-US')} $`;
}

function displayNumber(value, english) {
  return english ? String(value) : toArabicNum(value);
}

function ProductPhoto({ product }) {
  const [failed, setFailed] = useState(false);
  const src = resolveImageUrl(product.image);
  return <span className={styles.productPhoto}>{src && !failed
    ? <img src={src} alt="" onError={() => setFailed(true)} />
    : <Package size={22} aria-label={`لا توجد صورة لـ ${product.name}`} />}</span>;
}

function ReviewDialog({
  isOpen,
  onClose,
  lines,
  updateLinePrice,
  manualTotal,
  setManualTotal,
  subtotal,
  total,
  isConfirming,
  error,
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
          <Button variant="ghost" onClick={onClose} disabled={isConfirming}>{english ? 'Back to editing' : 'العودة للتعديل'}</Button>
          <Button icon={Check} onClick={onConfirm} loading={isConfirming}>{english ? 'Confirm sale' : 'تثبيت البيع'}</Button>
        </div>
      )}
    >
      <div className={styles.reviewContent}>
        <p className={styles.reviewHint}>{english ? 'Review each line price, then enter the agreed total if it differs from the sum.' : 'راجع سعر كل بند، ثم أدخل الإجمالي المتفق عليه إن اختلف عن المجموع.'}</p>
        <div className={styles.reviewLines} aria-label={english ? 'Invoice items' : 'بنود الفاتورة'}>
          {lines.map((line) => (
            <div className={styles.reviewLine} key={line.product.id}>
              <div className={styles.reviewProduct}>
                <h3>{line.product.name}</h3>
                <span>{english ? `Catalog price ${displayCurrency(line.product.price, english)}` : `سعر الكتالوج ${displayCurrency(line.product.price, english)}`}</span>
              </div>
              <label className={styles.moneyField}>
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
              </label>
              <div className={styles.reviewLineTotal}>
                <span>{english ? `Quantity ${displayNumber(line.quantity, english)}` : `الكمية ${displayNumber(line.quantity, english)}`}</span>
                <strong>{displayCurrency(lineSubtotal(line), english)}</strong>
              </div>
            </div>
          ))}
        </div>

        <section className={styles.reviewTotals} aria-label={english ? 'Invoice total' : 'إجمالي الفاتورة'}>
          <div>
            <span>{english ? 'Items after price review' : 'مجموع البنود بعد مراجعة الأسعار'}</span>
            <strong>{displayCurrency(subtotal, english)}</strong>
          </div>
          <label className={styles.moneyField} htmlFor="agreed-invoice-total">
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
          </label>
          <div className={styles.finalTotal}>
            <span>{english ? 'Final total' : 'الإجمالي النهائي'}</span>
            <strong>{displayCurrency(total, english)}</strong>
          </div>
        </section>
        {error ? <p className={styles.errorMessage} role="alert">{error}</p> : null}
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
        disabled={line.quantity <= 1}
      >
        <Minus size={14} aria-hidden="true" />
      </button>
      <span aria-live="polite">{displayNumber(line.quantity, english)}</span>
      <button
        type="button"
        aria-label={english ? `Increase ${line.product.name} quantity` : `زيادة كمية ${line.product.name}`}
        onClick={() => onChange(line.quantity + 1)}
        disabled={line.quantity >= line.product.available_quantity}
      >
        <Plus size={14} aria-hidden="true" />
      </button>
    </div>
  );
}

function SaleReceipt({ sale, onNewSale, english }) {
  return (
    <section className={styles.receiptPanel} aria-labelledby="confirmed-sale-title">
      <div className={styles.confirmationBanner} role="status">
        <div>
          <strong>{english ? `Sale ${sale.sale_number} confirmed` : `تم تثبيت البيع ${sale.sale_number}`}</strong>
          <span>{english ? 'Branch stock and treasury were updated.' : 'تم تحديث رصيد الفرع والخزينة.'}</span>
        </div>
        <div className={styles.receiptActions}>
          <Button variant="outline" icon={Printer} onClick={() => window.print()}>{english ? 'Print receipt' : 'طباعة الفاتورة'}</Button>
          <Button variant="ghost" onClick={onNewSale}>{english ? 'New sale' : 'بيع جديد'}</Button>
        </div>
      </div>

      <article className={styles.printReceipt} aria-label={english ? 'Confirmed sale receipt' : 'فاتورة البيع المؤكد'}>
        <header className={styles.receiptHeader}>
          <div>
            <h2 id="confirmed-sale-title">الفن الدمشقي</h2>
            <p>{sale.store.name}</p>
          </div>
          <div className={styles.receiptMeta}>
            <strong>{english ? 'In-store sale receipt' : 'فاتورة بيع حضوري'}</strong>
            <span>{english ? `Number ${sale.sale_number}` : `رقم ${sale.sale_number}`}</span>
            <span>{english ? new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(sale.confirmed_at)) : `${formatDate(sale.confirmed_at)} · ${formatTime(sale.confirmed_at)}`}</span>
          </div>
        </header>

        <div className={styles.receiptLines}>
          {sale.items.map((line) => (
            <div className={styles.receiptLine} key={`${line.product_id}-${line.product_name}`}>
              <div>
                <strong>{line.product_name}</strong>
                <span>{displayNumber(line.quantity, english)} × {displayCurrency(line.unit_price, english)}</span>
              </div>
              <strong>{displayCurrency(line.line_total, english)}</strong>
            </div>
          ))}
        </div>

        <div className={styles.receiptSubtotal}>
          <span>{english ? 'Subtotal' : 'مجموع البنود'}</span>
          <strong>{displayCurrency(sale.subtotal, english)}</strong>
        </div>
        <div className={styles.receiptTotal}>
          <span>{english ? 'Collected total' : 'المبلغ المقبوض'}</span>
          <strong>{displayCurrency(sale.total, english)}</strong>
        </div>
        <p className={styles.receiptThanks}>{english ? 'Thank you for visiting' : 'شكراً لزيارتكم'}</p>
      </article>
    </section>
  );
}

export default function PosSalesPage({ onNavigate }) {
  const { preferences } = useAuthPreferences();
  const english = preferences.language === 'en';
  const { request } = useStoreManager();
  const { storeName } = useAuth();
  const { showToast } = useToast();
  const [search, setSearch] = useState('');
  const [products, setProducts] = useState([]);
  const [isSearching, setIsSearching] = useState(false);
  const [catalogError, setCatalogError] = useState('');
  const [cart, setCart] = useState([]);
  const [manualTotal, setManualTotal] = useState('');
  const [reviewOpen, setReviewOpen] = useState(false);
  const [isConfirming, setIsConfirming] = useState(false);
  const [confirmationError, setConfirmationError] = useState('');
  const [sale, setSale] = useState(null);
  const [currentConfirmationKey, setCurrentConfirmationKey] = useState(confirmationKey);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [showCameraButton, setShowCameraButton] = useState(() => window.matchMedia('(max-width: 760px)').matches);
  const scannerActionRef = useRef(null);
  const searchValueRef = useRef(search);
  const cartRef = useRef(cart);
  searchValueRef.current = search;
  cartRef.current = cart;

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
    setCatalogError('');
    request('posProducts', term, controller.signal)
      .then((data) => setProducts(data?.products || []))
      .catch((error) => {
        if (error?.name === 'AbortError') return;
        console.error('PosSalesPage.searchProducts: failed', { status: error?.status });
        setProducts([]);
        setCatalogError(english ? 'Could not search products. Try again.' : 'تعذّر البحث عن المنتجات، حاول مرة أخرى.');
      })
      .finally(() => {
        if (!controller.signal.aborted) setIsSearching(false);
      });

    return () => controller.abort();
  }, [english, request, search, sale]);

  const subtotal = useMemo(
    () => cart.reduce((sum, line) => sum + lineSubtotal(line), 0),
    [cart],
  );
  const total = manualTotal === '' ? subtotal : Number(manualTotal);
  const itemCount = cart.reduce((sum, line) => sum + line.quantity, 0);

  function addProduct(product) {
    setCart((current) => {
      const existing = current.find((line) => line.product.id === product.id);
      if (existing) {
        if (existing.quantity >= product.available_quantity) return current;
        return current.map((line) => line.product.id === product.id
          ? { ...line, product, quantity: line.quantity + 1 }
          : line);
      }

      if (product.available_quantity < 1) return current;
      return [...current, { product, quantity: 1, unitPrice: '' }];
    });
  }

  async function handleScannedCode(rawCode) {
    if (sale) return;
    const code = String(rawCode).trim().toUpperCase();
    if (!/^QR-DA-\d{3,}$/.test(code)) return;

    try {
      const result = await request('posProducts', code);
      const product = result?.products?.find((item) => item.qr_code?.toUpperCase() === code);
      if (!product) {
        showToast({ message: english ? 'No sellable branch product matches this QR code.' : 'لا يوجد صنف مطابق لهذا الرمز ومتاح للبيع في الفرع.', type: 'warning' });
        return;
      }
      const existing = cartRef.current.find((line) => line.product.id === product.id);
      if (product.available_quantity < 1 || existing?.quantity >= product.available_quantity) {
        showToast({ message: english ? 'The available branch quantity has been reached.' : 'وصلت إلى الكمية المتاحة في الفرع.', type: 'warning' });
        return;
      }
      addProduct(product);
    } catch (error) {
      console.error('PosSalesPage.handleScannedCode: product lookup failed', { status: error?.status });
      showToast({ message: english ? 'Could not read this product code. Try again.' : 'تعذّر العثور على الصنف بهذا الرمز، حاول مرة أخرى.', type: 'error' });
    }
  }

  scannerActionRef.current = handleScannedCode;

  useEffect(() => {
    let buffer = '';
    let lastKeyAt = 0;
    let searchBeforeScan = '';

    function captureScannerInput(event) {
      if (event.ctrlKey || event.metaKey || event.altKey || event.repeat) return;
      if (event.key === 'Enter') {
        const code = buffer.trim();
        buffer = '';
        lastKeyAt = 0;
        if (/^QR-DA-\d{3,}$/i.test(code)) {
          event.preventDefault();
          event.stopImmediatePropagation();
          scannerActionRef.current?.(code);
          searchValueRef.current = searchBeforeScan;
          setSearch(searchBeforeScan);
        }
        return;
      }
      if (event.key.length !== 1) {
        buffer = '';
        lastKeyAt = 0;
        return;
      }

      const now = performance.now();
      if (!buffer || now - lastKeyAt > 120) {
        buffer = '';
        searchBeforeScan = searchValueRef.current;
      }
      lastKeyAt = now;
      buffer += event.key;
      if (buffer.length > 32) buffer = '';
      if (/^QR-DA-/i.test(buffer)) event.preventDefault();
    }

    document.addEventListener('keydown', captureScannerInput, true);
    return () => document.removeEventListener('keydown', captureScannerInput, true);
  }, []);

  function changeQuantity(productId, quantity) {
    setCart((current) => current.map((line) => line.product.id === productId
      ? { ...line, quantity: Math.min(line.product.available_quantity, Math.max(1, quantity)) }
      : line));
  }

  function updateLinePrice(productId, unitPrice) {
    setCart((current) => current.map((line) => line.product.id === productId
      ? { ...line, unitPrice }
      : line));
  }

  function removeProduct(productId) {
    setCart((current) => current.filter((line) => line.product.id !== productId));
  }

  async function confirmSale() {
    if (!cart.length || isConfirming) return;
    setIsConfirming(true);
    setConfirmationError('');

    const payload = {
      confirmation_key: currentConfirmationKey,
      items: cart.map((line) => ({
        product_id: line.product.id,
        quantity: line.quantity,
        ...(line.unitPrice === '' ? {} : { unit_price: Number(line.unitPrice) }),
      })),
      ...(manualTotal === '' ? {} : { final_total: Number(manualTotal) }),
    };

    try {
      const data = await request('createPosSale', payload);
      setSale(data.sale);
      setReviewOpen(false);
      showToast({ message: english ? `Sale ${data.sale.sale_number} confirmed.` : `تم تثبيت البيع ${data.sale.sale_number}`, type: 'success' });
    } catch (error) {
      console.error('PosSalesPage.confirmSale: failed', { status: error?.status });
      const message = error?.status === 409
        ? error.body?.message || (english ? 'Available stock changed. Review the quantity and try again.' : 'تغير الرصيد المتاح؛ راجع الكمية ثم حاول مرة أخرى.')
        : error?.status === 422
          ? (english ? 'Check the entered prices and quantities, then try again.' : 'تحقق من الأسعار والكمية المدخلة ثم حاول مرة أخرى.')
          : (english ? 'Could not confirm the sale. Try again.' : 'تعذّر تثبيت البيع، حاول مرة أخرى.');
      setConfirmationError(message);
    } finally {
      setIsConfirming(false);
    }
  }

  function startNewSale() {
    setSale(null);
    setCart([]);
    setSearch('');
    setManualTotal('');
    setReviewOpen(false);
    setConfirmationError('');
    setCurrentConfirmationKey(confirmationKey());
  }

  const cartList = <ul className={styles.cartLines} aria-label={english ? 'Products in invoice' : 'المنتجات المضافة للفاتورة'}>
    {cart.map((line) => (
      <li className={styles.cartLine} key={line.product.id}>
        <div className={styles.cartLineInfo}><strong>{line.product.name}</strong><span>{displayCurrency(line.product.price, english)} {english ? 'each' : 'للوحدة'}</span></div>
        <div className={styles.cartLineActions}>
          <QuantityControl line={line} english={english} onChange={(quantity) => changeQuantity(line.product.id, quantity)} />
          <strong>{displayCurrency(lineSubtotal(line), english)}</strong>
          <button type="button" className={styles.removeButton} aria-label={english ? `Remove ${line.product.name} from invoice` : `حذف ${line.product.name} من الفاتورة`} onClick={() => removeProduct(line.product.id)}><Trash2 size={16} aria-hidden="true" /></button>
        </div>
      </li>
    ))}
  </ul>;

  return (
    <div className={styles.page} lang={english ? 'en' : 'ar'} dir={english ? 'ltr' : 'rtl'} data-auth-theme={preferences.theme}>
      <header className={styles.pageHeading}>
        <div>
          <h1>{english ? 'In-store sale' : 'البيع الحضوري'}</h1>
          <p>{english ? 'Add branch products, review prices, then confirm the invoice.' : 'اجمع منتجات الفرع، راجع السعر، ثم ثبّت الفاتورة.'}</p>
        </div>
        <div className={styles.pageHeadingActions}>
          {onNavigate ? (
            <Button variant="outline" onClick={() => onNavigate('returns')}>الإرجاعات والتالف</Button>
          ) : null}
          <div className={styles.storeBadge}>
            <Store size={17} aria-hidden="true" />
            <span>{storeName}</span>
          </div>
        </div>
      </header>

      {sale ? (
        <SaleReceipt sale={sale} onNewSale={startNewSale} english={english} />
      ) : (
        <div className={styles.workbench}>
          <section className={styles.catalogPanel} aria-labelledby="pos-catalog-title">
            <div className={styles.sectionHeading}>
              <div>
                <h2 id="pos-catalog-title">{english ? 'Branch products' : 'منتجات الفرع'}</h2>
                <p>{english ? 'Search by product name, then add the available quantity.' : 'ابحث باسم الصنف، واختر الكمية المتاحة.'}</p>
              </div>
              <span className={styles.countLabel}>{english ? `${displayNumber(products.length, english)} products` : `${displayNumber(products.length, english)} صنف`}</span>
            </div>

            <label className={`${styles.searchField} ${styles.catalogSearch}`}>
              <Search size={17} aria-hidden="true" />
              <span className="visually-hidden">{english ? 'Search products by name' : 'البحث عن منتج بالاسم'}</span>
              <input
                aria-label={english ? 'Search products by name' : 'البحث عن منتج بالاسم'}
                type="search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder={english ? 'Search product name' : 'ابحث باسم الصنف'}
                autoComplete="off"
              />
            </label>

            {catalogError ? <p className={styles.errorMessage} role="alert">{english ? 'Could not search products. Try again.' : catalogError}</p> : null}
            {isSearching ? <p className={styles.loadingMessage} role="status">{english ? 'Searching…' : 'جاري البحث...'}</p> : null}
            {!isSearching && !catalogError && products.length === 0 ? (
              <p className={styles.emptyMessage}>{english ? (search.trim() ? 'No matching product was found in this branch.' : 'No products are available in this branch.') : search.trim() ? 'ما لقينا صنفاً بهذا الاسم في فرعك.' : 'لا توجد أصناف متاحة في فرعك.'}</p>
            ) : null}

            <ul className={styles.productList} aria-label={english ? 'Product search results' : 'نتائج البحث عن المنتجات'}>
              {products.map((product) => {
                const inCart = cart.find((line) => line.product.id === product.id);
                const unavailable = product.available_quantity < 1;
                const maxReached = inCart?.quantity >= product.available_quantity;

                return (
                  <li className={styles.productRow} key={product.id}>
                    <ProductPhoto product={product} />
                    <div className={styles.productInfo}>
                      <strong>{product.name}</strong>
                      <span>{english ? `Available ${displayNumber(product.available_quantity, english)}` : `المتاح في الفرع ${displayNumber(product.available_quantity, english)}`}</span>
                    </div>
                    <strong className={styles.productPrice}>{displayCurrency(product.price, english)}</strong>
                    <Button
                      variant="outline"
                      size="sm"
                      icon={Plus}
                      aria-label={english ? `Add ${product.name}` : `إضافة ${product.name}`}
                      onClick={() => addProduct(product)}
                      disabled={unavailable || maxReached}
                    >
                      {english ? (inCart ? 'Add another' : 'Add') : (inCart ? 'إضافة أخرى' : 'إضافة')}
                    </Button>
                  </li>
                );
              })}
            </ul>
          </section>

          <section className={styles.ticketPanel} aria-labelledby="pos-ticket-title">
            <section className={styles.mobileQuick} aria-label={english ? 'Quick add from catalog' : 'إضافة سريعة من الكتالوج'}>
              <strong>{english ? 'Add a product from the catalog' : 'أضف قطعة من الكتالوج'}</strong>
              <label className={styles.searchField}><Search size={17} aria-hidden="true" /><span className="visually-hidden">{english ? 'Search products by name' : 'البحث عن منتج بالاسم'}</span><input aria-label={english ? 'Search products by name' : 'البحث عن منتج بالاسم'} type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder={english ? 'Search product name' : 'ابحث باسم الصنف'} autoComplete="off" /></label>
              {products.slice(0, 2).map((product) => {
                const inCart = cart.find((line) => line.product.id === product.id);
                return <button type="button" key={product.id} aria-label={english ? `Add ${product.name}` : `إضافة ${product.name}`} disabled={product.available_quantity < 1 || inCart?.quantity >= product.available_quantity} onClick={() => addProduct(product)}><span>{product.name}</span><strong>{displayCurrency(product.price, english)}</strong><Plus size={15} aria-hidden="true" /></button>;
              })}
            </section>
            <div className={styles.sectionHeading}>
              <div>
                <h2 id="pos-ticket-title">{english ? 'Current invoice' : 'الفاتورة الحالية'}</h2>
                <p>{english ? `${displayNumber(itemCount, english)} items` : `${displayNumber(itemCount, english)} قطعة`}</p>
              </div>
              {showCameraButton ? <Button size="sm" variant="outline" icon={Camera} onClick={() => setCameraOpen(true)}>{english ? 'Scan with camera' : 'مسح بالكاميرا'}</Button> : null}
              <strong className={styles.invoiceSubtotal}>{displayCurrency(subtotal, english)}</strong>
            </div>

            {cart.length ? (
              <>
                <div className={styles.desktopCart}>{cartList}</div>
                <div className={styles.mobileCart}>
                  {cart.map((line) => <div className={styles.mobileCartLine} key={line.product.id}><span>{line.product.name} × {displayNumber(line.quantity, english)}</span><strong>{displayCurrency(lineSubtotal(line), english)}</strong></div>)}
                  <details aria-label={english ? 'Edit invoice items' : 'تعديل بنود الفاتورة'}><summary>{english ? 'Edit quantities or remove products' : 'تعديل الكميات أو حذف صنف'}</summary>{cartList}</details>
                </div>
              </>
            ) : (
              <div className={styles.emptyCart}>
                <p>{english ? 'Invoice is empty' : 'الفاتورة فارغة'}</p>
                <span>{english ? 'Add a product from the search results to begin.' : 'أضف منتجاً من نتائج البحث لتبدأ البيع.'}</span>
              </div>
            )}

            <div className={styles.ticketFooter}>
              <div>
                <span>{english ? 'Current total' : 'الإجمالي الحالي'}</span>
                <strong>{displayCurrency(subtotal, english)}</strong>
              </div>
              <Button fullWidth onClick={() => { setConfirmationError(''); setReviewOpen(true); }} disabled={!cart.length}>
                {english ? 'Review invoice' : 'مراجعة الفاتورة'}
              </Button>
            </div>
          </section>
        </div>
      )}

      <ReviewDialog
        isOpen={reviewOpen}
        onClose={() => setReviewOpen(false)}
        lines={cart}
        updateLinePrice={updateLinePrice}
        manualTotal={manualTotal}
        setManualTotal={setManualTotal}
        subtotal={subtotal}
        total={total}
        isConfirming={isConfirming}
        error={confirmationError}
        onConfirm={confirmSale}
        english={english}
        theme={preferences.theme}
      />
      {cameraOpen ? (
        <PosCameraScannerModal
          isOpen
          onClose={() => setCameraOpen(false)}
          onCode={handleScannedCode}
          total={subtotal}
          totalUnits={itemCount}
          english={english}
          theme={preferences.theme}
        />
      ) : null}
    </div>
  );
}

import { useEffect, useMemo, useState } from 'react';
import { Check, Minus, Package, Plus, Printer, Search, Store, Trash2 } from 'lucide-react';
import Button from '../components/ui/Button.jsx';
import Modal from '../components/ui/Modal.jsx';
import { useToast } from '../components/ui/toastContext.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useStoreManager } from '../context/StoreManagerContext.jsx';
import { formatCurrency, formatDate, formatTime, toArabicNum } from '../utils/formatters.js';
import { resolveImageUrl } from '../utils/imageUrl.js';
import styles from './PosSalesPage.module.css';

function confirmationKey() {
  return window.crypto.randomUUID();
}

function lineSubtotal(line) {
  const unitPrice = line.unitPrice === '' ? Number(line.product.price) : Number(line.unitPrice);
  return Math.round(unitPrice * line.quantity * 100) / 100;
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
}) {
  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="مراجعة أسعار الفاتورة"
      size="lg"
      closeOnBackdrop={false}
      footer={(
        <div className={styles.modalActions}>
          <Button variant="ghost" onClick={onClose} disabled={isConfirming}>العودة للتعديل</Button>
          <Button icon={Check} onClick={onConfirm} loading={isConfirming}>تثبيت البيع</Button>
        </div>
      )}
    >
      <div className={styles.reviewContent}>
        <p className={styles.reviewHint}>راجع سعر كل بند، ثم أدخل الإجمالي المتفق عليه إن اختلف عن المجموع.</p>
        <div className={styles.reviewLines} aria-label="بنود الفاتورة">
          {lines.map((line) => (
            <div className={styles.reviewLine} key={line.product.id}>
              <div className={styles.reviewProduct}>
                <h3>{line.product.name}</h3>
                <span>سعر الكتالوج {formatCurrency(line.product.price)}</span>
              </div>
              <label className={styles.moneyField}>
                <span>سعر الوحدة المتفق عليه <small>(اختياري)</small></span>
                <span className={styles.moneyInputWrap}>
                  <input
                    aria-label={`سعر البيع المتفق عليه لـ ${line.product.name}`}
                    type="number"
                    min="0"
                    step="0.01"
                    inputMode="decimal"
                    value={line.unitPrice}
                    onChange={(event) => updateLinePrice(line.product.id, event.target.value)}
                    placeholder="كما في الكتالوج"
                  />
                  <small>$</small>
                </span>
              </label>
              <div className={styles.reviewLineTotal}>
                <span>الكمية {toArabicNum(line.quantity)}</span>
                <strong>{formatCurrency(lineSubtotal(line))}</strong>
              </div>
            </div>
          ))}
        </div>

        <section className={styles.reviewTotals} aria-label="إجمالي الفاتورة">
          <div>
            <span>مجموع البنود بعد مراجعة الأسعار</span>
            <strong>{formatCurrency(subtotal)}</strong>
          </div>
          <label className={styles.moneyField} htmlFor="agreed-invoice-total">
            <span>الإجمالي المتفق عليه <small>(اختياري)</small></span>
            <span className={styles.moneyInputWrap}>
              <input
                id="agreed-invoice-total"
                aria-label="الإجمالي المتفق عليه"
                type="number"
                min="0"
                step="0.01"
                inputMode="decimal"
                value={manualTotal}
                onChange={(event) => setManualTotal(event.target.value)}
                placeholder="اتركه كما هو"
              />
              <small>$</small>
            </span>
          </label>
          <div className={styles.finalTotal}>
            <span>الإجمالي النهائي</span>
            <strong>{formatCurrency(total)}</strong>
          </div>
        </section>
        {error ? <p className={styles.errorMessage} role="alert">{error}</p> : null}
      </div>
    </Modal>
  );
}

function QuantityControl({ line, onChange }) {
  return (
    <div className={styles.quantityControl} aria-label={`كمية ${line.product.name}`}>
      <button
        type="button"
        aria-label={`إنقاص كمية ${line.product.name}`}
        onClick={() => onChange(line.quantity - 1)}
        disabled={line.quantity <= 1}
      >
        <Minus size={14} aria-hidden="true" />
      </button>
      <span aria-live="polite">{toArabicNum(line.quantity)}</span>
      <button
        type="button"
        aria-label={`زيادة كمية ${line.product.name}`}
        onClick={() => onChange(line.quantity + 1)}
        disabled={line.quantity >= line.product.available_quantity}
      >
        <Plus size={14} aria-hidden="true" />
      </button>
    </div>
  );
}

function SaleReceipt({ sale, onNewSale }) {
  return (
    <section className={styles.receiptPanel} aria-labelledby="confirmed-sale-title">
      <div className={styles.confirmationBanner} role="status">
        <div>
          <strong>تم تثبيت البيع {sale.sale_number}</strong>
          <span>تم تحديث رصيد الفرع والخزينة.</span>
        </div>
        <div className={styles.receiptActions}>
          <Button variant="outline" icon={Printer} onClick={() => window.print()}>طباعة الفاتورة</Button>
          <Button variant="ghost" onClick={onNewSale}>بيع جديد</Button>
        </div>
      </div>

      <article className={styles.printReceipt} aria-label="فاتورة البيع المؤكد">
        <header className={styles.receiptHeader}>
          <div>
            <h2 id="confirmed-sale-title">الفن الدمشقي</h2>
            <p>{sale.store.name}</p>
          </div>
          <div className={styles.receiptMeta}>
            <strong>فاتورة بيع حضوري</strong>
            <span>رقم {sale.sale_number}</span>
            <span>{formatDate(sale.confirmed_at)} · {formatTime(sale.confirmed_at)}</span>
          </div>
        </header>

        <div className={styles.receiptLines}>
          {sale.items.map((line) => (
            <div className={styles.receiptLine} key={`${line.product_id}-${line.product_name}`}>
              <div>
                <strong>{line.product_name}</strong>
                <span>{toArabicNum(line.quantity)} × {formatCurrency(line.unit_price)}</span>
              </div>
              <strong>{formatCurrency(line.line_total)}</strong>
            </div>
          ))}
        </div>

        <div className={styles.receiptSubtotal}>
          <span>مجموع البنود</span>
          <strong>{formatCurrency(sale.subtotal)}</strong>
        </div>
        <div className={styles.receiptTotal}>
          <span>المبلغ المقبوض</span>
          <strong>{formatCurrency(sale.total)}</strong>
        </div>
        <p className={styles.receiptThanks}>شكراً لزيارتكم</p>
      </article>
    </section>
  );
}

export default function PosSalesPage({ onNavigate }) {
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
        setCatalogError('تعذّر البحث عن المنتجات، حاول مرة أخرى.');
      })
      .finally(() => {
        if (!controller.signal.aborted) setIsSearching(false);
      });

    return () => controller.abort();
  }, [request, search, sale]);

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
      showToast({ message: `تم تثبيت البيع ${data.sale.sale_number}`, type: 'success' });
    } catch (error) {
      console.error('PosSalesPage.confirmSale: failed', { status: error?.status });
      const message = error?.status === 409
        ? error.body?.message || 'تغير الرصيد المتاح؛ راجع الكمية ثم حاول مرة أخرى.'
        : error?.status === 422
          ? 'تحقق من الأسعار والكمية المدخلة ثم حاول مرة أخرى.'
          : 'تعذّر تثبيت البيع، حاول مرة أخرى.';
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

  const cartList = <ul className={styles.cartLines} aria-label="المنتجات المضافة للفاتورة">
    {cart.map((line) => (
      <li className={styles.cartLine} key={line.product.id}>
        <div className={styles.cartLineInfo}><strong>{line.product.name}</strong><span>{formatCurrency(line.product.price)} للوحدة</span></div>
        <div className={styles.cartLineActions}>
          <QuantityControl line={line} onChange={(quantity) => changeQuantity(line.product.id, quantity)} />
          <strong>{formatCurrency(lineSubtotal(line))}</strong>
          <button type="button" className={styles.removeButton} aria-label={`حذف ${line.product.name} من الفاتورة`} onClick={() => removeProduct(line.product.id)}><Trash2 size={16} aria-hidden="true" /></button>
        </div>
      </li>
    ))}
  </ul>;

  return (
    <div className={styles.page} dir="rtl">
      <header className={styles.pageHeading}>
        <div>
          <h1>البيع الحضوري</h1>
          <p>اجمع منتجات الفرع، راجع السعر، ثم ثبّت الفاتورة.</p>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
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
        <SaleReceipt sale={sale} onNewSale={startNewSale} />
      ) : (
        <div className={styles.workbench}>
          <section className={styles.catalogPanel} aria-labelledby="pos-catalog-title">
            <div className={styles.sectionHeading}>
              <div>
                <h2 id="pos-catalog-title">منتجات الفرع</h2>
                <p>ابحث باسم الصنف، واختر الكمية المتاحة.</p>
              </div>
              <span className={styles.countLabel}>{toArabicNum(products.length)} صنف</span>
            </div>

            <label className={`${styles.searchField} ${styles.catalogSearch}`}>
              <Search size={17} aria-hidden="true" />
              <span className="visually-hidden">البحث عن منتج بالاسم</span>
              <input
                aria-label="البحث عن منتج بالاسم"
                type="search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="ابحث باسم الصنف"
                autoComplete="off"
              />
            </label>

            {catalogError ? <p className={styles.errorMessage} role="alert">{catalogError}</p> : null}
            {isSearching ? <p className={styles.loadingMessage} role="status">جاري البحث...</p> : null}
            {!isSearching && !catalogError && products.length === 0 ? (
              <p className={styles.emptyMessage}>{search.trim() ? 'ما لقينا صنفاً بهذا الاسم في فرعك.' : 'لا توجد أصناف متاحة في فرعك.'}</p>
            ) : null}

            <ul className={styles.productList} aria-label="نتائج البحث عن المنتجات">
              {products.map((product) => {
                const inCart = cart.find((line) => line.product.id === product.id);
                const unavailable = product.available_quantity < 1;
                const maxReached = inCart?.quantity >= product.available_quantity;

                return (
                  <li className={styles.productRow} key={product.id}>
                    <ProductPhoto product={product} />
                    <div className={styles.productInfo}>
                      <strong>{product.name}</strong>
                      <span>المتاح في الفرع {toArabicNum(product.available_quantity)}</span>
                    </div>
                    <strong className={styles.productPrice}>{formatCurrency(product.price)}</strong>
                    <Button
                      variant="outline"
                      size="sm"
                      icon={Plus}
                      aria-label={`إضافة ${product.name}`}
                      onClick={() => addProduct(product)}
                      disabled={unavailable || maxReached}
                    >
                      {inCart ? 'إضافة أخرى' : 'إضافة'}
                    </Button>
                  </li>
                );
              })}
            </ul>
          </section>

          <section className={styles.ticketPanel} aria-labelledby="pos-ticket-title">
            <section className={styles.mobileQuick} aria-label="إضافة سريعة من الكتالوج">
              <strong>أضف قطعة من الكتالوج</strong>
              <label className={styles.searchField}><Search size={17} aria-hidden="true" /><span className="visually-hidden">البحث عن منتج بالاسم</span><input aria-label="البحث عن منتج بالاسم" type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="ابحث باسم الصنف" autoComplete="off" /></label>
              {products.slice(0, 2).map((product) => {
                const inCart = cart.find((line) => line.product.id === product.id);
                return <button type="button" key={product.id} aria-label={`إضافة ${product.name}`} disabled={product.available_quantity < 1 || inCart?.quantity >= product.available_quantity} onClick={() => addProduct(product)}><span>{product.name}</span><strong>{formatCurrency(product.price)}</strong><Plus size={15} aria-hidden="true" /></button>;
              })}
            </section>
            <div className={styles.sectionHeading}>
              <div>
                <h2 id="pos-ticket-title">الفاتورة الحالية</h2>
                <p>{toArabicNum(itemCount)} قطعة</p>
              </div>
              <strong className={styles.invoiceSubtotal}>{formatCurrency(subtotal)}</strong>
            </div>

            {cart.length ? (
              <>
                <div className={styles.desktopCart}>{cartList}</div>
                <div className={styles.mobileCart}>
                  {cart.map((line) => <div className={styles.mobileCartLine} key={line.product.id}><span>{line.product.name} × {toArabicNum(line.quantity)}</span><strong>{formatCurrency(lineSubtotal(line))}</strong></div>)}
                  <details aria-label="تعديل بنود الفاتورة"><summary>تعديل الكميات أو حذف صنف</summary>{cartList}</details>
                </div>
              </>
            ) : (
              <div className={styles.emptyCart}>
                <p>الفاتورة فارغة</p>
                <span>أضف منتجاً من نتائج البحث لتبدأ البيع.</span>
              </div>
            )}

            <div className={styles.ticketFooter}>
              <div>
                <span>الإجمالي الحالي</span>
                <strong>{formatCurrency(subtotal)}</strong>
              </div>
              <Button fullWidth onClick={() => { setConfirmationError(''); setReviewOpen(true); }} disabled={!cart.length}>
                مراجعة الفاتورة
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
      />
    </div>
  );
}

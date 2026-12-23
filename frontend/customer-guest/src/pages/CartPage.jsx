import { formatPrice } from '../utils/currency.js';
import { customerFetch } from '../api/customerAuth.js';
import { useCallback, useState, useEffect, useRef } from 'react';
import { Trash2, ImageIcon, ShoppingCart, ArrowLeft, ArrowRight } from 'lucide-react';
import { useApi } from '../context/apiContext.js';
import { SectionHeader } from '../components/SectionHeader.jsx';
import { cartQuantities } from '../utils/cartQuantities.js';
import { CartLimitRefusal, OrderLimitExceeded, OrderLimitHint, StockRefusal } from '../components/OrderLimitHint.jsx';
import { QuantitySelector } from '../components/QuantitySelector.jsx';
import { OrderSummary } from '../components/OrderSummary.jsx';
import { Button } from '../components/Button.jsx';
import { Skeleton } from '../components/Skeleton.jsx';
import ConfirmModal from '../components/ConfirmModal.jsx';
import { LoadErrorCard } from '../components/LoadErrorCard.jsx';
import { useToast } from '../components/toastContext.js';
import { resolveImageUrl } from '../utils/imageUrl.js';
import { pageLanguage, readCustomerResponse, refusedField } from '../utils/customerApi.js';
import { cartCopy, cartErrorMessage, removeSoldOut } from '../utils/cartCopy.js';
import { soldOutCopy } from '../utils/soldOutCopy.js';
import { formatNumber, useAccountLanguage } from './customerAccount/format.js';
import { cartLineName } from './customerAccount/orders/orderCopy.js';
import './customerAccount/accountSurface.css';
import styles from './CartPage.module.css';

function CartLayout({ children }) {
  const { lang, dir, theme, english } = useAccountLanguage();
  return (
    <div className="account-surface cart-surface" lang={lang} dir={dir} data-auth-theme={theme}>
      <div className={styles.page}>
        <SectionHeader as="h1" title={english ? 'Shopping cart' : 'سلة المشتريات'} />
        {children}
      </div>
    </div>
  );
}

// The unit price the server quotes for a line now; the line and the order
// summary both show it.
function currentUnitPrice(item) {
  return Number(item.current_unit_price ?? item.product?.new_price ?? item.product?.old_price) || 0;
}

/** Runs one save at a time: a second press before the answer does nothing, even in the same moment. */
function useOneSave(save) {
  const running = useRef(false);
  const [saving, setSaving] = useState(false);

  async function run(...args) {
    if (running.current) return;
    running.current = true;
    setSaving(true);
    try {
      await save(...args);
    } finally {
      running.current = false;
      setSaving(false);
    }
  }

  return [saving, run];
}

function LineQuantity({ onChange, ...props }) {
  const [saving, change] = useOneSave(onChange);
  return <QuantitySelector {...props} busy={saving} onChange={change} />;
}

function ReduceSavedLine({ onReduce, english }) {
  const [saving, reduce] = useOneSave(onReduce);
  return (
    <Button className={styles.reduce} variant="outline" size="sm" loading={saving} onClick={reduce}>
      {english ? 'Reduce quantity by one' : 'خفّض الكمية بقطعة'}
    </Button>
  );
}

export function CartPage({ onNavigate, onCartChange }) {
  const { lang, english } = useAccountLanguage();
  const { baseUrl } = useApi();
  const [cartData, setCartData] = useState(null);
  const [error, setError] = useState(null);
  const [removed, setRemoved] = useState(false);
  const [quantityRefusal, setQuantityRefusal] = useState(null);
  const [couponCode, setCouponCode] = useState('');
  const [isApplyingCoupon, setIsApplyingCoupon] = useState(false);
  const [isRemovingCoupon, setIsRemovingCoupon] = useState(false);
  const [couponNotice, setCouponNotice] = useState(null);
  const [pendingDeleteId, setPendingDeleteId] = useState(null);
  const [isDeletingItem, setIsDeletingItem] = useState(false);
  const { showToast } = useToast();
  const cartRequestRef = useRef(null);

  const fetchCart = useCallback(async () => {
    cartRequestRef.current?.abort();
    const controller = new AbortController();
    cartRequestRef.current = controller;
    setError(null);

    try {
      const response = await customerFetch(`${baseUrl}/api/customers/cart-summary`, {
        method: 'GET',
        signal: controller.signal,
        headers: {
          'Content-Type': 'application/json',
          'ngrok-skip-browser-warning': 'true',
        },
      });

      const data = await readCustomerResponse(response);
      if (controller.signal.aborted) return;
      setCartData(data.data ?? {});
    } catch (err) {
      if (controller.signal.aborted) return;
      setError(err);
    } finally {
      if (cartRequestRef.current === controller) cartRequestRef.current = null;
    }
  }, [baseUrl]);

  /** The cart a change answered with is newer than one still being read. */
  const showChangedCart = (cart) => {
    cartRequestRef.current?.abort();
    setCartData((prev) => ({ ...prev, cart, product_carts: cart.product_carts }));
  };

  useEffect(() => {
    void fetchCart();
    return () => cartRequestRef.current?.abort();
  }, [fetchCart]);

  // Stock refusals stay beside the line. Other operation failures use a toast.
  const showError = (err, operation) => {
    const language = pageLanguage();
    const en = language === 'en';
    const message = err.body?.code === 'cart_quantity_limit'
      ? <CartLimitRefusal count={err.body.cart_count} english={en} />
      : cartErrorMessage(err, operation, language);
    showToast({ message, type: 'error', lang: language, dismissLabel: en ? 'Close' : 'إغلاق الإشعار' });
  };

  const handleQuantityChange = async ({ id: cartItemId, product_id: productId, count: currentQty }, newQty) => {
    if (newQty === currentQty) return;
    const action = newQty > currentQty ? 'plus-one' : 'minus-one';
    setQuantityRefusal(null);
    try {
      setRemoved(false);
      const response = await customerFetch(`${baseUrl}/api/customers/product-carts/${action}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'ngrok-skip-browser-warning': 'true',
        },
        body: JSON.stringify({ product_cart_id: cartItemId }),
      });
      const { data } = await readCustomerResponse(response);
      onCartChange?.({ emptied: data.cart.product_carts.length === 0 });

      // The server rechecks combined quantities across every row for a product.
      showChangedCart(data.cart);
    } catch (err) {
      const code = err.body?.code;
      const stockCode = code === 'sold_out' || code === 'insufficient_stock' ? code : null;
      const limitRefused = code === 'cart_quantity_limit';
      if (!stockCode) showError(err, 'quantity');
      if (Object.hasOwn(cartCopy.byCode, code)) {
        setQuantityRefusal({ id: cartItemId, productId, stockCode, limitRefused });
        await fetchCart();
      }
    }
  };

  const handleApplyCoupon = async () => {
    if (!couponCode.trim()) {
      setCouponNotice('required');
      return;
    }

    setIsApplyingCoupon(true);
    setCouponNotice(null);

    try {
      const response = await customerFetch(`${baseUrl}/api/customers/carts/apply-coupon`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'ngrok-skip-browser-warning': 'true',
        },
        body: JSON.stringify({
          code: couponCode,
        }),
      });

      const data = await readCustomerResponse(response);

      // Update cartData with new totals
      setCartData(data.data);
      setCouponCode('');
      setCouponNotice('applied');
      await fetchCart();
      setTimeout(() => setCouponNotice((notice) => notice === 'applied' ? null : notice), 2000);
    } catch (err) {
      // An unknown or refused code is about the field, so it stays under it; any other failure is a Toast.
      if (err?.status === 404 || refusedField(err, ['code'])) {
        setCouponNotice(err);
      } else {
        showError(err, 'applyCoupon');
      }
    } finally {
      setIsApplyingCoupon(false);
    }
  };

  const handleRemoveCoupon = async () => {
    setIsRemovingCoupon(true);
    setCouponNotice(null);
    try {
      const response = await customerFetch(`${baseUrl}/api/customers/carts/remove-coupon`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'ngrok-skip-browser-warning': 'true',
        },
      });
      await readCustomerResponse(response);
      await fetchCart();
    } catch (err) {
      showError(err, 'removeCoupon');
    } finally {
      setIsRemovingCoupon(false);
    }
  };

  const requestDeleteItem = (cartItemId) => {
    setPendingDeleteId(cartItemId);
  };

  const cancelDeleteItem = () => {
    if (isDeletingItem) return;
    setPendingDeleteId(null);
  };

  const confirmDeleteItem = async () => {
    if (pendingDeleteId == null) return;
    const cartItemId = pendingDeleteId;
    setIsDeletingItem(true);
    try {
      setRemoved(false);

      const response = await customerFetch(`${baseUrl}/api/customers/product-carts/delete`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'ngrok-skip-browser-warning': 'true',
        },
        body: JSON.stringify({
          id: cartItemId,
        }),
      });

      const data = await readCustomerResponse(response);
      setQuantityRefusal(null);
      onCartChange?.({ emptied: data.data.cart.product_carts.length === 0 });

      showChangedCart(data.data.cart);

      setRemoved(true);
      setTimeout(() => setRemoved(false), 2000);
    } catch (err) {
      showError(err, 'remove');
    } finally {
      setPendingDeleteId(null);
      setIsDeletingItem(false);
    }
  };

  // Calculate totals
  const calculateTotals = () => {
    if (!cartData?.cart || !cartData?.product_carts) return { subtotal: 0, discount: 0, total: 0 };

    const subtotal = parseFloat(cartData.cart.total_price_before_coupon) || 0;
    const total = parseFloat(cartData.cart.total_price_after_coupon) || 0;
    const discount = subtotal - total;

    return { subtotal, discount, total };
  };

  const totals = calculateTotals();
  const isEmpty = !cartData?.product_carts?.length;

  const lines = cartData?.product_carts ?? [];
  const productCounts = cartQuantities(lines);
  const totalItemsCount = lines.reduce((total, item) => total + item.count, 0);

  // Read again after a coupon or a refusal, the cart stays on the screen until the new one arrives.
  if (!cartData && !error) {
    return (
      <CartLayout>
        <div className={styles.loadingStack} aria-busy="true" aria-label={english ? 'Loading your cart' : 'جارٍ تحميل السلة'}>
          {[0, 1, 2].map((i) => (
            <div key={i} className={styles.skeletonRow}>
              <Skeleton variant="card" width="80px" height="80px" />
              <div className={styles.skeletonBody}>
                <Skeleton variant="row" width="60%" height="18px" />
                <Skeleton variant="row" width="40%" height="14px" />
                <Skeleton variant="row" width="35%" height="32px" />
              </div>
              <Skeleton variant="row" width="60px" height="20px" />
            </div>
          ))}
        </div>
      </CartLayout>
    );
  }

  if (error) {
    return (
      <CartLayout>
        <LoadErrorCard
          title={english ? 'Could not load your cart' : 'تعذّر تحميل السلة'}
          description={cartErrorMessage(error, 'load', lang)}
          retryLabel={english ? 'Try again' : 'إعادة المحاولة'}
          onRetry={fetchCart}
        />
      </CartLayout>
    );
  }

  // Prepare summary items from cart data
  const summaryItems = cartData?.product_carts?.map((item) => {
    const name = cartLineName(item, lang);
    if (item.in_stock === false) return { name, note: soldOutCopy[lang].now };
    const qty = item.count;
    const unitPrice = currentUnitPrice(item);
    const subtotal = unitPrice * qty;
    return {
      name,
      unitPrice: formatPrice(unitPrice),
      qty: formatNumber(qty, lang),
      subtotal: formatPrice(subtotal),
    };
  }) || [];

  let couponMessage = '';
  if (couponNotice === 'required') couponMessage = english ? 'Enter a coupon code.' : 'أدخل رمز الكوبون';
  else if (couponNotice === 'applied') couponMessage = english ? '✓ Coupon applied.' : '✓ تم تطبيق الكوبون';
  else if (couponNotice) couponMessage = cartErrorMessage(couponNotice, 'applyCoupon', lang);

  return (
    <CartLayout>
      {isEmpty ? (
        <div className={styles.emptyState}>
          <ShoppingCart
            className={styles.emptyIcon}
            size={72}
            strokeWidth={1.5}
            aria-hidden="true"
          />
          <p className={styles.emptyTitle}>{english ? 'Your cart is empty' : 'سلتك فارغة'}</p>
          <p className={styles.emptyDesc}>{english ? 'Explore our collection to find something for your cart.' : 'لم تُضف أي منتج بعد إلى سلتك. تصفّح مجموعتنا واختر ما يناسبك.'}</p>
          <p className={styles.emptyTotal}>{english ? 'Cart total' : 'إجمالي السلة'}: <bdi dir="ltr">{formatPrice(totals.total)}</bdi></p>
          <Button variant="primary" onClick={() => onNavigate?.('shop')}>
            {english ? 'Browse the shop' : 'تصفّح المتجر'}
          </Button>
        </div>
      ) : (
        <div className={styles.grid}>
          {removed && (
            <div
              className={styles.inlineMessage}
              data-variant="success"
              role="status"
              aria-live="polite"
            >
              {english ? 'Product removed from your cart.' : 'أُزيل المنتج من السلة'}
            </div>
          )}

          <div className={styles.items}>
            {cartData?.product_carts?.map((item) => {
              const quantity = item.count;
              const { firstId, count } = productCounts.get(item.product_id);
              const otherUnits = count - quantity;
              const productRefusal = quantityRefusal?.productId === item.product_id ? quantityRefusal : null;
              const maximum = item.in_stock === false ? 0 : item.max_quantity;
              const refusal = quantityRefusal?.id === item.id ? quantityRefusal.stockCode : null;
              const showHint = item.id === firstId && item.in_stock && !productRefusal?.stockCode
                && (productRefusal?.limitRefused || (item.quantity_available && count >= maximum));
              const name = cartLineName(item, lang);
              const imageUrl = resolveImageUrl(item.product?.image);
              return (
                <div key={item.id} className={styles.cartItem}>
                  <div className={styles.itemImage}>
                    {imageUrl ? (
                      <img
                        src={imageUrl}
                        alt={name}
                        loading="lazy"
                        decoding="async"
                        className={styles.itemImageImg}
                      />
                    ) : (
                      <ImageIcon size={28} />
                    )}
                  </div>
                  <div className={styles.itemInfo}>
                    <p className={styles.itemName}><bdi>{name}</bdi></p>
                    {item.in_stock === false ? null : (
                      <p className={styles.itemCat}>
                        {english ? 'Price' : 'السعر'}: <bdi dir="ltr">{formatPrice(currentUnitPrice(item))}</bdi>
                      </p>
                    )}
                    {count > item.max_quantity && (
                      <div className={styles.stockNotice} role="alert">
                        <OrderLimitExceeded english={english} limit={item.max_quantity} />
                      </div>
                    )}
                    {(refusal || item.quantity_available === false) && (
                      <div className={styles.stockNotice} role={refusal ? 'alert' : 'status'}>
                        <StockRefusal english={english} productId={item.product_id} onNavigate={onNavigate} code={refusal ?? 'insufficient_stock'}>
                          {!refusal && !item.in_stock
                            ? <p>{removeSoldOut[english ? 'en' : 'ar']}</p>
                            : null}
                        </StockRefusal>
                      </div>
                    )}
                  </div>
                  <div className={styles.purchaseRow}>
                    {item.max_quantity === 1 ? (
                      <>
                        <span>{english ? 'Quantity' : 'الكمية'} <bdi dir="ltr">{formatNumber(quantity, lang)}</bdi></span>
                        {quantity > 1 && (
                          <ReduceSavedLine english={english} onReduce={() => handleQuantityChange(item, quantity - 1)} />
                        )}
                      </>
                    ) : (
                      <LineQuantity
                        english={english}
                        value={quantity}
                        max={maximum == null ? undefined : Math.max(0, maximum - otherUnits)}
                        onChange={(next) => handleQuantityChange(item, next(quantity))}
                      />
                    )}
                    <span className={styles.itemPrice}>
                      {item.in_stock === false ? null : <bdi dir="ltr">{formatPrice(item.current_sum_price ?? item.sum_price)}</bdi>}
                    </span>
                    <button
                      type="button"
                      className={styles.deleteBtn}
                      aria-label={english ? 'Remove product' : 'إزالة المنتج'}
                      onClick={() => requestDeleteItem(item.id)}
                    >
                      <Trash2 size={18} />
                    </button>
                  </div>
                  {showHint && <OrderLimitHint english={english} productId={item.product_id} limit={maximum} onNavigate={onNavigate} />}
                </div>
              );
            })}
          </div>

          <OrderSummary
            lang={lang}
            showCoupon
            items={summaryItems}
            totalItems={formatNumber(totalItemsCount, lang)}
            subtotal={formatPrice(totals.subtotal)}
            discount={totals.discount > 0 ? formatPrice(-totals.discount) : undefined}
            total={formatPrice(totals.total)}
            actionLabel={english ? 'Proceed to checkout' : 'إتمام الطلب'}
            actionIcon={english ? ArrowRight : ArrowLeft}
            onAction={() => onNavigate?.('checkout')}
            couponCode={couponCode}
            onCouponChange={setCouponCode}
            onApplyCoupon={handleApplyCoupon}
            isApplyingCoupon={isApplyingCoupon}
            couponMessage={couponMessage}
            couponMessageVariant={couponNotice === 'applied' ? 'success' : 'error'}
            appliedCoupon={cartData?.cart?.coupon_name || ''}
            onRemoveCoupon={handleRemoveCoupon}
            isRemovingCoupon={isRemovingCoupon}
          />
        </div>
      )}

      <ConfirmModal
        isOpen={pendingDeleteId !== null}
        onClose={cancelDeleteItem}
        onConfirm={confirmDeleteItem}
        title={english ? 'Remove from cart' : 'إزالة من السلة'}
        icon={Trash2}
        message={english ? 'Remove this product from your cart?' : 'إزالة هذا المنتج من السلة؟'}
        confirmLabel={english ? 'Remove' : 'إزالة'}
        cancelLabel={english ? 'Cancel' : 'إلغاء'}
        closeLabel={english ? 'Close' : 'إغلاق'}
        loading={isDeletingItem}
      />
    </CartLayout>
  );
}

export default CartPage;

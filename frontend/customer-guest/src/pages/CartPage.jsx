import { formatCurrency, formatPrice } from '../utils/currency.js';
import { customerFetch } from '../api/customerAuth.js';
import { useCallback, useState, useEffect, useRef } from 'react';
import { Trash2, ImageIcon, ShoppingCart, ArrowRight } from 'lucide-react';
import { useApi } from '../context/apiContext.js';
import { SectionHeader } from '../components/SectionHeader.jsx';
import { useAccountLanguage } from './customerAccount/format.js';
import { OrderLimitExceeded, OrderLimitHint, StockRefusal } from '../components/OrderLimitHint.jsx';
import { QuantitySelector } from '../components/QuantitySelector.jsx';
import { OrderSummary } from '../components/OrderSummary.jsx';
import { Button } from '../components/Button.jsx';
import { Skeleton } from '../components/Skeleton.jsx';
import ConfirmModal from '../components/ConfirmModal.jsx';
import { LoadErrorCard } from '../components/LoadErrorCard.jsx';
import { useToast } from '../components/toastContext.js';
import { resolveImageUrl } from '../utils/imageUrl.js';
import { customerErrorMessage, readCustomerResponse, refusedField } from '../utils/customerApi.js';
import { cartCopy } from '../utils/cartCopy.js';
import styles from './CartPage.module.css';

// Product quantity refusals follow the customer's language. Other cart actions are Arabic.
const LINE_GONE = 'هذا المنتج لم يعد في سلتك، حدّث الصفحة.';
const CART_COPY = {
  load: { lang: 'ar', fallback: 'تعذّر تحميل السلة.' },
  quantity: { byCode: cartCopy.byCode, byField: { product_cart_id: LINE_GONE }, byStatus: { 404: LINE_GONE }, fallback: 'تعذّر تغيير الكمية.' },
  remove: { lang: 'ar', byField: { id: LINE_GONE }, byStatus: { 404: LINE_GONE }, fallback: 'تعذّر إزالة المنتج من السلة.' },
  applyCoupon: {
    lang: 'ar',
    byField: { code: 'أدخل كود خصم صالحاً.' },
    byStatus: { 404: 'كود الخصم غير صالح أو غير متاح لحسابك.' },
    fallback: 'تعذّر تطبيق كود الخصم.',
  },
  removeCoupon: {
    lang: 'ar',
    byStatus: { 404: 'لم نجد سلة مفتوحة لإزالة كود الخصم منها، حدّث الصفحة.' },
    fallback: 'تعذّر إزالة كود الخصم.',
  },
};

// The unit price the server quotes for a line now; the line and the order
// summary both show it.
function currentUnitPrice(item) {
  return Number(item.current_unit_price ?? item.product?.new_price ?? item.product?.old_price) || 0;
}

function ReduceSavedLine({ english, onReduce }) {
  const [pending, setPending] = useState(false);

  async function reduce() {
    setPending(true);
    try {
      await onReduce();
    } finally {
      setPending(false);
    }
  }

  return (
    <Button variant="outline" size="sm" loading={pending} onClick={reduce}>
      {english ? 'Reduce by one piece' : 'خفّض الكمية بقطعة'}
    </Button>
  );
}

export function CartPage({ onNavigate, onCartChange }) {
  const { baseUrl } = useApi();
  const { english } = useAccountLanguage();
  const [cartData, setCartData] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');
  const [quantityError, setQuantityError] = useState('');
  const [quantityRefusal, setQuantityRefusal] = useState(null);
  const [quantityErrorVariant, setQuantityErrorVariant] = useState('error');
  const [couponCode, setCouponCode] = useState('');
  const [isApplyingCoupon, setIsApplyingCoupon] = useState(false);
  const [isRemovingCoupon, setIsRemovingCoupon] = useState(false);
  const [couponMessage, setCouponMessage] = useState('');
  const [couponMessageVariant, setCouponMessageVariant] = useState('success');
  const [pendingDeleteId, setPendingDeleteId] = useState(null);
  const [isDeletingItem, setIsDeletingItem] = useState(false);
  const { showToast } = useToast();
  const cartRequestRef = useRef(null);

  const fetchCart = useCallback(async () => {
    cartRequestRef.current?.abort();
    const controller = new AbortController();
    cartRequestRef.current = controller;
    setIsLoading(true);
    setError('');

    try {
      const response = await customerFetch(`${baseUrl}/api/customers/cart-summary`, {
        method: 'GET',
        signal: controller.signal,
        headers: {
          'Content-Type': 'application/json',
          'ngrok-skip-browser-warning': 'true',
        },
      });

      const data = await readCustomerResponse(response, CART_COPY.load);
      if (controller.signal.aborted) return;
      setCartData(data.data);
    } catch (err) {
      if (controller.signal.aborted) return;
      setError(customerErrorMessage(err, CART_COPY.load));
    } finally {
      if (!controller.signal.aborted) {
        setIsLoading(false);
        if (cartRequestRef.current === controller) cartRequestRef.current = null;
      }
    }
  }, [baseUrl]);

  useEffect(() => {
    void fetchCart();
    return () => cartRequestRef.current?.abort();
  }, [fetchCart]);

  // Stock refusals stay beside the line. Other operation failures use a toast.
  const showError = (msg) => {
    showToast({ message: msg, type: 'error' });
  };

  const showSuccess = (msg, duration = 2000) => {
    setQuantityErrorVariant('success');
    setQuantityError(msg);
    setTimeout(() => setQuantityError(''), duration);
  };

  const handleQuantityChange = async ({ id: cartItemId, product_id: productId, count: currentQty }, newQty) => {
    if (newQty === currentQty) return;
    const action = newQty > currentQty ? 'plus-one' : 'minus-one';
    setQuantityRefusal(null);
    try {
      setQuantityError('');
      const response = await customerFetch(`${baseUrl}/api/customers/product-carts/${action}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'ngrok-skip-browser-warning': 'true',
        },
        body: JSON.stringify({ product_cart_id: cartItemId }),
      });
      const { data } = await readCustomerResponse(response, CART_COPY.quantity);
      onCartChange?.();

      // The server rechecks combined quantities across every row for a product.
      setCartData((prev) => ({ ...prev, cart: data.cart, product_carts: data.cart.product_carts }));
    } catch (err) {
      const code = err.body?.code;
      const stockCode = code === 'sold_out' || code === 'insufficient_stock' ? code : null;
      if (!stockCode) showError(customerErrorMessage(err, CART_COPY.quantity));
      if (Object.hasOwn(cartCopy.byCode, code)) {
        setQuantityRefusal({ id: cartItemId, productId, stockCode });
        await fetchCart();
      }
    }
  };

  const handleApplyCoupon = async () => {
    if (!couponCode.trim()) {
      setCouponMessageVariant('error');
      setCouponMessage('برجاء إدخال كود الخصم');
      return;
    }

    setIsApplyingCoupon(true);
    setCouponMessage('');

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

      const data = await readCustomerResponse(response, CART_COPY.applyCoupon);

      // Update cartData with new totals
      setCartData(data.data);
      setCouponCode('');
      setCouponMessageVariant('success');
      setCouponMessage('✓ تم تطبيق الكود بنجاح');
      await fetchCart();
      setTimeout(() => setCouponMessage(''), 2000);
    } catch (err) {
      // An unknown or refused code is about the field, so it stays under it; any other failure is a Toast.
      const message = customerErrorMessage(err, CART_COPY.applyCoupon);
      if (err?.status === 404 || refusedField(err, ['code'])) {
        setCouponMessageVariant('error');
        setCouponMessage(message);
      } else {
        showError(message);
      }
    } finally {
      setIsApplyingCoupon(false);
    }
  };

  const handleRemoveCoupon = async () => {
    setIsRemovingCoupon(true);
    setCouponMessage('');
    try {
      const response = await customerFetch(`${baseUrl}/api/customers/carts/remove-coupon`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'ngrok-skip-browser-warning': 'true',
        },
      });
      await readCustomerResponse(response, CART_COPY.removeCoupon);
      await fetchCart();
    } catch (err) {
      showError(customerErrorMessage(err, CART_COPY.removeCoupon));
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
      setQuantityError('');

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

      const data = await readCustomerResponse(response, CART_COPY.remove);
      setQuantityRefusal(null);
      onCartChange?.();

      setCartData((prev) => ({ ...prev, cart: data.data.cart, product_carts: data.data.cart.product_carts }));

      showSuccess('تم حذف المنتج من السلة بنجاح');
    } catch (err) {
      showError(customerErrorMessage(err, CART_COPY.remove));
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

  // Separate additions can create multiple rows sharing one product limit.
  const productCounts = new Map();
  let totalItemsCount = 0;
  for (const item of cartData?.product_carts ?? []) {
    const count = item.count;
    productCounts.set(item.product_id, (productCounts.get(item.product_id) ?? 0) + count);
    totalItemsCount += count;
  }

  if (isLoading) {
    return (
      <div className={styles.page}>
        <SectionHeader title="سلة المشتريات" />
        <div className={styles.loadingStack} aria-busy="true" aria-label="جاري تحميل السلة">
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
      </div>
    );
  }

  if (error) {
    return (
      <div className={styles.page}>
        <SectionHeader title="سلة المشتريات" />
        <LoadErrorCard title="تعذّر تحميل السلة" description={error} onRetry={fetchCart} />
      </div>
    );
  }

  // Prepare summary items from cart data
  const summaryItems = cartData?.product_carts?.map((item) => {
    const qty = item.count;
    const unitPrice = currentUnitPrice(item);
    const subtotal = unitPrice * qty;
    return {
      name: item.product?.name ?? `#${item.product_id}`,
      unitPrice: formatPrice(unitPrice),
      qty: qty,
      subtotal: formatPrice(subtotal),
    };
  }) || [];

  return (
    <div className={styles.page}>
      <SectionHeader title="سلة المشتريات" />

      {isEmpty ? (
        <div className={styles.emptyState}>
          <ShoppingCart
            className={styles.emptyIcon}
            size={72}
            strokeWidth={1.5}
            aria-hidden="true"
          />
          <p className={styles.emptyTitle}>سلة المشتريات فارغة</p>
          <p className={styles.emptyDesc}>لم تُضف أي منتج بعد إلى سلتك. تصفّح مجموعتنا واختر ما يناسبك.</p>
          <p className={styles.emptyTotal}>إجمالي السلة: <bdi dir="ltr">{formatPrice(totals.total)}</bdi></p>
          <Button variant="primary" onClick={() => onNavigate?.('shop')}>
            تصفّح المتجر
          </Button>
        </div>
      ) : (
        <div className={styles.grid}>
          {quantityError && (
            <div
              className={styles.inlineMessage}
              data-variant={quantityErrorVariant}
              role="status"
              aria-live="polite"
            >
              {quantityError}
            </div>
          )}

          {/* Left: Items */}
          <div>
            {cartData?.product_carts?.map((item) => {
              const quantity = item.count;
              const otherUnits = productCounts.get(item.product_id) - quantity;
              const maximum = item.in_stock === false ? 0 : item.max_quantity;
              const refusal = quantityRefusal?.id === item.id ? quantityRefusal.stockCode : null;
              const productName = item.product?.name ?? 'منتج غير متوفر';
              const imageUrl = resolveImageUrl(item.product?.image);
              return (
                <div key={item.id} className={styles.cartItem}>
                  <div className={styles.itemImage}>
                    {imageUrl ? (
                      <img
                        src={imageUrl}
                        alt={productName}
                        loading="lazy"
                        decoding="async"
                        className={styles.itemImageImg}
                      />
                    ) : (
                      <ImageIcon size={28} />
                    )}
                  </div>
                  <div className={styles.itemInfo}>
                    <p className={styles.itemName}><bdi>{productName}</bdi></p>
                    <p className={styles.itemCat}>
                      السعر: <bdi dir="ltr">{formatCurrency(currentUnitPrice(item))}</bdi>
                    </p>
                    {quantity + otherUnits > item.max_quantity && (
                      <div className={styles.stockNotice} role="alert">
                        <OrderLimitExceeded limit={item.max_quantity} english={english} />
                      </div>
                    )}
                    {(refusal || item.quantity_available === false) && (
                      <div className={styles.stockNotice} role={refusal ? 'alert' : 'status'}>
                        <StockRefusal english={english} code={refusal ?? 'insufficient_stock'}>
                          {!refusal && !item.in_stock
                            ? <p>{english ? 'This product is unavailable. Remove it to confirm your order.' : 'هذا المنتج غير متوفر الآن. احذفه من السلة لتأكيد الطلب.'}</p>
                            : null}
                        </StockRefusal>
                      </div>
                    )}
                    {item.max_quantity === 1 ? (
                      <>
                        <span>{english ? 'Quantity' : 'الكمية'} <bdi dir="ltr">{quantity}</bdi></span>
                        {quantity > 1 && (
                          <ReduceSavedLine english={english} onReduce={() => handleQuantityChange(item, quantity - 1)} />
                        )}
                      </>
                    ) : (
                      <QuantitySelector
                        value={quantity}
                        max={maximum == null ? undefined : Math.max(0, maximum - otherUnits)}
                        onChange={(next) => handleQuantityChange(item, next(quantity))}
                      />
                    )}
                    {quantityRefusal?.productId !== item.product_id && item.in_stock && item.quantity_available && quantity + otherUnits === maximum && (
                      <OrderLimitHint limit={maximum} english={english} />
                    )}
                  </div>
                  <span className={styles.itemPrice}>
                    <bdi dir="ltr">{formatPrice(item.current_sum_price ?? item.sum_price)}</bdi>
                  </span>
                  <button
                    type="button"
                    className={styles.deleteBtn}
                    aria-label="حذف المنتج"
                    onClick={() => requestDeleteItem(item.id)}
                  >
                    <Trash2 size={18} />
                  </button>
                </div>
              );
            })}
          </div>

          {/* Right: Order Summary */}
          <OrderSummary
            showCoupon
            items={summaryItems}
            totalItems={totalItemsCount}
            subtotal={formatPrice(totals.subtotal)}
            discount={totals.discount > 0 ? formatPrice(-totals.discount) : undefined}
            total={formatPrice(totals.total)}
            actionLabel="متابعة الشراء"
            actionIcon={ArrowRight}
            onAction={() => onNavigate?.('checkout')}
            couponCode={couponCode}
            onCouponChange={setCouponCode}
            onApplyCoupon={handleApplyCoupon}
            isApplyingCoupon={isApplyingCoupon}
            couponMessage={couponMessage}
            couponMessageVariant={couponMessageVariant}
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
        title="إزالة من السلة"
        icon={Trash2}
        message="إزالة هذا المنتج من السلة؟"
        confirmLabel="إزالة"
        cancelLabel="إلغاء"
        loading={isDeletingItem}
      />
    </div>
  );
}

export default CartPage;

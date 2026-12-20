import { formatCurrency, formatPrice } from '../utils/currency.js';
import { AR_LOCALE } from '../utils/locale.js';
import { customerFetch } from '../api/customerAuth.js';
import { useCallback, useState, useEffect, useRef } from 'react';
import { Trash2, ImageIcon, ShoppingCart, ArrowRight } from 'lucide-react';
import { useApi } from '../context/apiContext.js';
import { SectionHeader } from '../components/SectionHeader.jsx';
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

// The cart page has no English copy yet, so its failures stay in Arabic too.
const LINE_GONE = 'هذا المنتج لم يعد في سلتك، حدّث الصفحة.';
const CART_COPY = {
  load: { lang: 'ar', fallback: 'تعذّر تحميل السلة.' },
  quantity: { lang: 'ar', byCode: cartCopy.byCode, byField: { product_cart_id: LINE_GONE }, byStatus: { 404: LINE_GONE }, fallback: 'تعذّر تغيير الكمية.' },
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

export function CartPage({ onNavigate, onCartChange }) {
  const { baseUrl } = useApi();
  const [cartData, setCartData] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');
  const [quantityMap, setQuantityMap] = useState({});
  const [quantityError, setQuantityError] = useState('');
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

      // Initialize quantity map
      const qtyMap = {};
      data.data.product_carts?.forEach((item) => {
        qtyMap[item.id] = item.count;
      });
      setQuantityMap(qtyMap);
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

  // #243 round 2: a failed operation (quantity, coupon removal, line removal) is a Toast.
  const showError = (msg) => {
    showToast({ message: msg, type: 'error' });
  };

  const showSuccess = (msg, duration = 2000) => {
    setQuantityErrorVariant('success');
    setQuantityError(msg);
    setTimeout(() => setQuantityError(''), duration);
  };

  const handleQuantityChange = async (cartItemId, newQtyOrFn) => {
    const currentQty = quantityMap[cartItemId] || 0;
    // QuantitySelector passes a function, so we need to evaluate it
    const newQty = typeof newQtyOrFn === 'function' ? newQtyOrFn(currentQty) : newQtyOrFn;

    // Handle + button (increment)
    if (newQty > currentQty) {
      try {
        setQuantityError('');
        const response = await customerFetch(`${baseUrl}/api/customers/product-carts/plus-one`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'ngrok-skip-browser-warning': 'true',
          },
          body: JSON.stringify({
            product_cart_id: cartItemId,
          }),
        });

        const data = await readCustomerResponse(response, CART_COPY.quantity);
        onCartChange?.();

        // A successful increment can return a new limit for every row of this product.
        const updated = data.data.product_cart;
        setCartData((prev) => ({
          ...prev,
          cart: data.data.cart,
          product_carts: prev.product_carts.map((item) => {
            if (item.product_id !== updated.product_id) return item;
            return {
              ...(item.id === cartItemId ? updated : item),
              available_quantity: updated.product?.amount ?? item.available_quantity,
              max_quantity: updated.product?.max_quantity ?? item.max_quantity,
            };
          }),
        }));

        // Update quantityMap with new count from API response
        setQuantityMap((prev) => ({
          ...prev,
          [cartItemId]: data.data.product_cart.count,
        }));
      } catch (err) {
        showError(customerErrorMessage(err, CART_COPY.quantity));
        if (Object.hasOwn(cartCopy.byCode, err.body?.code)) await fetchCart();
      }
    } else if (newQty < currentQty) {
      // Handle - button (decrement)
      try {
        setQuantityError('');
        const response = await customerFetch(`${baseUrl}/api/customers/product-carts/minus-one`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'ngrok-skip-browser-warning': 'true',
          },
          body: JSON.stringify({
            product_cart_id: cartItemId,
          }),
        });

        const data = await readCustomerResponse(response, CART_COPY.quantity);
        onCartChange?.();

        // Update cartData with new cart and product_carts
        setCartData((prev) => ({
          ...prev,
          cart: data.data.cart,
          product_carts: prev.product_carts.map((item) =>
            item.id === cartItemId
              ? { ...data.data.product_cart, available_quantity: item.available_quantity, max_quantity: item.max_quantity }
              : item
          ),
        }));

        // Update quantityMap with new count from API response
        setQuantityMap((prev) => ({
          ...prev,
          [cartItemId]: data.data.product_cart.count,
        }));
      } catch (err) {
        showError(customerErrorMessage(err, CART_COPY.quantity));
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
      onCartChange?.();

      // Update cartData - remove the deleted item and update cart totals
      setCartData((prev) => ({
        ...prev,
        cart: data.data.cart,
        product_carts: prev.product_carts.filter((item) => item.id !== cartItemId),
      }));

      // Remove from quantityMap
      setQuantityMap((prev) => {
        const updated = { ...prev };
        delete updated[cartItemId];
        return updated;
      });

      showSuccess('تم حذف المنتج من السلة بنجاح');
    } catch (err) {
      showError(customerErrorMessage(err, CART_COPY.remove));
    } finally {
      setPendingDeleteId(null);
      setIsDeletingItem(false);
    }
  };

  const formatQuantity = (quantity) => Number(quantity || 0).toLocaleString(AR_LOCALE);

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
    const count = quantityMap[item.id] ?? item.count;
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
    const qty = quantityMap[item.id] || item.count;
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
              const quantity = quantityMap[item.id] ?? item.count;
              const otherUnits = productCounts.get(item.product_id) - quantity;
              const maximum = item.max_quantity ?? item.available_quantity;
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
                    {item.available_quantity != null
                      && (quantityMap[item.id] || item.count) > item.available_quantity ? (
                        <div className={styles.stockNotice} role="status">
                          {/* Nothing left online, its category inactive for one: the line is unavailable (#324). */}
                          {item.available_quantity === 0 ? (
                            <p>هذا المنتج غير متوفر الآن. احذفه من السلة لتأكيد الطلب.</p>
                          ) : (
                            <p>
                              طلبت {formatQuantity(quantityMap[item.id] || item.count)}، والمتاح حالياً {formatQuantity(item.available_quantity)}.
                              عدّل الكمية التي تريدها قبل تأكيد الطلب.
                            </p>
                          )}
                          <Button variant="ghost" size="sm" onClick={() => onNavigate?.('contact')}>
                            التواصل مع دعم المتجر الإلكتروني
                          </Button>
                        </div>
                      ) : null}
                    <QuantitySelector
                      value={quantity}
                      max={maximum == null ? undefined : Math.max(0, maximum - otherUnits)}
                      onChange={(newQty) => handleQuantityChange(item.id, newQty)}
                    />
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

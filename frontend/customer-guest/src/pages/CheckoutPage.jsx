import { useState, useEffect, useMemo } from 'react';
import { MapPin, Truck, CreditCard, Plus, Check, ShoppingBag } from 'lucide-react';
import { loadStripe } from '@stripe/stripe-js';
import { Elements, PaymentElement, useStripe, useElements } from '@stripe/react-stripe-js';
import { useApi } from '../context/apiContext.js';
import { SectionHeader } from '../components/SectionHeader.jsx';
import { InputField } from '../components/InputField.jsx';
import { Button } from '../components/Button.jsx';
import { Skeleton } from '../components/Skeleton.jsx';
import { EmptyState } from '../components/EmptyState.jsx';
import { OrderSummary } from '../components/OrderSummary.jsx';
import styles from './CheckoutPage.module.css';

// The backend has no payments route yet (no payment intent, no webhook), so
// orders are placed as cash on delivery and the Stripe step stays hidden.
// Turn this on once a payments backend can hand the page a client secret.
const PAYMENTS_ENABLED = false;
const OFFLINE_PAYMENT_METHOD = 'cash_on_delivery';

const stripePublishableKey = import.meta.env.VITE_STRIPE_PUBLISHABLE_KEY;
const stripePromise = PAYMENTS_ENABLED && stripePublishableKey ? loadStripe(stripePublishableKey) : null;

const formatAddressLabel = (addr) => `${addr.street}, ${addr.city}, ${addr.country}`;
const formatPrice = (value) => (Number(value) || 0).toFixed(2);
const formatQuantity = (value) => Number(value ?? 0).toLocaleString('ar');

const SHIPPING_OPTIONS = {
  standard: { label: 'شحن عادي (٧-١٢ يوم)' },
  express: { label: 'شحن سريع (٣-٥ أيام)' },
};

// Arabic messages for the fields POST /api/customers/checkout validates.
// The address fields all point at the address picker.
const FIELD_ERROR_MESSAGES = {
  first_name: 'يرجى إدخال الاسم الأول',
  last_name: 'يرجى إدخال اسم العائلة',
  phone: 'يرجى إدخال رقم هاتف صحيح',
  address_id: 'يرجى اختيار عنوان توصيل صالح',
  shipping_type: 'يرجى اختيار طريقة الشحن',
  payment_method: 'طريقة الدفع غير صالحة',
  note: 'الملاحظات غير صالحة',
};
const ADDRESS_ERROR_KEYS = ['address_id', 'country', 'street', 'city', 'zip_code'];

// Turns a 422 `errors` object into one Arabic message per form field.
const mapCheckoutErrors = (errors) => {
  const mapped = {};
  Object.keys(errors ?? {}).forEach((key) => {
    if (ADDRESS_ERROR_KEYS.includes(key)) {
      mapped.address_id = FIELD_ERROR_MESSAGES.address_id;
    } else if (FIELD_ERROR_MESSAGES[key]) {
      mapped[key] = FIELD_ERROR_MESSAGES[key];
    } else {
      mapped.general = 'تعذّر إتمام الطلب. يرجى مراجعة البيانات والمحاولة مرة أخرى.';
    }
  });
  return mapped;
};

const CHECKOUT_FAILURE_MESSAGES = {
  'Your cart is empty.': 'سلتك فارغة، أضف منتجاً قبل إتمام الطلب.',
  'No in progress cart found.': 'سلتك فارغة، أضف منتجاً قبل إتمام الطلب.',
};
const PRICE_REVIEW_REQUIRED_MESSAGE = 'Cart prices changed. Review the current prices before confirming.';
const PRICE_REVIEW_ERROR_MESSAGE = 'تغيّرت أسعار السلة. راجع الأسعار الحالية ووافق عليها قبل إتمام الطلب.';
const PRICE_REVIEW_CHECKBOX_LABEL = 'أوافق على الأسعار المحدثة قبل تأكيد الطلب';

function StripePaymentForm({ totalLabel }) {
  const stripe = useStripe();
  const elements = useElements();
  const [isPaying, setIsPaying] = useState(false);
  const [confirmError, setConfirmError] = useState('');

  const handleConfirm = async () => {
    if (!stripe || !elements) return;
    setConfirmError('');
    setIsPaying(true);
    try {
      const { error } = await stripe.confirmPayment({
        elements,
        confirmParams: {
          return_url: `${window.location.origin}/?confirmation=1`,
        },
      });
      if (error) {
        setConfirmError(error.message || 'تعذّر إتمام الدفع. يُرجى التحقق من بيانات البطاقة.');
      }
    } catch {
      setConfirmError('حدث خطأ غير متوقع أثناء الدفع.');
    } finally {
      setIsPaying(false);
    }
  };

  return (
    <>
      <PaymentElement />
      {confirmError ? (
        <p className={styles.errorMsg} role="alert" aria-live="polite">{confirmError}</p>
      ) : null}
      <Button
        variant="primary"
        full
        onClick={handleConfirm}
        disabled={!stripe || !elements || isPaying}
        ariaLabel="تأكيد الدفع"
      >
        {isPaying ? 'جارٍ تنفيذ الدفع…' : `تأكيد الدفع — ${totalLabel}`}
      </Button>
    </>
  );
}

export function CheckoutPage({ onNavigate, onCartChange }) {
  const { baseUrl, buildRequestInit } = useApi();
  const [addresses, setAddresses] = useState([]);
  const [selectedValue, setSelectedValue] = useState('');
  const [isLoadingAddresses, setIsLoadingAddresses] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [showAddForm, setShowAddForm] = useState(false);
  const ADD_NEW_OPTION = '+ إضافة عنوان جديد';
  const emptyAddressForm = { street: '', city: '', zip_code: '', country: '' };
  const [addressForm, setAddressForm] = useState(emptyAddressForm);
  const [isSubmittingAddress, setIsSubmittingAddress] = useState(false);
  const [formError, setFormError] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const [recipient, setRecipient] = useState({ first_name: '', last_name: '', phone: '' });
  const [shippingSpeed, setShippingSpeed] = useState('standard');
  const [orderNotes, setOrderNotes] = useState('');
  const [cartSummary, setCartSummary] = useState(null);
  const [checkoutQuote, setCheckoutQuote] = useState(null);
  const [quoteState, setQuoteState] = useState('idle');
  const [stockUnavailableItems, setStockUnavailableItems] = useState([]);
  const [priceReviewAcknowledged, setPriceReviewAcknowledged] = useState(false);
  const [reviewAfterConflict, setReviewAfterConflict] = useState(false);
  const [summaryState, setSummaryState] = useState('loading');
  const [checkoutErrors, setCheckoutErrors] = useState({});
  const [isPlacingOrder, setIsPlacingOrder] = useState(false);
  // Set by a future payments route; until then the Stripe step is hidden.
  const [clientSecret] = useState('');
  // Keep this fallback in sync with --color-gold in tokens.css.
  const [goldHex, setGoldHex] = useState('#C8A45A');
  const selectedAddress = useMemo(
    () => addresses.find((address) => formatAddressLabel(address) === selectedValue),
    [addresses, selectedValue],
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const value = getComputedStyle(document.documentElement)
      .getPropertyValue('--color-gold')
      .trim();
    if (value) setGoldHex(value);
  }, []);

  const elementsOptions = useMemo(() => ({
    clientSecret,
    locale: 'ar',
    appearance: {
      theme: 'stripe',
      variables: {
        colorPrimary: goldHex,
        fontFamily: 'Tajawal, system-ui, sans-serif',
      },
    },
  }), [clientSecret, goldHex]);

  useEffect(() => {
    const controller = new AbortController();
    fetchAddresses(controller.signal);
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Order summary from GET /api/customers/cart-summary.
  useEffect(() => {
    const controller = new AbortController();
    (async () => {
      try {
        const res = await fetch(
          `${baseUrl}/api/customers/cart-summary`,
          buildRequestInit({ method: 'GET', includeAuth: true, signal: controller.signal }),
        );
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        setCartSummary(data?.data ?? null);
        setSummaryState('ready');
      } catch (err) {
        if (err.name === 'AbortError') return;
        console.error('CheckoutPage: cart summary request failed', err);
        setSummaryState('error');
      }
    })();
    return () => controller.abort();
  }, [baseUrl, buildRequestInit]);

  useEffect(() => {
    if (!selectedAddress || summaryState !== 'ready') {
      setCheckoutQuote(null);
      setQuoteState('idle');
      return undefined;
    }

    const controller = new AbortController();
    setQuoteState('loading');
    setCheckoutQuote(null);
    (async () => {
      try {
        const response = await fetch(
          `${baseUrl}/api/customers/checkout/quote`,
          buildRequestInit({
            method: 'POST',
            includeAuth: true,
            signal: controller.signal,
            body: JSON.stringify({
              address_id: selectedAddress.id,
              shipping_type: shippingSpeed,
            }),
          }),
        );
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data?.message || `HTTP ${response.status}`);
        setCheckoutQuote(data?.data ?? null);
        setQuoteState('ready');
      } catch (err) {
        if (err.name === 'AbortError') return;
        console.error('CheckoutPage: shipping quote request failed', err);
        setQuoteState('error');
      }
    })();

    return () => controller.abort();
  }, [
    baseUrl,
    buildRequestInit,
    selectedAddress,
    shippingSpeed,
    summaryState,
    cartSummary?.price_review_token,
    cartSummary?.items_count,
    cartSummary?.subtotal,
    cartSummary?.discount,
  ]);

  // Pre-fill the recipient from GET /api/customers/profile.
  useEffect(() => {
    const controller = new AbortController();
    (async () => {
      try {
        const res = await fetch(
          `${baseUrl}/api/customers/profile`,
          buildRequestInit({ method: 'GET', includeAuth: true, signal: controller.signal }),
        );
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        const profile = data?.data?.profile ?? data?.data ?? {};
        setRecipient((prev) => ({
          first_name: prev.first_name || profile.first_name || '',
          last_name: prev.last_name || profile.last_name || '',
          phone: prev.phone || profile.phone || '',
        }));
      } catch (err) {
        if (err.name === 'AbortError') return;
        console.error('CheckoutPage: profile request failed', err);
      }
    })();
    return () => controller.abort();
  }, [baseUrl, buildRequestInit]);

  const fetchAddresses = async (signal) => {
    setIsLoadingAddresses(true);
    setLoadError('');
    try {
      const response = await fetch(
        `${baseUrl}/api/customers/addresses`,
        buildRequestInit({
          method: 'GET',
          includeAuth: true,
          signal,
        }),
      );
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(data.message || `خطأ: ${response.status}`);
      }
      const list = data?.data?.addresses ?? [];
      setAddresses(list);
      if (list.length) {
        setSelectedValue(formatAddressLabel(list[0]));
        setShowAddForm(false);
      } else {
        setSelectedValue(ADD_NEW_OPTION);
        setShowAddForm(true);
      }
    } catch (err) {
      if (err.name === 'AbortError') {
        return;
      }
      setLoadError('تعذّر تحميل العناوين');
    } finally {
      if (!signal?.aborted) {
        setIsLoadingAddresses(false);
      }
    }
  };

  const clearCheckoutError = (key) => {
    setCheckoutErrors((prev) => {
      if (!prev[key] && !prev.general) return prev;
      const next = { ...prev };
      delete next[key];
      delete next.general;
      return next;
    });
  };

  const handleAddressSelect = (e) => {
    const v = e.target.value;
    setSelectedValue(v);
    setShowAddForm(v === ADD_NEW_OPTION);
    if (v !== ADD_NEW_OPTION) setFormError('');
    clearCheckoutError('address_id');
  };

  const handleRecipientChange = (e) => {
    const { name, value } = e.target;
    setRecipient((prev) => ({ ...prev, [name]: value }));
    clearCheckoutError(name);
  };

  const handleFieldChange = (e) => {
    const { name, value } = e.target;
    setAddressForm((p) => ({ ...p, [name]: value }));
    setFieldErrors((prev) => {
      if (!prev[name]) return prev;
      const next = { ...prev };
      delete next[name];
      return next;
    });
  };

  const handleAddAddress = async (e) => {
    e.preventDefault?.();
    setFormError('');
    const { street, city, zip_code, country } = addressForm;
    const next = {};
    if (!street.trim()) next.street = 'مطلوب';
    if (!city.trim()) next.city = 'مطلوب';
    if (!zip_code.trim()) next.zip_code = 'مطلوب';
    if (!country.trim()) next.country = 'مطلوب';
    if (Object.keys(next).length) {
      setFieldErrors(next);
      setFormError('يرجى تعبئة الحقول المطلوبة');
      return;
    }
    setFieldErrors({});
    setIsSubmittingAddress(true);
    try {
      const res = await fetch(
        `${baseUrl}/api/customers/addresses`,
        buildRequestInit({
          method: 'POST',
          includeAuth: true,
          body: JSON.stringify({ street, city, zip_code, country }),
        }),
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.message || `خطأ: ${res.status}`);
      const created = data?.data?.address;
      if (created) {
        setAddresses((prev) => [...prev, created]);
        setSelectedValue(formatAddressLabel(created));
      } else {
        // Fallback: re-fetch and select last entry
        const r = await fetch(
          `${baseUrl}/api/customers/addresses`,
          buildRequestInit({
            method: 'GET',
            includeAuth: true,
          }),
        );
        const d = await r.json().catch(() => ({}));
        const list = d?.data?.addresses ?? [];
        setAddresses(list);
        if (list.length) setSelectedValue(formatAddressLabel(list[list.length - 1]));
      }
      setAddressForm(emptyAddressForm);
      setShowAddForm(false);
      clearCheckoutError('address_id');
    } catch (err) {
      setFormError(err.message || 'فشل إضافة العنوان');
    } finally {
      setIsSubmittingAddress(false);
    }
  };

  const productCarts = cartSummary?.product_carts ?? [];
  const isCartEmpty = summaryState === 'ready' && productCarts.length === 0;
  const summaryItems = productCarts.map((item) => {
    const unitPrice = Number(item.current_unit_price ?? item.product?.price ?? item.sum_price / (item.count || 1)) || 0;
    return {
      name: item.product?.name ?? `#${item.product_id}`,
      unitPrice: formatPrice(unitPrice),
      qty: item.count,
      subtotal: formatPrice(item.current_sum_price ?? item.sum_price),
    };
  });
  const subtotal = Number(cartSummary?.subtotal) || 0;
  const discount = Number(cartSummary?.discount) || 0;
  const wrappingCost = Number(checkoutQuote?.wrapping_cost ?? cartSummary?.wrapping_cost) || 0;
  const shippingCost = Number(checkoutQuote?.shipping_cost) || 0;
  const total = Number(checkoutQuote?.total) || 0;
  const priceReviewRequired = Boolean(cartSummary?.price_review_required || reviewAfterConflict);

  const handlePlaceOrder = async () => {
    const nextErrors = {};
    if (!recipient.first_name.trim()) nextErrors.first_name = FIELD_ERROR_MESSAGES.first_name;
    if (!recipient.last_name.trim()) nextErrors.last_name = FIELD_ERROR_MESSAGES.last_name;
    if (!recipient.phone.trim()) nextErrors.phone = FIELD_ERROR_MESSAGES.phone;
    if (!selectedAddress) nextErrors.address_id = 'يُرجى اختيار عنوان توصيل قبل المتابعة';
    if (quoteState !== 'ready') nextErrors.general = 'انتظر تحميل تكلفة الشحن حسب عنوانك قبل تأكيد الطلب.';
    if (Object.keys(nextErrors).length) {
      setCheckoutErrors(nextErrors);
      return;
    }

    setCheckoutErrors({});
    setIsPlacingOrder(true);
    try {
      const res = await fetch(
        `${baseUrl}/api/customers/checkout`,
        buildRequestInit({
          method: 'POST',
          includeAuth: true,
          headers: { Accept: 'application/json' },
          body: JSON.stringify({
            first_name: recipient.first_name.trim(),
            last_name: recipient.last_name.trim(),
            phone: recipient.phone.trim(),
            address_id: selectedAddress.id,
            shipping_type: shippingSpeed,
            payment_method: OFFLINE_PAYMENT_METHOD,
            note: orderNotes.trim() || null,
            ...(priceReviewRequired && priceReviewAcknowledged
              ? { price_review_token: cartSummary?.price_review_token }
              : {}),
          }),
        }),
      );
      const data = await res.json().catch(() => ({}));
      if (res.status === 422 && data?.errors) {
        setCheckoutErrors(mapCheckoutErrors(data.errors));
        return;
      }
      if (data?.message === PRICE_REVIEW_REQUIRED_MESSAGE) {
        setPriceReviewAcknowledged(false);
        setReviewAfterConflict(true);
        setCheckoutErrors({ general: PRICE_REVIEW_ERROR_MESSAGE });
        try {
          const summaryResponse = await fetch(
            `${baseUrl}/api/customers/cart-summary`,
            buildRequestInit({ method: 'GET', includeAuth: true }),
          );
          const summaryData = await summaryResponse.json().catch(() => ({}));
          if (summaryResponse.ok) {
            setCartSummary(summaryData?.data ?? null);
            setSummaryState('ready');
          }
        } catch (err) {
          console.error('CheckoutPage: price review quote refresh failed', err);
        }
        return;
      }
      if (res.status === 409 && Array.isArray(data?.data?.unavailable_items)) {
        setStockUnavailableItems(data.data.unavailable_items);
        setCheckoutErrors({ general: 'تعذّر تأكيد الطلب لأن بعض الكميات لم تعد متاحة. راجع المتاح واختر الكمية بنفسك.' });
        try {
          const summaryResponse = await fetch(
            `${baseUrl}/api/customers/cart-summary`,
            buildRequestInit({ method: 'GET', includeAuth: true }),
          );
          const summaryData = await summaryResponse.json().catch(() => ({}));
          if (summaryResponse.ok) {
            setCartSummary(summaryData?.data ?? null);
            setSummaryState('ready');
          }
        } catch (err) {
          console.error('CheckoutPage: inventory quote refresh failed', err);
        }
        await onCartChange?.();
        return;
      }
      if (!res.ok) {
        setCheckoutErrors({
          general: CHECKOUT_FAILURE_MESSAGES[data?.message] ?? 'تعذّر إتمام الطلب. يرجى المحاولة لاحقاً.',
        });
        return;
      }
      const order = data?.data?.order;
      setStockUnavailableItems([]);
      await onCartChange?.();
      onNavigate?.('confirmation', { order });
    } catch (err) {
      console.error('CheckoutPage: checkout request failed', err);
      setCheckoutErrors({ general: 'تعذّر الاتصال بالخادم. حاول مرة أخرى.' });
    } finally {
      setIsPlacingOrder(false);
    }
  };

  if (isCartEmpty) {
    return (
      <div className={styles.page}>
        <SectionHeader title="إتمام الطلب" />
        <EmptyState
          icon={ShoppingBag}
          title="سلتك فارغة"
          description="أضف منتجاً إلى السلة قبل إتمام الطلب."
          actionLabel="تصفّح المتجر"
          onAction={() => onNavigate?.('shop')}
        />
      </div>
    );
  }

  return (
    <div className={styles.page}>
      <SectionHeader title="إتمام الطلب" />

      <div className={styles.grid}>
        {/* ── Left column ── */}
        <div>
          {/* 1. Shipping info */}
          <div className={styles.card}>
            <h3 className={styles.cardHeading}>
              <MapPin size={18} />
              معلومات الشحن
            </h3>

            <div className={styles.twoCol}>
              <InputField
                label="الاسم الأول"
                name="first_name"
                autoComplete="given-name"
                value={recipient.first_name}
                onChange={handleRecipientChange}
                required
                error={checkoutErrors.first_name}
              />
              <InputField
                label="اسم العائلة"
                name="last_name"
                autoComplete="family-name"
                value={recipient.last_name}
                onChange={handleRecipientChange}
                required
                error={checkoutErrors.last_name}
              />
            </div>
            <InputField
              label="رقم الهاتف"
              name="phone"
              type="tel"
              autoComplete="tel"
              placeholder="+963 XXX XXX XXX"
              value={recipient.phone}
              onChange={handleRecipientChange}
              required
              error={checkoutErrors.phone}
            />

            {isLoadingAddresses ? (
              <Skeleton variant="row" count={3} />
            ) : loadError ? (
              <p className={styles.errorMsg} role="alert" aria-live="polite">{loadError}</p>
            ) : (
              <>
                <InputField
                  label="عنوان التوصيل"
                  select
                  name="address_choice"
                  value={selectedValue}
                  onChange={handleAddressSelect}
                  options={[...addresses.map(formatAddressLabel), ADD_NEW_OPTION]}
                  required
                  error={checkoutErrors.address_id}
                />

                {showAddForm ? (
                  <div className={styles.inlineForm}>
                    <div className={styles.twoCol}>
                      <InputField
                        label="الشارع"
                        name="street"
                        placeholder="Al Hamra Street"
                        value={addressForm.street}
                        onChange={handleFieldChange}
                        disabled={isSubmittingAddress}
                        required
                        error={fieldErrors.street}
                      />
                      <InputField
                        label="المدينة"
                        name="city"
                        placeholder="Damascus"
                        value={addressForm.city}
                        onChange={handleFieldChange}
                        disabled={isSubmittingAddress}
                        required
                        error={fieldErrors.city}
                      />
                      <InputField
                        label="الرمز البريدي"
                        name="zip_code"
                        placeholder="12345"
                        value={addressForm.zip_code}
                        onChange={handleFieldChange}
                        disabled={isSubmittingAddress}
                        required
                        error={fieldErrors.zip_code}
                      />
                      <InputField
                        label="البلد"
                        name="country"
                        placeholder="Syria"
                        value={addressForm.country}
                        onChange={handleFieldChange}
                        disabled={isSubmittingAddress}
                        required
                        error={fieldErrors.country}
                      />
                    </div>
                    {formError ? (
                      <p className={styles.errorMsg} role="alert" aria-live="polite">{formError}</p>
                    ) : null}
                    <Button
                      variant="primary"
                      type="button"
                      icon={<Plus size={16} />}
                      onClick={handleAddAddress}
                      disabled={isSubmittingAddress}
                    >
                      {isSubmittingAddress ? 'جاري الحفظ...' : 'حفظ العنوان'}
                    </Button>
                  </div>
                ) : null}
              </>
            )}
          </div>

          {/* 2. Shipping method */}
          <div className={styles.card}>
            <h3 className={styles.cardHeading}>
              <Truck size={18} />
              طريقة الشحن
            </h3>
            {Object.entries(SHIPPING_OPTIONS).map(([value, option]) => (
              <label
                key={value}
                className={`${styles.radioCard} ${shippingSpeed === value ? styles.radioCardChecked : ''}`}
              >
                <input
                  type="radio"
                  name="shipping"
                  value={value}
                  checked={shippingSpeed === value}
                  onChange={() => {
                    setShippingSpeed(value);
                    clearCheckoutError('shipping_type');
                  }}
                />
                <span className={styles.radioCardLabel}>{option.label}</span>
                {shippingSpeed === value ? (
                  <Check size={14} className={styles.radioCheckGlyph} aria-hidden="true" />
                ) : null}
              </label>
            ))}
            {quoteState === 'loading' ? (
              <p className={styles.quoteStatus} role="status">جارٍ احتساب الشحن حسب عنوان التوصيل…</p>
            ) : quoteState === 'error' ? (
              <p className={styles.errorMsg} role="alert">تعذّر احتساب الشحن. أعد اختيار عنوان التوصيل أو أعد تحميل الصفحة.</p>
            ) : checkoutQuote ? (
              <p className={styles.quoteStatus} role="status">
                رسوم الشحن إلى {checkoutQuote.destination.city}، {checkoutQuote.destination.country}:
                {' '}{formatPrice(checkoutQuote.shipping_cost)} $
              </p>
            ) : null}
            {checkoutErrors.shipping_type ? (
              <p className={styles.errorMsg} role="alert">{checkoutErrors.shipping_type}</p>
            ) : null}
          </div>

          {/* 3. Payment */}
          <section data-stripe-mount-target className={styles.card}>
            <h3 className={styles.cardHeading}>
              <CreditCard size={18} />
              طريقة الدفع
            </h3>

            {PAYMENTS_ENABLED && clientSecret ? (
              <Elements stripe={stripePromise} options={elementsOptions}>
                <StripePaymentForm totalLabel={`$ ${formatPrice(total)}`} />
              </Elements>
            ) : (
              <>
                <p className={styles.stateMsg}>
                  الدفع عند الاستلام: تدفع ثمن طلبك نقداً عند وصوله إليك.
                </p>
                {checkoutErrors.payment_method ? (
                  <p className={styles.errorMsg} role="alert">{checkoutErrors.payment_method}</p>
                ) : null}
                <InputField
                  label="ملاحظات على الطلب (اختياري)"
                  textarea
                  name="note"
                  value={orderNotes}
                  onChange={(e) => {
                    setOrderNotes(e.target.value);
                    clearCheckoutError('note');
                  }}
                  placeholder="مثلاً: قطعة هدية، يرجى تغليفها بعناية..."
                  error={checkoutErrors.note}
                />
                {checkoutErrors.general ? (
                  <p className={styles.errorMsg} role="alert" aria-live="polite">{checkoutErrors.general}</p>
                ) : null}
                {stockUnavailableItems.length > 0 ? (
                  <div className={styles.stockConflict} role="alert">
                    <h4>راجع الكميات المتاحة</h4>
                    <ul>
                      {stockUnavailableItems.map((item) => (
                        <li key={item.product_id ?? item.name}>
                          {item.name}: طلبت {formatQuantity(item.requested_quantity)}، والمتاح الآن {formatQuantity(item.available_quantity)}.
                        </li>
                      ))}
                    </ul>
                    <div className={styles.stockActions}>
                      <Button variant="outline" onClick={() => onNavigate?.('cart')}>
                        العودة للسلة واختيار الكمية
                      </Button>
                      <Button variant="ghost" onClick={() => onNavigate?.('contact')}>
                        التواصل مع دعم المتجر الإلكتروني
                      </Button>
                    </div>
                  </div>
                ) : null}
                {priceReviewRequired ? (
                  <div className={styles.priceReview}>
                    <p>راجع السعر الحالي لكل قطعة في الملخص قبل تأكيد الطلب.</p>
                    <label>
                      <input
                        type="checkbox"
                        checked={priceReviewAcknowledged}
                        onChange={(event) => setPriceReviewAcknowledged(event.target.checked)}
                      />
                      <span>{PRICE_REVIEW_CHECKBOX_LABEL}</span>
                    </label>
                  </div>
                ) : null}
                <Button
                  variant="primary"
                  full
                  onClick={handlePlaceOrder}
                  disabled={isPlacingOrder || summaryState !== 'ready' || quoteState !== 'ready' || (priceReviewRequired && !priceReviewAcknowledged)}
                >
                  {isPlacingOrder ? 'جاري تأكيد الطلب…' : 'تأكيد الطلب'}
                </Button>
              </>
            )}
          </section>
        </div>

        {/* ── Right column ── */}
        {summaryState === 'loading' ? (
          <aside className={styles.card}>
            <Skeleton variant="row" count={4} />
          </aside>
        ) : summaryState === 'error' ? (
          <aside className={styles.card}>
            <p className={styles.errorMsg} role="alert">تعذّر تحميل ملخص الطلب</p>
          </aside>
        ) : (
          <OrderSummary
            items={summaryItems}
            totalItems={cartSummary?.items_count}
            subtotal={formatPrice(subtotal)}
            discount={discount > 0 ? formatPrice(discount) : undefined}
            shipping={formatPrice(shippingCost)}
            wrapping={formatPrice(wrappingCost)}
            total={formatPrice(total)}
          />
        )}
      </div>
    </div>
  );
}

export default CheckoutPage;

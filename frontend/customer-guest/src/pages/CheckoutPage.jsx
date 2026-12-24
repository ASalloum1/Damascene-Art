import { soldOutCopy } from '../utils/soldOutCopy.js';
import { cartQuantities } from '../utils/cartQuantities.js';
import { formatPrice } from '../utils/currency.js';
import { resolveImageUrl } from '../utils/imageUrl.js';
import { SHIPPING_COPY } from '../utils/shippingCopy.js';
import { apiErrorMessage } from '../../../shared/apiErrorMessages.mjs';
import { countryName, countryOptions, suggestedCountry } from '../../../shared/countries.mjs';
import { focusFirstInvalid } from '../../../shared/focusFirstInvalid.mjs';
import { customerFetch } from '../api/customerAuth.js';
import { customerErrorMessage, refusedField } from '../utils/customerApi.js';
import { ADDRESS_FIELDS, ADDRESS_FIELD_ERRORS, saveAddress } from './customerAccount/addresses/addressApi.js';
import { lazy, Suspense, useId, useRef, useState, useEffect, useMemo } from 'react';
import { MapPin, Truck, CreditCard, Plus, Check, ShoppingBag } from 'lucide-react';
import { useApi } from '../context/apiContext.js';
import { SectionHeader } from '../components/SectionHeader.jsx';
import { InputField } from '../components/InputField.jsx';
import { GrowingNote } from '../components/GrowingNote.jsx';
import { Button } from '../components/Button.jsx';
import { Skeleton } from '../components/Skeleton.jsx';
import { EmptyState } from '../components/EmptyState.jsx';
import { LoadErrorCard } from '../components/LoadErrorCard.jsx';
import { OrderSummary } from '../components/OrderSummary.jsx';
import { useToast } from '../components/toastContext.js';
import { formatNumber, paymentLabel, useAccountLanguage } from './customerAccount/format.js';
import { OrderLimitExceeded, OrderLimitHint, SoldOutRefusal, StockRefusal } from '../components/OrderLimitHint.jsx';
import { cartLineName, ORDERS_COPY } from './customerAccount/orders/orderCopy.js';
import './customerAccount/accountSurface.css';
import receipt from './customerAccount/orders/OrdersC.module.css';
import styles from './CheckoutPage.module.css';

const StripeCheckout = lazy(() => import('./StripeCheckout.jsx'));

// The backend has no payments route yet (no payment intent, no webhook), so
// orders are placed as cash on delivery and the Stripe step stays hidden.
// Turn this on once a payments backend can hand the page a client secret.
const PAYMENTS_ENABLED = false;

const ADD_NEW_OPTION = '+ إضافة عنوان جديد';
const formatAddressLabel = (addr, lang) => [addr.street, addr.city, countryName(addr.country, lang)].filter(Boolean).join(', ');
const emptyAddressForm = () => ({ street: '', city: '', zip_code: '', country: suggestedCountry() });

const REQUIRED_FIELD = { ar: 'مطلوب', en: 'Required' };
const FIELD_ERROR_MESSAGES = {
  first_name: { ar: 'يرجى إدخال الاسم الأول', en: 'Enter your first name.' },
  last_name: { ar: 'يرجى إدخال اسم العائلة', en: 'Enter your last name.' },
  phone: { ar: 'يرجى إدخال رقم هاتف صحيح', en: 'Enter a valid phone number.' },
  address_id: { ar: 'يرجى اختيار عنوان توصيل صالح', en: 'Choose a valid delivery address.' },
  note: { ar: 'الملاحظات غير صالحة', en: 'Check the order notes.' },
};
const ADDRESS_ERROR_KEYS = ['address_id', ...ADDRESS_FIELDS];

// Turns a 422 response into one message per field.
const mapCheckoutErrors = (errors) => {
  const mapped = {};
  Object.keys(errors ?? {}).forEach((key) => {
    if (ADDRESS_ERROR_KEYS.includes(key)) {
      mapped.address_id = FIELD_ERROR_MESSAGES.address_id;
    } else if (FIELD_ERROR_MESSAGES[key]) {
      mapped[key] = FIELD_ERROR_MESSAGES[key];
    }
  });
  return mapped;
};

const PRICE_REVIEW_REQUIRED_MESSAGE = 'Cart prices changed. Review the current prices before confirming.';
const PRICE_REVIEW_ERROR_MESSAGE = 'تغيّرت أسعار السلة. راجع الأسعار الحالية ووافق عليها قبل إتمام الطلب.';
const PRICE_REVIEW_CHECKBOX_LABEL = 'أوافق على الأسعار المحدثة قبل تأكيد الطلب';

function CheckoutLayout({ children }) {
  const { lang, dir, theme, english } = useAccountLanguage();
  return (
    <div className="account-surface" lang={lang} dir={dir} data-auth-theme={theme}>
      <div className={styles.page}>
        <SectionHeader as="h1" title={english ? 'Checkout' : 'إتمام الطلب'} />
        {children}
      </div>
    </div>
  );
}

/** The refused products from cart lines or the server, which repeats a product added twice. Deleted ones have no id. */
const eachProductOnce = (items) => items
  .filter(({ product_id: id }, index) => id === null || items.findIndex((item) => item.product_id === id) === index)
  .map(({ product_id, name }) => ({ product_id, name }));

function CheckoutProducts({ items, lang, refusal, onNavigate }) {
  const copy = ORDERS_COPY[lang];
  const counts = cartQuantities(items);
  const limits = new Map(refusal?.limits?.map((item) => [item.product_id, item.max_quantity]));
  return (
    <ul className={`${receipt.lines} ${styles.products}`}>
      {items.map((item) => {
        const image = resolveImageUrl(item.product?.image);
        const { count, firstId } = counts.get(item.product_id);
        const limit = limits.get(item.product_id) ?? item.max_quantity;
        const showHint = item.id === firstId && !refusal?.items && item.in_stock && count >= limit
          && (item.quantity_available || limits.has(item.product_id));
        const unit = item.current_unit_price ?? item.product?.price ?? item.sum_price / (item.count || 1);
        return (
          <li key={item.id} className={receipt.line}>
            {image ? <img className={receipt.thumb} width="56" height="56" src={image} alt="" loading="lazy" /> : <span className={receipt.thumb} aria-hidden="true" />}
            <div className={receipt.lineInfo}>
              <p className={receipt.lineName}><bdi>{cartLineName(item, lang)}</bdi></p>
              <p className={receipt.meta}>
                {copy.quantity('')}<bdi dir="ltr">{formatNumber(item.count, lang)}</bdi>
                {' · '}{item.in_stock === false
                  ? soldOutCopy[lang].now
                  : <span className="tabular"><bdi dir="ltr">{formatPrice(unit)}</bdi> {copy.unitPrice}</span>}
              </p>
              {count > limit && <p className={styles.errorMsg}><OrderLimitExceeded limit={limit} english={lang === 'en'} /></p>}
              {showHint && <OrderLimitHint productId={item.product_id} limit={limit} english={lang === 'en'} onNavigate={onNavigate} />}
            </div>
            {item.in_stock === false
              ? null
              : <span className={receipt.amount}><bdi dir="ltr" className="tabular">{formatPrice(item.current_sum_price ?? item.sum_price)}</bdi></span>}
          </li>
        );
      })}
    </ul>
  );
}

export function CheckoutPage({ onNavigate, onCartChange }) {
  const { lang, english } = useAccountLanguage();
  const shipping = SHIPPING_COPY[lang];
  const { baseUrl, buildRequestInit } = useApi();
  const { showToast } = useToast();
  const notifyFailure = (message) => showToast({ message, type: 'error', lang, dismissLabel: english ? 'Close' : 'إغلاق الإشعار' });
  const [addresses, setAddresses] = useState([]);
  const [selectedValue, setSelectedValue] = useState('');
  const [isLoadingAddresses, setIsLoadingAddresses] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [showAddForm, setShowAddForm] = useState(false);
  const [addressForm, setAddressForm] = useState(emptyAddressForm);
  const [isSubmittingAddress, setIsSubmittingAddress] = useState(false);
  const [fieldErrors, setFieldErrors] = useState({});
  const [recipient, setRecipient] = useState({ first_name: '', last_name: '', phone: '' });
  // The confirm button waits for the saved name and phone, or it would call the empty fields wrong.
  const [profileSettled, setProfileSettled] = useState(false);
  const [orderNotes, setOrderNotes] = useState('');
  const [cartSummary, setCartSummary] = useState(null);
  const [quantityRefusal, setQuantityRefusal] = useState(null);
  const [priceReviewAcknowledged, setPriceReviewAcknowledged] = useState(false);
  const [reviewAfterConflict, setReviewAfterConflict] = useState(false);
  const [summaryState, setSummaryState] = useState('loading');
  const [checkoutErrors, setCheckoutErrors] = useState({});
  const [isPlacingOrder, setIsPlacingOrder] = useState(false);
  // Set by a future payments route; until then the Stripe step is hidden.
  const [clientSecret] = useState('');
  const waitId = useId();
  const formRef = useRef(null);
  const addressFormRef = useRef(null);
  const selectedAddress = useMemo(
    () => addresses.find((address) => String(address.id) === selectedValue),
    [addresses, selectedValue],
  );

  useEffect(() => {
    const controller = new AbortController();
    fetchAddresses(controller.signal);
    fetchSummary(controller.signal);
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Pre-fill the recipient from GET /api/customers/profile.
  useEffect(() => {
    const controller = new AbortController();
    (async () => {
      try {
        const res = await customerFetch(
          `${baseUrl}/api/customers/profile`,
          buildRequestInit({ method: 'GET', signal: controller.signal }),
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
      setProfileSettled(true);
    })();
    return () => controller.abort();
  }, [baseUrl, buildRequestInit]);

  // Order summary from GET /api/customers/cart-summary.
  const fetchSummary = async (signal) => {
    setSummaryState('loading');
    try {
      const res = await customerFetch(
        `${baseUrl}/api/customers/cart-summary`,
        buildRequestInit({ method: 'GET', signal }),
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
  };

  const fetchAddresses = async (signal) => {
    setIsLoadingAddresses(true);
    setLoadError(false);
    try {
      const response = await customerFetch(
        `${baseUrl}/api/customers/addresses`,
        buildRequestInit({
          method: 'GET',

          signal,
        }),
      );
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(data.message || `${english ? 'Error' : 'خطأ'}: ${response.status}`);
      }
      const list = data?.data?.addresses ?? [];
      setAddresses(list);
      if (list.length) {
        setSelectedValue(String(list[0].id));
        setShowAddForm(false);
      } else {
        setSelectedValue(ADD_NEW_OPTION);
        setShowAddForm(true);
      }
    } catch (err) {
      if (err.name === 'AbortError') {
        return;
      }
      setLoadError(true);
    } finally {
      if (!signal?.aborted) {
        setIsLoadingAddresses(false);
      }
    }
  };

  const clearCheckoutError = (key) => {
    setCheckoutErrors((prev) => {
      if (!prev[key]) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  };

  const handleAddressSelect = (e) => {
    const v = e.target.value;
    setSelectedValue(v);
    setShowAddForm(v === ADD_NEW_OPTION);
    if (v !== ADD_NEW_OPTION) setFieldErrors({});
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
    const next = {};
    for (const field of ADDRESS_FIELDS) {
      if (!addressForm[field].trim()) next[field] = REQUIRED_FIELD;
    }
    if (Object.keys(next).length) {
      setFieldErrors(next);
      focusFirstInvalid(addressFormRef);
      return;
    }
    setFieldErrors({});
    setIsSubmittingAddress(true);
    try {
      const created = await saveAddress({ baseUrl, buildRequestInit, customerFetch }, addressForm, null, lang);
      if (created) {
        setAddresses((prev) => [...prev, created]);
        setSelectedValue(String(created.id));
      } else {
        // Fallback: re-fetch and select last entry
        const r = await customerFetch(
          `${baseUrl}/api/customers/addresses`,
          buildRequestInit({
            method: 'GET',

          }),
        );
        const d = await r.json().catch(() => ({}));
        const list = d?.data?.addresses ?? [];
        setAddresses(list);
        if (list.length) setSelectedValue(String(list[list.length - 1].id));
      }
      setAddressForm(emptyAddressForm);
      setShowAddForm(false);
      clearCheckoutError('address_id');
      // The pressed button goes with the form.
      requestAnimationFrame(() => formRef.current?.querySelector('[name="address_choice"]')?.focus());
    } catch (err) {
      // #243 round 2: a refused field is named under it; any other failure is a Toast.
      const field = refusedField(err, ADDRESS_FIELDS);
      if (field) {
        setFieldErrors({ [field]: ADDRESS_FIELD_ERRORS[field] });
        focusFirstInvalid(addressFormRef);
      } else {
        notifyFailure(customerErrorMessage(err, { lang }));
      }
    } finally {
      setIsSubmittingAddress(false);
    }
  };

  // The country of the address in use, the one being typed included. Until there is one, the terms are those of Syria.
  const abroad = showAddForm ? addressForm.country !== 'SY' : selectedAddress?.is_domestic === false;
  const productCarts = cartSummary?.product_carts ?? [];
  const isCartEmpty = summaryState === 'ready' && productCarts.length === 0;
  // The refused products are all sold out, so lowering a quantity cannot help.
  const soldOutRefusal = Boolean(quantityRefusal?.items?.every(
    (item) => productCarts.find((row) => row.product_id === item.product_id)?.in_stock === false,
  ));
  const discount = Number(cartSummary?.discount) || 0;
  const total = Number(cartSummary?.total) || 0;
  const priceReviewRequired = Boolean(cartSummary?.price_review_required || reviewAfterConflict);

  const handlePlaceOrder = async () => {
    const nextErrors = {};
    if (!recipient.first_name.trim()) nextErrors.first_name = FIELD_ERROR_MESSAGES.first_name;
    if (!recipient.last_name.trim()) nextErrors.last_name = FIELD_ERROR_MESSAGES.last_name;
    if (!recipient.phone.trim()) nextErrors.phone = FIELD_ERROR_MESSAGES.phone;
    if (!selectedAddress) nextErrors.address_id = FIELD_ERROR_MESSAGES.address_id;
    if (Object.keys(nextErrors).length) {
      setCheckoutErrors(nextErrors);
      focusFirstInvalid(formRef);
      return;
    }

    setCheckoutErrors({});
    // The summary shows no price for a sold-out line. If its stock returns after the summary loads,
    // the server would accept and charge it, so the customer goes back to the cart first.
    const soldOut = productCarts.filter((item) => item.in_stock === false);
    if (soldOut.length) {
      setQuantityRefusal({ items: eachProductOnce(soldOut) });
      return;
    }
    setIsPlacingOrder(true);
    try {
      const res = await customerFetch(
        `${baseUrl}/api/customers/checkout`,
        buildRequestInit({
          method: 'POST',

          headers: { Accept: 'application/json', 'Accept-Language': lang },
          body: JSON.stringify({
            first_name: recipient.first_name.trim(),
            last_name: recipient.last_name.trim(),
            phone: recipient.phone.trim(),
            address_id: selectedAddress.id,
            shipping_type: 'standard',
            payment_method: cartSummary.payment_method,
            note: orderNotes.trim() || null,
            ...(priceReviewRequired && priceReviewAcknowledged
              ? { price_review_token: cartSummary?.price_review_token }
              : {}),
          }),
        }),
      );
      const data = await res.json().catch(() => ({}));
      if (res.status === 422 && data?.code === 'cart_quantity_limit') {
        setQuantityRefusal({ limits: data.data.over_limit_items });
        return;
      }
      if (res.status === 422 && data?.errors) {
        const fields = mapCheckoutErrors(data.errors);
        setCheckoutErrors(fields);
        focusFirstInvalid(formRef);
        if (data.errors.payment_method || !Object.keys(fields).length) {
          notifyFailure(apiErrorMessage({ status: res.status, body: data }, {
            lang,
            byField: {
              payment_method: english
                ? 'This payment method is unavailable. Refresh the page and try again.'
                : 'طريقة الدفع غير متاحة، حدّث الصفحة ثم أعد المحاولة.',
            },
          }));
        }
        return;
      }
      if (data?.message === PRICE_REVIEW_REQUIRED_MESSAGE) {
        setPriceReviewAcknowledged(false);
        setReviewAfterConflict(true);
        notifyFailure(english ? 'Cart prices have changed. Review and accept the current prices before checkout.' : PRICE_REVIEW_ERROR_MESSAGE);
        try {
          const summaryResponse = await customerFetch(
            `${baseUrl}/api/customers/cart-summary`,
            buildRequestInit({ method: 'GET' }),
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
        setQuantityRefusal({ items: eachProductOnce(data.data.unavailable_items) });
        try {
          const summaryResponse = await customerFetch(
            `${baseUrl}/api/customers/cart-summary`,
            buildRequestInit({ method: 'GET' }),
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
        const emptyCart = data?.message === 'Your cart is empty.' || data?.message === 'No in progress cart found.';
        notifyFailure(emptyCart
          ? (english ? 'Your cart is empty. Add a product before checkout.' : 'سلتك فارغة، أضف منتجاً قبل إتمام الطلب.')
          : apiErrorMessage({ status: res.status, body: data }, { lang }));
        return;
      }
      const order = data?.data?.order;
      setQuantityRefusal(null);
      // The order is placed and the cart is empty: the confirmation does not wait for the count.
      onCartChange?.({ emptied: true });
      onNavigate?.('confirmation', { order }, { replace: true });
    } catch (err) {
      console.error('CheckoutPage: checkout request failed', err);
      notifyFailure(customerErrorMessage(err, { lang }));
    } finally {
      setIsPlacingOrder(false);
    }
  };

  if (isCartEmpty) {
    return (
      <CheckoutLayout>
        <EmptyState
          icon={ShoppingBag}
          title={english ? 'Your cart is empty' : 'سلتك فارغة'}
          description={english ? 'Add a product to your cart before checkout.' : 'أضف منتجاً إلى السلة قبل إتمام الطلب.'}
          actionLabel={english ? 'Browse the shop' : 'تصفّح المتجر'}
          onAction={() => onNavigate?.('shop')}
        />
      </CheckoutLayout>
    );
  }

  const summary = summaryState === 'loading' ? (
    <aside className={styles.card}>
      <Skeleton variant="row" count={4} />
    </aside>
  ) : summaryState === 'error' ? (
    <aside>
      <LoadErrorCard compact title={english ? 'Could not load the order summary' : 'تعذّر تحميل ملخص الطلب'} onRetry={() => fetchSummary()} />
    </aside>
  ) : (
    <OrderSummary
      subtotal={discount > 0 ? formatPrice(cartSummary.subtotal) : undefined}
      discount={discount > 0 ? formatPrice(-discount) : undefined}
      lang={lang}
      total={formatPrice(total)}
    >
      <p className={styles.productCount}>
        {english ? 'Total products' : 'إجمالي المنتجات'}: <strong><bdi dir="ltr">{formatNumber(cartSummary.items_count, lang)}</bdi></strong>
      </p>
      <CheckoutProducts items={productCarts} lang={lang} refusal={quantityRefusal} onNavigate={onNavigate} />
    </OrderSummary>
  );

  return (
    <CheckoutLayout>
      <div ref={formRef} className={styles.grid}>
        <div className={styles.details}>
          {/* 1. Shipping info */}
          <div className={`${styles.card} ${styles.shippingInfo}`}>
            <h2 className={styles.cardHeading}>
              <MapPin size={18} aria-hidden="true" />
              {english ? 'Shipping information' : 'معلومات الشحن'}
            </h2>

            <div className={styles.twoCol}>
              <InputField
                label={english ? 'First name' : 'الاسم الأول'}
                name="first_name"
                autoComplete="given-name"
                value={recipient.first_name}
                onChange={handleRecipientChange}
                required
                error={checkoutErrors.first_name?.[lang]}
              />
              <InputField
                label={english ? 'Last name' : 'اسم العائلة'}
                name="last_name"
                autoComplete="family-name"
                value={recipient.last_name}
                onChange={handleRecipientChange}
                required
                error={checkoutErrors.last_name?.[lang]}
              />
            </div>
            <InputField
              label={english ? 'Phone number' : 'رقم الهاتف'}
              name="phone"
              type="tel"
              autoComplete="tel"
              placeholder="+963 XXX XXX XXX"
              value={recipient.phone}
              onChange={handleRecipientChange}
              required
              error={checkoutErrors.phone?.[lang]}
            />

            {isLoadingAddresses ? (
              <Skeleton variant="row" count={3} />
            ) : loadError ? (
              <LoadErrorCard compact title={english ? 'Could not load your addresses' : 'تعذّر تحميل العناوين'} onRetry={() => fetchAddresses()} />
            ) : (
              <>
                <InputField
                  label={english ? 'Delivery address' : 'عنوان التوصيل'}
                  select
                  name="address_choice"
                  value={selectedValue}
                  onChange={handleAddressSelect}
                  options={[...addresses.map((address) => ({
                    label: formatAddressLabel(address, lang), value: String(address.id),
                  })), { label: english ? '+ Add a new address' : ADD_NEW_OPTION, value: ADD_NEW_OPTION }]}
                  required
                  error={checkoutErrors.address_id?.[lang]}
                />

                {showAddForm ? (
                  <div ref={addressFormRef} className={styles.inlineForm}>
                    <div className={styles.twoCol}>
                      <InputField
                        label={english ? 'Street' : 'الشارع'}
                        name="street"
                        placeholder={english ? 'Al Hamra Street' : 'شارع الحمراء'}
                        value={addressForm.street}
                        onChange={handleFieldChange}
                        disabled={isSubmittingAddress}
                        required
                        error={fieldErrors.street?.[lang]}
                      />
                      <InputField
                        label={english ? 'City' : 'المدينة'}
                        name="city"
                        placeholder={english ? 'Damascus' : 'دمشق'}
                        value={addressForm.city}
                        onChange={handleFieldChange}
                        disabled={isSubmittingAddress}
                        required
                        error={fieldErrors.city?.[lang]}
                      />
                      <InputField
                        dir="ltr"
                        label={english ? 'Postal code' : 'الرمز البريدي'}
                        name="zip_code"
                        placeholder="12345"
                        value={addressForm.zip_code}
                        onChange={handleFieldChange}
                        disabled={isSubmittingAddress}
                        required
                        error={fieldErrors.zip_code?.[lang]}
                      />
                      <InputField
                        label={english ? 'Country' : 'البلد'}
                        name="country"
                        select
                        autoComplete="country"
                        options={countryOptions(lang)}
                        value={addressForm.country}
                        onChange={handleFieldChange}
                        disabled={isSubmittingAddress}
                        required
                        error={fieldErrors.country?.[lang]}
                      />
                    </div>
                    {Object.values(fieldErrors).includes(REQUIRED_FIELD) ? (
                      <p className={styles.errorMsg} role="alert" aria-live="polite">
                        {english ? 'Fill in the required fields.' : 'يرجى تعبئة الحقول المطلوبة'}
                      </p>
                    ) : null}
                    <Button
                      variant="primary"
                      type="button"
                      icon={<Plus size={16} aria-hidden="true" />}
                      onClick={handleAddAddress}
                      loading={isSubmittingAddress}
                    >
                      {isSubmittingAddress
                        ? (english ? 'Saving…' : 'جارٍ الحفظ…')
                        : (english ? 'Save address' : 'حفظ العنوان')}
                    </Button>
                  </div>
                ) : null}
              </>
            )}
          </div>

          {/* 2. Shipping method */}
          <div className={styles.card}>
            <h2 className={styles.cardHeading}>
              <Truck size={18} aria-hidden="true" />
              {shipping.method}
            </h2>
            <label className={`${styles.radioCard} ${styles.radioCardChecked}`}>
              <input type="radio" name="shipping" value="standard" checked readOnly />
              <span className={styles.radioCardLabel}>{shipping.standard}</span>
              <Check size={14} className={styles.radioCheckGlyph} aria-hidden="true" />
            </label>
            {abroad ? null : <p className={styles.quoteStatus}>{shipping.notice}</p>}
          </div>
        </div>

        {/* 3. The summary: beside the form on a wide screen, before the payment on a phone (owner, 2026-12-23) */}
        {summary}

        {/* 4. Payment */}
        <section data-stripe-mount-target className={`${styles.card} ${styles.payment}`}>
          <h2 className={styles.cardHeading}>
            <CreditCard size={18} aria-hidden="true" />
            {english ? 'Payment method' : 'طريقة الدفع'}
          </h2>

          {PAYMENTS_ENABLED && clientSecret ? (
            <Suspense fallback={<p role="status">{english ? 'Preparing payment…' : 'جارٍ إعداد الدفع…'}</p>}>
              <StripeCheckout clientSecret={clientSecret} totalLabel={formatPrice(total)} />
            </Suspense>
          ) : (
            <>
              {abroad ? <p className={styles.abroad}>{shipping.abroad}</p> : (
                <p className={styles.stateMsg}>
                  {cartSummary && (
                    <>
                      <strong><bdi>{paymentLabel(cartSummary, lang)}</bdi></strong>
                      {english ? 'Pay in cash when your order arrives.' : 'تدفع ثمن طلبك نقداً عند وصوله إليك.'}
                    </>
                  )}
                </p>
              )}
              <GrowingNote
                label={english ? 'Order notes (optional)' : 'ملاحظات على الطلب (اختياري)'}
                name="note"
                value={orderNotes}
                onChange={(e) => {
                  setOrderNotes(e.target.value);
                  clearCheckoutError('note');
                }}
                placeholder={english ? 'For example, call before delivery…' : 'مثلاً: اتصل بي قبل التوصيل…'}
                error={checkoutErrors.note?.[lang]}
              />
              {quantityRefusal && (
                <div className={styles.stockConflict} role="alert">
                  <h3>{soldOutRefusal ? soldOutCopy[lang].section : (english ? 'Review quantities' : 'راجع الكميات')}</h3>
                  <ul>
                    {(quantityRefusal.items ?? quantityRefusal.limits).map((item, index) => {
                      const line = productCarts.find((row) => row.product_id === item.product_id);
                      return (
                        <li key={item.product_id ?? `deleted-${index}`}>
                          <bdi>{line ? cartLineName(line, lang) : item.name}</bdi>
                          {item.max_quantity && <> <OrderLimitExceeded limit={item.max_quantity} english={english} /></>}
                        </li>
                      );
                    })}
                  </ul>
                  {quantityRefusal.items && (soldOutRefusal ? (
                    <SoldOutRefusal
                      productIds={quantityRefusal.items.map((item) => item.product_id)}
                      cartLines={productCarts}
                      english={english}
                      onNavigate={onNavigate}
                    />
                  ) : (
                    <StockRefusal
                      productId={quantityRefusal.items.length === 1 ? quantityRefusal.items[0].product_id : null}
                      english={english}
                      onNavigate={onNavigate}
                    />
                  ))}
                  <div className={styles.stockActions}>
                    <Button variant="outline" onClick={() => onNavigate?.('cart')}>
                      {soldOutRefusal
                        ? (english ? 'Back to cart' : 'العودة للسلة')
                        : (english ? 'Back to cart and choose a quantity' : 'العودة للسلة واختيار الكمية')}
                    </Button>
                  </div>
                </div>
              )}
              {priceReviewRequired ? (
                <div className={styles.priceReview}>
                  <p>{english ? 'Review each product’s current price in the summary before confirming.' : 'راجع السعر الحالي لكل منتج في الملخص قبل تأكيد الطلب.'}</p>
                  <label>
                    <input
                      type="checkbox"
                      checked={priceReviewAcknowledged}
                      onChange={(event) => setPriceReviewAcknowledged(event.target.checked)}
                    />
                    <span>{english ? 'I accept the updated prices before confirming my order' : PRICE_REVIEW_CHECKBOX_LABEL}</span>
                  </label>
                </div>
              ) : null}
              <Button
                variant="primary"
                full
                onClick={handlePlaceOrder}
                loading={isPlacingOrder}
                disabled={summaryState !== 'ready' || !profileSettled || !selectedAddress || (priceReviewRequired && !priceReviewAcknowledged)}
                aria-describedby={showAddForm ? waitId : undefined}
              >
                {isPlacingOrder
                  ? (english ? 'Confirming order…' : 'جارٍ تأكيد الطلب…')
                  : (english ? 'Confirm order' : 'تأكيد الطلب')}
              </Button>
              {showAddForm ? (
                <p id={waitId} className={styles.confirmWait}>
                  {english ? 'Save the address first to confirm your order' : 'احفظ العنوان أولاً لتأكيد الطلب'}
                </p>
              ) : null}
            </>
          )}
        </section>
      </div>
    </CheckoutLayout>
  );
}

export default CheckoutPage;

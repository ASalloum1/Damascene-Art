import { useMemo, useState } from 'react';
import { loadStripe } from '@stripe/stripe-js';
import { Elements, PaymentElement, useStripe, useElements } from '@stripe/react-stripe-js';
import { Button } from '../components/Button.jsx';
import styles from './CheckoutPage.module.css';

const stripePublishableKey = import.meta.env.VITE_STRIPE_PUBLISHABLE_KEY;
const stripePromise = stripePublishableKey ? loadStripe(stripePublishableKey) : null;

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
        {isPaying ? 'جارٍ تنفيذ الدفع…' : <>تأكيد الدفع: <bdi dir="ltr">{totalLabel}</bdi></>}
      </Button>
    </>
  );
}

function readStripePrimaryColor() {
  if (typeof window === 'undefined') return '#C8A45A';
  return getComputedStyle(document.documentElement).getPropertyValue('--color-gold').trim() || '#C8A45A';
}

export function StripeCheckout({ clientSecret, totalLabel }) {
  const [goldHex] = useState(readStripePrimaryColor);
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

  return (
    <Elements stripe={stripePromise} options={elementsOptions}>
      <StripePaymentForm totalLabel={totalLabel} />
    </Elements>
  );
}

export default StripeCheckout;

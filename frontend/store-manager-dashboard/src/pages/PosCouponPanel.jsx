import { useRef, useState } from 'react';
import { TicketPercent } from 'lucide-react';
import { formatCouponValue, normalizeCouponCode } from '../../../shared/coupons.mjs';
import { focusFirstInvalid } from '../../../shared/focusFirstInvalid.mjs';
import { isolateMoney } from '../../../shared/inlineValue.jsx';
import Button from '../components/ui/Button.jsx';
import styles from './PosSalesPage.module.css';

// R-PH's coupon panel, shared by the invoice and the paired scanner.
export default function PosCouponPanel({ english: isEn, appliedCoupon, onChange, disabled }) {
  const [couponCode, setCouponCode] = useState('');
  const [couponError, setCouponError] = useState('');
  const [busy, setBusy] = useState(false);
  const panel = useRef(null);
  const invalid = isEn ? 'Invalid or unavailable coupon.' : 'رمز الكوبون غير صالح أو غير متاح.';
  const description = appliedCoupon?.type
    ? (isEn ? `${formatCouponValue(appliedCoupon)} off total` : isolateMoney(`حسم ${formatCouponValue(appliedCoupon)} على الإجمالي`))
    : (isEn ? 'Coupon applied' : 'تم تطبيق الكوبون');

  async function submit(code) {
    if (busy || disabled) return;
    if (code === '') { setCouponError(invalid); focusFirstInvalid(panel); return; }
    setBusy(true);
    setCouponError('');
    try {
      await onChange(code);
      setCouponCode('');
    } catch (error) {
      console.error('PosCouponPanel.submit: failed', { status: error?.status });
      setCouponError(error?.status === 422 ? invalid : error?.status === 409
        ? (isEn ? 'The invoice changed. Check the laptop and try again.' : 'تغيّرت الفاتورة. تحقق من شاشة البيع ثم أعد المحاولة.')
        : (isEn ? 'Could not change the coupon. Try again.' : 'تعذّر تغيير الكوبون. أعد المحاولة.'));
      focusFirstInvalid(panel);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section ref={panel} className={styles.couponPanel} aria-labelledby="coupon-title">
      <div className={styles.couponHeading}>
        <div>
          <h3 id="coupon-title">{isEn ? 'Discount Coupon' : 'كوبون خصم'}</h3>
          <span>{isEn ? 'Optional' : 'اختياري'}</span>
        </div>
        {appliedCoupon ? (
          <button type="button" className={styles.textButton} disabled={busy || disabled} onClick={() => submit(null)}>
            {isEn ? 'Remove' : 'إزالة الكوبون'}
          </button>
        ) : null}
      </div>
      <div className={styles.couponEntry}>
        <label className="visually-hidden" htmlFor="coupon-code">{isEn ? 'Coupon code' : 'رمز الكوبون'}</label>
        <input
          id="coupon-code"
          type="text"
          value={appliedCoupon?.code ?? couponCode}
          onChange={(event) => { setCouponCode(event.target.value); setCouponError(''); }}
          maxLength={20}
          dir="ltr"
          placeholder={isEn ? 'Coupon code' : 'رمز الكوبون'}
          autoComplete="off"
          spellCheck={false}
          data-takes-scans=""
          onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); submit(normalizeCouponCode(couponCode)); } }}
          aria-invalid={couponError === invalid}
          aria-describedby={couponError ? 'coupon-error' : undefined}
          disabled={Boolean(appliedCoupon) || busy || disabled}
        />
        <Button variant="outline" icon={TicketPercent} onClick={() => submit(normalizeCouponCode(couponCode))} disabled={Boolean(appliedCoupon) || busy || disabled}>
          {isEn ? 'Apply' : 'تطبيق الكوبون'}
        </Button>
      </div>
      {couponError ? <p id="coupon-error" className={styles.couponError} role="alert">{couponError}</p> : null}
      {appliedCoupon ? (
        <p className={styles.couponApplied} role="status">
          <bdi dir="ltr">{appliedCoupon.code}</bdi> · {description}
        </p>
      ) : null}
    </section>
  );
}

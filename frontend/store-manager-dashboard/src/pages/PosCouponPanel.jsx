import { useImperativeHandle, useRef, useState } from 'react';
import { TicketPercent } from 'lucide-react';
import { formatCouponValue, normalizeCouponCode } from '../../../shared/coupons.mjs';
import { focusFirstInvalid } from '../../../shared/focusFirstInvalid.mjs';
import { isolateMoney } from '../../../shared/inlineValue.jsx';
import Button from '../components/ui/Button.jsx';
import styles from './PosCouponPanel.module.css';

/**
 * R-PH's coupon, shared by the invoice and the paired phone.
 *
 * @param {boolean} [line] — on the till: only a field, whose button comes with the first letter
 * @param {string} [warning] — what the typed coupon would undo, said before it is applied
 * @param {React.Ref} [ref] — `applyTyped()` applies a code that was typed and not applied yet; false when it was refused
 */
export default function PosCouponPanel({ ref, english: isEn, appliedCoupon, onChange, disabled, line, warning }) {
  const [couponCode, setCouponCode] = useState('');
  const [couponError, setCouponError] = useState('');
  const [busy, setBusy] = useState(false);
  const panel = useRef(null);
  const running = useRef(null);
  const invalid = isEn ? 'Invalid or unavailable coupon.' : 'رمز الكوبون غير صالح أو غير متاح.';
  const description = appliedCoupon?.type
    ? (isEn ? `${formatCouponValue(appliedCoupon)} off total` : isolateMoney(`حسم ${formatCouponValue(appliedCoupon)} على الإجمالي`))
    : (isEn ? 'Coupon applied' : 'تم تطبيق الكوبون');

  // Pressing the payment while a coupon is on its way waits for that answer.
  function submit(code) {
    running.current ??= change(code).finally(() => { running.current = null; });
    return running.current;
  }

  async function change(code) {
    if (disabled) return false;
    if (code === '') { setCouponError(invalid); focusFirstInvalid(panel); return false; }
    setBusy(true);
    setCouponError('');
    try {
      await onChange(code);
      setCouponCode('');
      return true;
    } catch (error) {
      if (error?.body?.code === 'branch_disabled') return false;
      console.error('PosCouponPanel.submit: failed', { status: error?.status });
      setCouponError(error?.status === 422 ? invalid : error?.status === 409
        ? (isEn ? 'The invoice changed. Check the laptop and try again.' : 'تغيّرت الفاتورة. تحقق من شاشة البيع ثم أعد المحاولة.')
        : (isEn ? 'Could not change the coupon. Try again.' : 'تعذّر تغيير الكوبون. أعد المحاولة.'));
      focusFirstInvalid(panel);
      return false;
    } finally {
      setBusy(false);
    }
  }

  useImperativeHandle(ref, () => ({ applyTyped: async () => running.current ?? (!couponCode.trim() || submit(normalizeCouponCode(couponCode))) }));

  const field = (
    <input
      id="coupon-code"
      type="text"
      value={appliedCoupon?.code ?? couponCode}
      onChange={(event) => { setCouponCode(event.target.value); setCouponError(''); }}
      maxLength={20}
      dir={line ? undefined : 'ltr'}
      placeholder={line ? (isEn ? 'Discount coupon (optional)' : 'كوبون خصم (اختياري)') : (isEn ? 'Coupon code' : 'رمز الكوبون')}
      autoComplete="off"
      spellCheck={false}
      data-takes-scans=""
      onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); submit(normalizeCouponCode(couponCode)); } }}
      aria-invalid={couponError === invalid}
      aria-describedby={couponError ? 'coupon-error' : undefined}
      disabled={Boolean(appliedCoupon) || busy || disabled}
    />
  );
  const error = couponError ? <p id="coupon-error" className={styles.error} role="alert">{couponError}</p> : null;
  const applied = appliedCoupon ? <p className={styles.applied} role="status"><bdi dir="ltr">{appliedCoupon.code}</bdi> · {description}</p> : null;

  if (line) {
    return (
      <section ref={panel} className={styles.line} aria-label={isEn ? 'Discount Coupon' : 'كوبون خصم'}>
        <div className={styles.lineEntry}>
          <TicketPercent size={17} strokeWidth={1.75} aria-hidden="true" />
          {applied ?? <>
            <label className="visually-hidden" htmlFor="coupon-code">{isEn ? 'Coupon code' : 'رمز الكوبون'}</label>
            {field}
          </>}
          {appliedCoupon
            ? <Button variant="ghost" size="sm" disabled={busy || disabled} onClick={() => submit(null)}>{isEn ? 'Remove' : 'إزالة الكوبون'}</Button>
            : couponCode.trim() ? <Button variant="outline" size="sm" loading={busy} disabled={disabled} onClick={() => submit(normalizeCouponCode(couponCode))}>{isEn ? 'Apply' : 'تطبيق الكوبون'}</Button> : null}
        </div>
        {error}
        {warning && couponCode.trim() && !error ? <p className={styles.warning} role="status">{warning}</p> : null}
      </section>
    );
  }

  return (
    <section ref={panel} className={styles.panel} aria-labelledby="coupon-title">
      <div className={styles.heading}>
        <div>
          <h3 id="coupon-title">{isEn ? 'Discount Coupon' : 'كوبون خصم'}</h3>
          <span>{isEn ? 'Optional' : 'اختياري'}</span>
        </div>
        {appliedCoupon ? (
          <button type="button" className={styles.remove} disabled={busy || disabled} onClick={() => submit(null)}>
            {isEn ? 'Remove' : 'إزالة الكوبون'}
          </button>
        ) : null}
      </div>
      <div className={styles.entry}>
        <label className="visually-hidden" htmlFor="coupon-code">{isEn ? 'Coupon code' : 'رمز الكوبون'}</label>
        {field}
        <Button variant="outline" icon={TicketPercent} onClick={() => submit(normalizeCouponCode(couponCode))} disabled={Boolean(appliedCoupon) || busy || disabled}>
          {isEn ? 'Apply' : 'تطبيق الكوبون'}
        </Button>
      </div>
      {error}
      {applied}
    </section>
  );
}

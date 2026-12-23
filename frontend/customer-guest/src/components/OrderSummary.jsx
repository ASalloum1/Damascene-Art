import { Trash2 } from 'lucide-react';
import { Button } from './Button.jsx';
import { InputField } from './InputField.jsx';
import styles from './OrderSummary.module.css';

export function OrderSummary({
  children,
  items = [],
  subtotal,
  discount,
  lang = 'ar',
  total,
  showCoupon = false,
  onAction,
  actionLabel,
  actionIcon,
  totalItems,
  couponCode = '',
  onCouponChange,
  onApplyCoupon,
  isApplyingCoupon = false,
  couponMessage = '',
  couponMessageVariant = 'success',
  appliedCoupon = '',
  onRemoveCoupon,
  isRemovingCoupon = false,
}) {
  const english = lang === 'en';
  const couponLabel = english ? 'Coupon code' : 'كوبون الخصم';
  return (
    <aside className={showCoupon ? `${styles.card} ${styles.cartSummary}` : styles.card}>
      <h2 className={styles.heading}>{english ? 'Order summary' : 'ملخص الطلب'}</h2>

      {totalItems !== undefined && (
        <div className={styles.productCount}>
          {english ? 'Total products' : 'إجمالي المنتجات'}: <strong><bdi dir="ltr">{totalItems}</bdi></strong>
        </div>
      )}

      {children}
      {items.length > 0 ? (
        <ul className={styles.itemsList}>
          {items.map((item, idx) => (
            <li key={idx} className={styles.itemRow}>
              <div className={styles.itemDetails}>
                <span className={styles.itemName}>
                  <bdi>{item.name}</bdi>
                </span>
                <span className={styles.calculation}>
                  {item.note ?? <bdi dir="ltr">{item.unitPrice} ×{item.qty} = {item.subtotal}</bdi>}
                </span>
              </div>
            </li>
          ))}
        </ul>
      ) : null}

      {showCoupon ? (
        <div className={styles.couponSection}>
          {appliedCoupon ? (
            <div className={styles.appliedCoupon}>
              <span>{english ? 'Applied coupon' : 'الكوبون المطبّق'}: <bdi dir="ltr">{appliedCoupon}</bdi></span>
              <Button
                variant="ghost"
                size="sm"
                className={styles.removeCoupon}
                icon={<Trash2 size={18} aria-hidden="true" />}
                onClick={onRemoveCoupon}
                loading={isRemovingCoupon}
                ariaLabel={english ? `Remove coupon ${appliedCoupon}` : `إزالة الكوبون ${appliedCoupon}`}
              />
            </div>
          ) : (
            <form
              className={styles.couponRow}
              noValidate
              onSubmit={(event) => {
                event.preventDefault();
                onApplyCoupon?.();
              }}
            >
              <InputField
                dir="ltr"
                name="coupon"
                autoComplete="off"
                spellCheck={false}
                aria-label={couponLabel}
                placeholder={couponLabel}
                value={couponCode}
                onChange={(e) => onCouponChange?.(e.target.value)}
              />
              <Button
                type="submit"
                variant="primary"
                size="sm"
                loading={isApplyingCoupon}
                ariaLabel={isApplyingCoupon ? (english ? 'Applying…' : 'جارٍ التطبيق…') : undefined}
              >
                {isApplyingCoupon ? null : (english ? 'Apply' : 'تطبيق')}
              </Button>
            </form>
          )}
          {couponMessage && (
            <p
              className={
                couponMessageVariant === 'error'
                  ? styles.couponMessageError
                  : styles.couponMessageSuccess
              }
              role="status"
              aria-live="polite"
            >
              {couponMessage}
            </p>
          )}
        </div>
      ) : null}

      <div className={styles.lineItems}>
        {subtotal !== undefined ? (
          <div className={styles.lineItem}>
            <span>{english ? 'Subtotal' : 'المجموع الفرعي'}</span>
            <span><bdi dir="ltr">{subtotal}</bdi></span>
          </div>
        ) : null}
        {discount !== undefined ? (
          <div className={styles.lineItem}>
            <span>{english ? 'Discount' : 'الخصم'}</span>
            <span className={styles.discount}><bdi dir="ltr">{discount}</bdi></span>
          </div>
        ) : null}
      </div>

      {total !== undefined ? (
        <div className={styles.totalRow}>
          <span>{english ? 'Total' : 'الإجمالي'}</span>
          <span><bdi dir="ltr">{total}</bdi></span>
        </div>
      ) : null}

      {actionLabel ? (
        <Button
          variant="primary"
          full
          onClick={onAction}
          className={styles.actionBtn}
          icon={actionIcon}
          iconPosition="end"
        >
          {actionLabel}
        </Button>
      ) : null}
    </aside>
  );
}

export default OrderSummary;

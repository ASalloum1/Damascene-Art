import { Button } from './Button.jsx';
import { InputField } from './InputField.jsx';
import styles from './OrderSummary.module.css';

export function OrderSummary({
  items = [],
  subtotal,
  discount,
  lang = 'ar',
  shipping,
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
  return (
    <aside className={styles.card}>
      <h3 className={styles.heading}>{english ? 'Order summary' : 'ملخص الطلب'}</h3>

      {totalItems !== undefined && (
        <div style={{
          padding: 'var(--space-2) 0',
          marginBottom: 'var(--space-3)',
          fontSize: 'var(--font-size-sm)',
          color: 'var(--color-stone)',
          borderBottom: '1px solid var(--color-cream-dark)',
        }}>
          {english ? 'Total products' : 'إجمالي العناصر'}: <strong>{totalItems}</strong>
        </div>
      )}

      {items.length > 0 ? (
        <>
          <ul className={styles.itemsList}>
            {items.map((item, idx) => (
              <li key={idx} className={styles.itemRow}>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', flex: 1 }}>
                  <span className={styles.itemName}>
                    <bdi>{item.name}</bdi>
                  </span>
                  <span style={{ fontSize: 'var(--font-size-xs)', color: 'var(--color-stone)' }}>
                    <bdi dir="ltr">{item.unitPrice} ×{item.qty} = {item.subtotal}</bdi>
                  </span>
                </div>
              </li>
            ))}
          </ul>

          {total !== undefined && (
            <div style={{
              padding: 'var(--space-3) 0',
              marginBottom: 'var(--space-3)',
              borderTop: '1px solid var(--color-cream-dark)',
              borderBottom: '1px solid var(--color-cream-dark)',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
            }}>
              <span style={{ fontSize: 'var(--font-size-lg)', fontWeight: '600', color: 'var(--color-navy)' }}>
                {english ? 'Total' : 'الإجمالي'}
              </span>
              <span style={{ fontSize: 'var(--font-size-xl)', fontWeight: '700', color: 'var(--color-navy)' }}>
                <bdi dir="ltr">{total}</bdi>
              </span>
            </div>
          )}
        </>
      ) : null}

      {showCoupon ? (
        <div>
          {appliedCoupon ? (
            <div className={styles.appliedCoupon}>
              <span>كود الخصم المطبّق: <bdi dir="ltr">{appliedCoupon}</bdi></span>
              <Button
                variant="ghost"
                size="sm"
                onClick={onRemoveCoupon}
                loading={isRemovingCoupon}
                ariaLabel={`إزالة كود الخصم ${appliedCoupon}`}
              >
                إزالة
              </Button>
            </div>
          ) : (
            <div className={styles.couponRow}>
              <InputField
                dir="ltr"
                placeholder="كوبون الخصم"
                value={couponCode}
                onChange={(e) => onCouponChange?.(e.target.value)}
              />
              <Button
                variant="primary"
                size="sm"
                onClick={onApplyCoupon}
                disabled={isApplyingCoupon}
              >
                {isApplyingCoupon ? 'جاري...' : 'تطبيق'}
              </Button>
            </div>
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
        {shipping !== undefined ? (
          <div className={styles.lineItem}>
            <span>{shipping.label}</span>
            <span>{shipping.payment}</span>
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

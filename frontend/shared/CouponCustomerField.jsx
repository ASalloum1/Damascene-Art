import { useId } from 'react';
import LoadFailure from './LoadFailure.jsx';
import c from './ui/controls.module.css';
import { PickList } from './ui/PickField.jsx';

/**
 * The one customer of a VIP coupon: a list with a search by name or email.
 *
 * @param {{ status: string, items: Array<{ id, name, email }> }} customers — the active ones
 * @param {{ id, name }} [current] — the coupon's customer, also after that account stopped being active
 */
export default function CouponCustomerField({ copy, customers, current, value, onChange, error, onRetry }) {
  const id = useId();
  const items = current && !customers.items.some((customer) => String(customer.id) === String(current.id)) ? [current, ...customers.items] : customers.items;
  return (
    <div className={c.group}>
      <label htmlFor={id} className={c.label}>{copy.customerLabel}<span className={c.required} aria-hidden="true"> *</span></label>
      {customers.status === 'failed' ? <LoadFailure inPanel compact title={copy.customersFailed} onRetry={onRetry} /> : customers.status === 'ready' && !items.length ? <p className={c.hint}>{copy.customerNone}</p> : (
        <PickList id={id} value={String(value ?? '')} onChange={onChange} disabled={customers.status === 'loading'} invalid={Boolean(error)}
          describedBy={error ? `${id}-error` : undefined} placeholder={customers.status === 'loading' ? copy.customersLoading : copy.customerChoose} searchLabel={copy.customerSearch} empty={() => copy.customerNoMatch}
          options={items.map((customer) => ({ value: String(customer.id), label: customer.name, detail: customer.email ? <bdi dir="ltr">{customer.email}</bdi> : null, find: customer.email }))} />
      )}
      {error ? <span id={`${id}-error`} className={c.error} role="alert">{error}</span> : null}
    </div>
  );
}

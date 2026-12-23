// The VIP customer field of the coupon form: a search box over the active
// customers and one radio per customer (#96, approved variant B).
import { useDeferredValue, useId, useState } from 'react';
import { Search } from 'lucide-react';
import styles from './CouponCustomerPicker.module.css';

function initialsOf(name) {
  const parts = String(name ?? '').trim().split(/\s+/).filter(Boolean);
  return parts.slice(0, 2).map((part) => part[0]).join('').toUpperCase() || '?';
}

export default function CouponCustomerPicker({ copy, customers, current, value, onChange, error, onRetry, ui }) {
  const { Button } = ui;
  const id = useId();
  const [query, setQuery] = useState('');
  const deferredQuery = useDeferredValue(query.trim().toLowerCase());

  const items = customers.items.slice();
  if (current && !items.some((customer) => String(customer.id) === String(current.id))) {
    items.unshift({ id: current.id, name: current.name, email: '' });
  }
  const visible = deferredQuery
    ? items.filter((customer) => `${customer.name} ${customer.email ?? ''}`.toLowerCase().includes(deferredQuery))
    : items;
  const errorId = `${id}-error`;

  function choose(customerId) {
    onChange(String(customerId));
    setQuery('');
  }

  return (
    <fieldset className={styles.picker}>
      <legend className={styles.legend}>
        {copy.customerLabel}
        <span className={styles.required} aria-hidden="true">*</span>
      </legend>

      <label className={styles.search}>
        <Search size={16} aria-hidden="true" />
        <span className="visually-hidden">{copy.customerSearch}</span>
        <input
          dir="auto"
          type="search"
          value={query}
          placeholder={copy.customerSearch}
          onChange={(event) => setQuery(event.target.value)}
          disabled={customers.status === 'loading'}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? errorId : undefined}
        />
      </label>

      {customers.status === 'loading' ? (
        <p className={styles.note} role="status">{copy.customersLoading}</p>
      ) : customers.status === 'failed' ? (
        <p className={styles.note} role="alert">
          {copy.customersFailed}{' '}
          <Button variant="ghost" size="sm" onClick={onRetry}>{copy.retry}</Button>
        </p>
      ) : items.length === 0 ? (
        <p className={styles.note}>{copy.customerNone}</p>
      ) : visible.length === 0 ? (
        <p className={styles.note}>{copy.customerNoMatch}</p>
      ) : (
        <div className={styles.list}>
          {visible.map((customer) => {
            const selected = String(customer.id) === String(value);
            return (
              <label key={customer.id} className={`${styles.option} ${selected ? styles.optionSelected : ''}`}>
                <input
                  type="radio"
                  name={`${id}-customer`}
                  value={customer.id}
                  checked={selected}
                  onChange={() => choose(customer.id)}
                />
                <span className={styles.avatar} aria-hidden="true">{initialsOf(customer.name)}</span>
                <span className={styles.who}>
                  <strong><bdi>{customer.name}</bdi></strong>
                  {customer.email ? <span><bdi dir="ltr">{customer.email}</bdi></span> : null}
                </span>
              </label>
            );
          })}
        </div>
      )}

      {error ? <p id={errorId} className={styles.error} role="alert">{error}</p> : null}
    </fieldset>
  );
}

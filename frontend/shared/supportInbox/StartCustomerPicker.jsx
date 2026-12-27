// CouponCustomerPicker's search and customer rows with StaffCatalogPicker's
// listbox navigation. Keep focus in the search field while moving through results.
import { useEffect, useId, useState } from 'react';
import { Search } from 'lucide-react';
import { toLatinDigits } from '../toLatinDigits.mjs';
import picker from '../CouponCustomerPicker.module.css';
import s from './SupportInboxParts.module.css';

export default function StartCustomerPicker({ english, customers, failed, value, onChange, error, disabled }) {
  const id = useId();
  const errorId = `${id}-error`;
  const listId = `${id}-customers`;
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [index, setIndex] = useState(-1);
  const selected = value && customers?.find((customer) => String(customer.id) === value);
  const needle = query.trim().toLowerCase();
  const results = customers && needle
    ? customers.filter((customer) => toLatinDigits(`${customer.full_name} ${customer.email}`).toLowerCase().includes(needle))
    : customers;
  const active = open && results?.[index];
  const activeId = active ? `${listId}-${active.id}` : undefined;
  const label = english ? 'Select customer' : 'اختر العميل';

  useEffect(() => {
    if (activeId) document.getElementById(activeId)?.scrollIntoView({ block: 'nearest' });
  }, [activeId]);

  function close() {
    setOpen(false);
    setIndex(-1);
    setQuery('');
  }

  function choose(customer) {
    onChange(String(customer.id));
    close();
  }

  function navigate(event) {
    if (event.nativeEvent.isComposing) return;
    if (event.key === 'Escape' && open) {
      event.preventDefault();
      close();
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      setOpen(true);
      if (!results?.length) return;
      const step = event.key === 'ArrowDown' ? 1 : -1;
      if (index < 0) setIndex(step > 0 ? 0 : results.length - 1);
      else setIndex((index + step + results.length) % results.length);
    } else if (event.key === 'Enter' && open) {
      event.preventDefault();
      if (active) choose(active);
      else if (results?.length === 1) choose(results[0]);
    }
  }

  return (
    <div className={`${s.field} ${s.customer}`}>
      <label className={s.fieldLabel} htmlFor={id}>{english ? 'Customer' : 'العميل'}</label>
      <label className={picker.search}>
        <Search size={16} aria-hidden="true" />
        <input
          id={id} name="customer" type="search" dir="auto" autoComplete="off" spellCheck={false}
          role="combobox" aria-label={label} aria-autocomplete="list" aria-expanded={open}
          aria-controls={open ? listId : undefined} aria-activedescendant={activeId}
          value={selected ? toLatinDigits(`${selected.full_name} (${selected.email})`) : query}
          placeholder={english ? 'Search by name or email…' : 'ابحث بالاسم أو البريد الإلكتروني…'}
          onFocus={(event) => {
            if (selected) event.currentTarget.select();
            else setOpen(true);
          }}
          onClick={() => setOpen(true)}
          onChange={(event) => {
            if (value) onChange('');
            setQuery(toLatinDigits(event.target.value));
            setIndex(-1);
            setOpen(true);
          }}
          onKeyDown={navigate}
          onBlur={close}
          disabled={disabled}
          required
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errorId : undefined}
        />
      </label>
      {error ? <span id={errorId} className={s.fieldError} role="alert">{error}</span> : null}
      {open ? (
        <div className={s.results}>
          <div id={listId} className={picker.list} role="listbox" aria-label={label} aria-busy={!customers}>
            {results?.map((customer) => (
              <button
                type="button" key={customer.id} id={`${listId}-${customer.id}`}
                role="option" tabIndex={-1} aria-selected={customer === active}
                className={picker.option}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => choose(customer)}
              >
                <span className={picker.who}>
                  <strong><bdi>{toLatinDigits(customer.full_name)}</bdi></strong>
                  <span><bdi dir="ltr">{toLatinDigits(customer.email)}</bdi></span>
                </span>
              </button>
            ))}
          </div>
          {!results?.length && !failed ? (
            <p className={picker.note} role="status">
              {!customers
                ? (english ? 'Loading customers…' : 'جارٍ تحميل العملاء…')
                : !customers.length ? (english ? 'No customers yet.' : 'لا يوجد عملاء بعد.')
                  : (english ? 'No matching customers.' : 'لا يوجد عملاء مطابقون.')}
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

// PROTOTYPE ONLY (#244), round 2. The product list a line's product button opens: the
// catalog (image, name, price) and «أخرى» for a product the store does not list.
// A native <dialog> inside the prototype surface, so it keeps the surface's theme,
// direction and language, and gets the focus trap, Esc and focus return for free.
// A centered dialog on wider screens, a bottom sheet on phones. «أخرى» sits in a fixed
// footer under the scrolling catalog, so it is always in view.

import { useDeferredValue, useEffect, useId, useRef, useState } from 'react';
import { Check, PenLine, Search, X } from 'lucide-react';
import {
  STAND_IN_PRODUCTS,
  categoryLabel,
  productName,
} from '../../../../shared/specialRequestsPrototype/wholesaleFields.js';
import { resolveImageUrl } from '../../utils/imageUrl.js';
import styles from './ProductPickerDialog.module.css';

const normalize = (text) => text.toLocaleLowerCase().trim();

/**
 * @param open whether the list shows
 * @param current the line being picked for: `{ choice, product_id }`
 * @param takenBy Map of product id → the 1-based number of another line that already has it
 * @param onPick `({ choice: 'product', product_id } | { choice: 'other' })`
 */
export default function ProductPickerDialog({ t, english, open, current, takenBy, onPick, onClose }) {
  const dialogRef = useRef(null);
  const listRef = useRef(null);
  const titleId = useId();
  const [query, setQuery] = useState('');
  const deferredQuery = useDeferredValue(query);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return undefined;
    if (!open) {
      if (dialog.open) dialog.close();
      return undefined;
    }
    if (!dialog.open) dialog.showModal();
    // Start on the chosen row (or the first): on phones a focused search box would raise
    // the keyboard over the list.
    (dialog.querySelector('[aria-current="true"]') ?? listRef.current?.querySelector('button:not(:disabled)'))?.focus();
    const root = document.documentElement;
    const previous = root.style.overflow;
    root.style.overflow = 'hidden';
    return () => {
      root.style.overflow = previous;
    };
  }, [open]);

  const close = () => {
    setQuery('');
    onClose();
  };

  const needle = normalize(deferredQuery);
  const products = needle
    ? STAND_IN_PRODUCTS.filter((product) => [product.name, product.nameAr, categoryLabel(product.category, english)]
      .some((text) => normalize(text ?? '').includes(needle)))
    : STAND_IN_PRODUCTS;

  return (
    <dialog
      ref={dialogRef}
      className={styles.dialog}
      aria-labelledby={titleId}
      onClose={close}
      onClick={(event) => {
        if (event.target === dialogRef.current) close();
      }}
    >
      <div className={styles.sheet}>
        <span className={styles.grabber} aria-hidden="true" />
        <div className={styles.head}>
          <h2 id={titleId} className={styles.title}>{t.pickerTitle}</h2>
          <button type="button" className={styles.close} onClick={close} aria-label={t.pickerClose}>
            <X size={18} aria-hidden="true" />
          </button>
        </div>
        <label className={styles.search}>
          <Search size={16} aria-hidden="true" />
          <span className={styles.srOnly}>{t.pickerSearch}</span>
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t.pickerSearch}
            autoComplete="off"
            onKeyDown={(event) => {
              // The dialog sits inside the step's <form>: Enter here must not submit the step.
              if (event.key === 'Enter') event.preventDefault();
            }}
          />
        </label>
        <ul ref={listRef} className={styles.list}>
          {products.map((product) => {
            const selected = current?.choice === 'product' && current.product_id === product.id;
            const onLine = takenBy.get(product.id);
            const name = productName(product, english);
            // The seeded catch-all category is also called «أخرى»: leave it out so it is
            // not mistaken for the «أخرى» choice at the end of the list.
            const meta = onLine ? t.pickerOnLine(onLine) : product.category === 'أخرى' ? null : categoryLabel(product.category, english);
            return (
              <li key={product.id}>
                <button
                  type="button"
                  className={styles.row}
                  aria-current={selected ? 'true' : undefined}
                  disabled={Boolean(onLine)}
                  onClick={() => onPick({ choice: 'product', product_id: product.id })}
                >
                  <img className={styles.thumb} src={resolveImageUrl(product.image)} alt="" width="56" height="56" loading="lazy" />
                  <span className={styles.rowText}>
                    <span className={styles.rowName}>{name}</span>
                    {meta ? <span className={styles.rowMeta}>{meta}</span> : null}
                  </span>
                  <span className={styles.rowEnd}>
                    <span className={styles.price}>{t.price(product.price)}</span>
                    {selected ? (
                      <span className={styles.chosen}>
                        <Check size={14} aria-hidden="true" />
                        <span className={styles.srOnly}>{t.pickerSelected}</span>
                      </span>
                    ) : null}
                  </span>
                </button>
              </li>
            );
          })}
          {products.length === 0 ? <li className={styles.empty}>{t.pickerEmpty}</li> : null}
        </ul>
        <div className={styles.footer}>
          <button
              type="button"
              className={styles.row}
              aria-current={current?.choice === 'other' ? 'true' : undefined}
              onClick={() => onPick({ choice: 'other' })}
            >
              <span className={styles.otherIcon} aria-hidden="true"><PenLine size={22} /></span>
              <span className={styles.rowText}>
                <span className={styles.rowName}>{productName(null, english)}</span>
                <span className={styles.rowMeta}>{t.pickerOtherHint}</span>
              </span>
              {current?.choice === 'other' ? (
                <span className={styles.chosen}>
                  <Check size={14} aria-hidden="true" />
                  <span className={styles.srOnly}>{t.pickerSelected}</span>
                </span>
              ) : null}
            </button>
        </div>
      </div>
    </dialog>
  );
}

// Port of SceneEditor/components/CatalogDialog (#252 A′). The staff page owns
// the product data and modal. Keep its transfer or refill scope intact.
import TruncatedValue from './TruncatedValue.jsx';
import { useId, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, ImageIcon, Search } from 'lucide-react';
import { productCode } from './productCode.mjs';
import styles from './StaffCatalogPicker.module.css';
import inventory from './inventoryTable.module.css';

function normalise(text) {
  return String(text ?? '').toLocaleLowerCase().replace(/[ً-ْ]/g, '').trim();
}

function Photo({ src }) {
  const [failedSrc, setFailedSrc] = useState(null);
  return src && failedSrc !== src
    ? <img src={src} alt="" width={160} height={160} loading="lazy" decoding="async" onError={() => setFailedSrc(src)} />
    : <ImageIcon size={28} aria-hidden="true" />;
}

export function PickerFooter({ Button, english, onBack }) {
  return (
    <div className={inventory.modalFooter}>
      <div className={inventory.modalFooterActions}>
        <Button type="button" variant="ghost" icon={english ? ArrowLeft : ArrowRight} onClick={onBack}>
          {english ? 'Back' : 'رجوع'}
        </Button>
      </div>
    </div>
  );
}

export default function StaffCatalogPicker({ products, selectedId, excludedIds, imageFor, english, onPick }) {
  const [query, setQuery] = useState('');
  const searchId = useId();
  const search = useRef(null);
  const grid = useRef(null);
  const needle = normalise(query);
  const sorted = useMemo(() => {
    const collator = new Intl.Collator(english ? 'en' : 'ar', { numeric: true, sensitivity: 'base' });
    return products.filter((p) => !excludedIds?.has(p.id)).sort((a, b) => collator.compare(a.name, b.name));
  }, [products, excludedIds, english]);
  const matches = needle ? sorted.filter((p) =>
    normalise(p.name).includes(needle) || normalise(`QR-${productCode(p.id)}`).includes(needle)
  ) : sorted;

  function navigate(event) {
    if (!grid.current || event.isComposing || !['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.key)) return;
    const options = [...grid.current.querySelectorAll('button')];
    const index = options.indexOf(event.target);
    const vertical = event.key === 'ArrowUp' || event.key === 'ArrowDown';
    if (index === -1 && !vertical) return;
    event.preventDefault();
    if (index === -1) {
      options.at(event.key === 'ArrowDown' ? 0 : -1)?.focus();
      return;
    }
    const columns = getComputedStyle(grid.current).gridTemplateColumns.split(' ').length;
    const step = vertical ? (event.key === 'ArrowDown' ? columns : -columns)
      : (event.key === (english ? 'ArrowRight' : 'ArrowLeft') ? 1 : -1);
    if (index + step < 0 && vertical) search.current.focus();
    else options[index + step]?.focus();
  }

  return (
    <div className={styles.body} onKeyDown={navigate}>
      <label className={styles.search} htmlFor={searchId}>
        <Search size={18} aria-hidden="true" />
        <span className={styles.srOnly}>{english ? 'Search product by name or SKU' : 'ابحث عن المنتج بالاسم أو الرقم'}</span>
        <input
          dir="auto"
          ref={search} id={searchId} type="search" autoFocus autoComplete="off"
          value={query} onChange={(event) => setQuery(event.target.value)}
          placeholder={english ? 'Search by name or code…' : 'بحث بالاسم أو الكود…'}
        />
      </label>
      {excludedIds && sorted.length === 0 ? (
        <p className={styles.status} role="status">{english ? 'All products are already in the request.' : 'كل المنتجات مضافة للطلب.'}</p>
      ) : matches.length === 0 ? (
        <p className={styles.status} role="status">{english ? 'No matching product found.' : 'لا يوجد منتج بهذا الاسم أو الرقم.'}</p>
      ) : (
        <div ref={grid} className={styles.grid} role="listbox" aria-label={english ? 'Product search results' : 'نتائج البحث عن المنتجات'}>
          {matches.map((p) => (
            <button
              key={p.id} type="button" role="option" aria-selected={p.id === selectedId}
              className={styles.option} onClick={() => onPick(p)}
            >
              <span className={styles.photo}><Photo src={imageFor(p.image)} /></span>
              <strong className={styles.name}><TruncatedValue>{p.name}</TruncatedValue></strong>
              <small className={styles.code}><bdi dir="ltr">{productCode(p.id)}</bdi></small>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

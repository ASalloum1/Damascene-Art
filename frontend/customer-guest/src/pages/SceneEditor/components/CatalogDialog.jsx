// CatalogDialog: «اختيار من الكتالوج» opens this popup (#252 A′, prototype c0410f6c): a search
// field over the catalog's product photos. Picking a product puts its photo in the photo box.
// The read aborts on close and shows an error with retry instead of placeholders;
// GET /api/customers/products returns the whole catalog, so filtering it here misses no product.
import TruncatedValue from '../../../../../shared/TruncatedValue.jsx';
import { useEffect, useId, useMemo, useState } from 'react';
import { ImageIcon, RotateCcw, Search } from 'lucide-react';
import Modal from '../../../components/Modal.jsx';
import { useApi } from '../../../context/apiContext.js';
import { resolveImageUrl } from '../../../utils/imageUrl.js';
import styles from './CatalogDialog.module.css';

function normalise(text) {
  return String(text ?? '').toLocaleLowerCase().replace(/[ً-ْ]/g, '').trim();
}

export function CatalogDialog({ open, onClose, onPick, selectedId, theme, t }) {
  const { baseUrl, endpoints } = useApi();
  const searchId = useId();
  // null until the request settles, then { products, error }.
  const [catalog, setCatalog] = useState(null);
  const [query, setQuery] = useState('');

  useEffect(() => {
    if (!open || catalog !== null) return undefined;
    const controller = new AbortController();
    fetch(`${baseUrl}${endpoints.products}`, {
      method: 'GET',
      signal: controller.signal,
      headers: { Accept: 'application/json', 'ngrok-skip-browser-warning': 'true' },
    })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`http_${r.status}`))))
      .then((data) => {
        if (controller.signal.aborted) return;
        const list = data?.data?.products ?? [];
        setCatalog({
          products: list.map((p) => ({ id: p.id, name: p.name, image: resolveImageUrl(p.image) })),
          error: null,
        });
      })
      .catch((error) => {
        if (controller.signal.aborted) return;
        console.error('CatalogDialog: catalog products request failed', { message: error?.message });
        setCatalog({ products: [], error: 'failed' });
      });
    return () => controller.abort();
  }, [open, catalog, baseUrl, endpoints]);

  const needle = normalise(query);
  const products = useMemo(() => {
    const list = catalog?.products ?? [];
    return needle ? list.filter((p) => normalise(p.name).includes(needle)) : list;
  }, [catalog, needle]);

  return (
    <Modal
      isOpen={open}
      onClose={onClose}
      title={t.catalogTitle}
      size="lg"
      surfaceClassName="smart-portal"
      theme={theme}
      closeLabel={t.close}
    >
      <div className={styles.body}>
        <label className={styles.search} htmlFor={searchId}>
          <Search size={18} aria-hidden="true" />
          <span className={styles.srOnly}>{t.searchLabel}</span>
          <input
            dir="auto"
            id={searchId}
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t.searchPlaceholder}
            autoComplete="off"
          />
        </label>

        {catalog === null ? (
          <p className={styles.status} role="status">{t.catalogLoading}</p>
        ) : catalog.error ? (
          <div className={styles.failure} role="alert">
            <span>{t.catalogFailed}</span>
            <button type="button" className={styles.retry} onClick={() => setCatalog(null)}>
              <RotateCcw size={14} aria-hidden="true" />
              {t.catalogRetry}
            </button>
          </div>
        ) : products.length === 0 ? (
          <p className={styles.status} role="status">{t.noMatch}</p>
        ) : (
          <div className={styles.grid} role="listbox" aria-label={t.chooseProduct}>
            {products.map((p) => (
              <button
                key={p.id}
                type="button"
                role="option"
                aria-selected={p.id === selectedId}
                className={styles.option}
                onClick={() => onPick(p)}
              >
                <span className={styles.photo}>
                  {p.image ? <img src={p.image} alt="" loading="lazy" decoding="async" /> : <ImageIcon size={28} aria-hidden="true" />}
                </span>
                <span className={styles.name}><TruncatedValue>{p.name}</TruncatedValue></span>
              </button>
            ))}
          </div>
        )}
      </div>
    </Modal>
  );
}

// SourceImagePicker — Upload | Catalog tabs.
//
// Owns:
//   - the active tab ("upload" | "catalog")
//   - the file input lifecycle when tab=upload
//   - the catalog product selection when tab=catalog
//   - the object-URL preview lifecycle (revoked on unmount + change so
//     we don't leak blob URLs each time the user picks a different image)
//
// Fires onChange({ sourceType, file, productId, productImage }) up to the
// page so the page state remains the single source of truth. The page
// passes back the resolved preview URL so the visible thumbnail logic
// stays here, near the file input.

import { useEffect, useRef, useState } from 'react';
import { Upload, ImageIcon, X } from 'lucide-react';
import { resolveImageUrl } from '../../../utils/imageUrl.js';
import { products as fallbackProducts } from '../../../data/index.js';
import { useApi } from '../../../context/ApiContext.jsx';
import styles from '../SceneEditor.module.css';

const ACCEPT_MIMES = 'image/jpeg,image/png,image/webp';

export function SourceImagePicker({
  sourceType,
  onSourceTypeChange,
  uploadFile,
  onUploadFileChange,
  catalogProductId,
  onCatalogProductSelect,
  disabled = false,
}) {
  const fileInputRef = useRef(null);
  const objectUrlRef = useRef(null);
  const [previewUrl, setPreviewUrl] = useState(null);

  const [catalogProducts, setCatalogProducts] = useState([]);
  const [catalogLoading, setCatalogLoading] = useState(false);
  const [catalogError, setCatalogError] = useState(null);
  const { baseUrl, endpoints } = useApi();

  // Object-URL lifecycle. We only allocate when a fresh File arrives, and
  // we revoke on the next allocation + on unmount. Without this, every
  // file pick leaks a few hundred KB of memory until the tab closes.
  useEffect(() => {
    if (!uploadFile) {
      if (objectUrlRef.current) {
        URL.revokeObjectURL(objectUrlRef.current);
        objectUrlRef.current = null;
      }
      setPreviewUrl(null);
      return;
    }
    const next = URL.createObjectURL(uploadFile);
    if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current);
    objectUrlRef.current = next;
    setPreviewUrl(next);
  }, [uploadFile]);

  useEffect(() => {
    return () => {
      if (objectUrlRef.current) {
        URL.revokeObjectURL(objectUrlRef.current);
        objectUrlRef.current = null;
      }
    };
  }, []);

  // Fetch a small product list for the Catalog tab. We keep this best-effort
  // — if the endpoint fails, fall back to the static products in
  // data/index.js so the UI still has something selectable. Mock products
  // do not have a real backend image, so they remain demo-only.
  useEffect(() => {
    if (sourceType !== 'catalog' || catalogProducts.length > 0) return;
    let aborted = false;
    setCatalogLoading(true);
    setCatalogError(null);
    fetch(`${baseUrl}${endpoints.products}`, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        'ngrok-skip-browser-warning': 'true',
      },
    })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error('http_' + r.status))))
      .then((data) => {
        if (aborted) return;
        const list = data?.data?.products ?? [];
        setCatalogProducts(
          list.map((p) => ({
            id: p.id,
            name: p.name,
            image: resolveImageUrl(p.image),
          })),
        );
      })
      .catch(() => {
        if (aborted) return;
        setCatalogProducts(
          fallbackProducts.map((p) => ({ id: p.id, name: p.name, image: null })),
        );
        setCatalogError('تعذّر تحميل المنتجات — يتم عرض قائمة احتياطية');
      })
      .finally(() => {
        if (!aborted) setCatalogLoading(false);
      });
    return () => {
      aborted = true;
    };
  }, [sourceType, baseUrl, endpoints, catalogProducts.length]);

  const handleFileChange = (e) => {
    const file = e.target.files?.[0];
    if (file) onUploadFileChange?.(file);
    // Reset the input value so picking the SAME file twice still triggers
    // a change event (the File object's identity is what we key on).
    e.target.value = '';
  };

  const handleClearUpload = () => {
    onUploadFileChange?.(null);
  };

  const selectedCatalogProduct = catalogProducts.find(
    (p) => p.id === catalogProductId,
  );

  return (
    <div className={styles.sourcePicker} aria-label="مصدر الصورة">
      <div className={styles.tabBar} role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={sourceType === 'upload'}
          className={`${styles.tabBtn} ${sourceType === 'upload' ? styles.tabBtnActive : ''}`}
          onClick={() => onSourceTypeChange?.('upload')}
          disabled={disabled}
        >
          <Upload size={16} aria-hidden="true" />
          رفع من الجهاز
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={sourceType === 'catalog'}
          className={`${styles.tabBtn} ${sourceType === 'catalog' ? styles.tabBtnActive : ''}`}
          onClick={() => onSourceTypeChange?.('catalog')}
          disabled={disabled}
        >
          <ImageIcon size={16} aria-hidden="true" />
          من الكتالوج
        </button>
      </div>

      {sourceType === 'upload' ? (
        <div className={styles.uploadPanel}>
          {previewUrl ? (
            <div className={styles.thumbCard}>
              <img
                src={previewUrl}
                alt="الصورة المختارة"
                className={styles.thumbImg}
              />
              <button
                type="button"
                className={styles.thumbClear}
                onClick={handleClearUpload}
                disabled={disabled}
                aria-label="إزالة الصورة"
              >
                <X size={14} />
              </button>
            </div>
          ) : (
            <button
              type="button"
              className={styles.uploadDropZone}
              onClick={() => fileInputRef.current?.click()}
              disabled={disabled}
            >
              <Upload size={32} aria-hidden="true" />
              <span className={styles.uploadDropTitle}>اسحب صورة هنا أو انقر للاختيار</span>
              <span className={styles.uploadDropHint}>JPEG، PNG، WebP — حتى 10 ميجابايت</span>
            </button>
          )}
          <input
            ref={fileInputRef}
            type="file"
            accept={ACCEPT_MIMES}
            onChange={handleFileChange}
            className={styles.hiddenInput}
            tabIndex={-1}
            aria-hidden="true"
          />
        </div>
      ) : (
        <div className={styles.catalogPanel}>
          {selectedCatalogProduct ? (
            <div className={styles.thumbCard}>
              {selectedCatalogProduct.image ? (
                <img
                  src={selectedCatalogProduct.image}
                  alt={selectedCatalogProduct.name}
                  className={styles.thumbImg}
                />
              ) : (
                <div className={styles.thumbPlaceholder} aria-hidden="true">
                  <ImageIcon size={32} />
                </div>
              )}
              <div className={styles.thumbCaption}>{selectedCatalogProduct.name}</div>
              <button
                type="button"
                className={styles.thumbClear}
                onClick={() => onCatalogProductSelect?.(null)}
                disabled={disabled}
                aria-label="إزالة الاختيار"
              >
                <X size={14} />
              </button>
            </div>
          ) : null}

          {catalogLoading ? (
            <div className={styles.catalogStatus}>جاري تحميل المنتجات…</div>
          ) : null}
          {catalogError ? (
            <div className={styles.catalogStatusWarn}>{catalogError}</div>
          ) : null}

          <div className={styles.catalogGrid} role="listbox" aria-label="اختر منتجًا">
            {catalogProducts.map((p) => {
              const isSelected = catalogProductId === p.id;
              return (
                <button
                  type="button"
                  key={p.id}
                  role="option"
                  aria-selected={isSelected}
                  className={`${styles.catalogCard} ${isSelected ? styles.catalogCardActive : ''}`}
                  onClick={() => onCatalogProductSelect?.(p.id)}
                  disabled={disabled}
                >
                  {p.image ? (
                    <img
                      src={p.image}
                      alt=""
                      className={styles.catalogCardImg}
                    />
                  ) : (
                    <div className={styles.catalogCardPlaceholder}>
                      <ImageIcon size={20} />
                    </div>
                  )}
                  <span className={styles.catalogCardName}>{p.name}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

export default SourceImagePicker;

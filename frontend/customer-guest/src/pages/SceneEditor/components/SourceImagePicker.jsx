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

import TruncatedValue from '../../../../../shared/TruncatedValue.jsx';
import { useEffect, useRef, useState } from 'react';
import { Upload, ImageIcon, X, RotateCcw } from 'lucide-react';
import { resolveImageUrl } from '../../../utils/imageUrl.js';
import { useApi } from '../../../context/apiContext.js';
import { Button } from '../../../components/Button.jsx';
import { sceneEditorCopy } from '../sceneEditorCopy.js';
import styles from '../SceneEditor.module.css';

const ACCEPT_MIMES = 'image/jpeg,image/png,image/webp';

export function SourceImagePicker({
  t = sceneEditorCopy(false),
  sourceType,
  onSourceTypeChange,
  uploadFile,
  onUploadFileChange,
  catalogProductId,
  onCatalogProductSelect,
  disabled = false,
}) {
  const fileInputRef = useRef(null);
  // { file, url } for the thumbnail, or null. The object URL is created in
  // the change handler, not in an effect.
  const [preview, setPreview] = useState(null);
  // The page can clear uploadFile on its own (switching to the catalog
  // tab), so only show the URL while it still belongs to the current file.
  const previewUrl = preview && preview.file === uploadFile ? preview.url : null;

  // null until the catalog request settles, then { products, error }.
  const [catalog, setCatalog] = useState(null);
  const catalogProducts = catalog?.products ?? [];
  const catalogError = catalog?.error ?? null;
  const catalogLoading = sourceType === 'catalog' && catalog === null;
  const { baseUrl, endpoints } = useApi();

  // Object-URL lifecycle. Each URL is revoked when the next pick replaces
  // it and on unmount. Without this, every file pick leaks a few hundred
  // KB of memory until the tab closes.
  useEffect(() => {
    if (!preview) return undefined;
    return () => URL.revokeObjectURL(preview.url);
  }, [preview]);

  // Fetch the product list for the Catalog tab. A failed read shows an error
  // with a retry instead of placeholder products: a product the backend does
  // not know cannot be used as a scene source.
  useEffect(() => {
    if (sourceType !== 'catalog' || catalog !== null) return undefined;
    const controller = new AbortController();
    fetch(`${baseUrl}${endpoints.products}`, {
      method: 'GET',
      signal: controller.signal,
      headers: {
        Accept: 'application/json',
        'ngrok-skip-browser-warning': 'true',
      },
    })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error('http_' + r.status))))
      .then((data) => {
        if (controller.signal.aborted) return;
        const list = data?.data?.products ?? [];
        setCatalog({
          products: list.map((p) => ({
            id: p.id,
            name: p.name,
            image: resolveImageUrl(p.image),
          })),
          error: null,
        });
      })
      .catch((error) => {
        if (controller.signal.aborted) return;
        console.error('SourceImagePicker: catalog products request failed', { message: error?.message });
        setCatalog({ products: [], error: 'failed' });
      });
    return () => controller.abort();
  }, [sourceType, baseUrl, endpoints, catalog]);

  const handleFileChange = (e) => {
    const file = e.target.files?.[0];
    if (file) {
      setPreview({ file, url: URL.createObjectURL(file) });
      onUploadFileChange?.(file);
    }
    // Reset the input value so picking the SAME file twice still triggers
    // a change event (the File object's identity is what we key on).
    e.target.value = '';
  };

  const handleClearUpload = () => {
    setPreview(null);
    onUploadFileChange?.(null);
  };

  const selectedCatalogProduct = catalogProducts.find(
    (p) => p.id === catalogProductId,
  );

  return (
    <div className={styles.sourcePicker} aria-label={t.sourceGroup}>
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
          {t.uploadTab}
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
          {t.catalogTab}
        </button>
      </div>

      {sourceType === 'upload' ? (
        <div className={styles.uploadPanel}>
          {previewUrl ? (
            <div className={styles.thumbCard}>
              <img
                src={previewUrl}
                alt={t.chosenImageAlt}
                className={styles.thumbImg}
              />
              <button
                type="button"
                className={styles.thumbClear}
                onClick={handleClearUpload}
                disabled={disabled}
                aria-label={t.removeImage}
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
              <span className={styles.uploadDropTitle}>{t.dropTitle}</span>
              <span className={styles.uploadDropHint}>{t.dropHint}</span>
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
              <div className={styles.thumbCaption}><bdi>{selectedCatalogProduct.name}</bdi></div>
              <button
                type="button"
                className={styles.thumbClear}
                onClick={() => onCatalogProductSelect?.(null)}
                disabled={disabled}
                aria-label={t.clearSelection}
              >
                <X size={14} />
              </button>
            </div>
          ) : null}

          {catalogLoading ? (
            <div className={styles.catalogStatus}>{t.catalogLoading}</div>
          ) : null}
          {catalogError ? (
            <div className={styles.catalogFailure} role="alert">
              <span className={styles.catalogStatusWarn}>{t.catalogFailed}</span>
              <Button
                variant="outline"
                size="sm"
                icon={RotateCcw}
                onClick={() => setCatalog(null)}
                disabled={disabled}
              >
                {t.catalogRetry}
              </Button>
            </div>
          ) : null}

          <div className={styles.catalogGrid} role="listbox" aria-label={t.chooseProduct}>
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
                  <span className={styles.catalogCardName}><TruncatedValue>{p.name}</TruncatedValue></span>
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

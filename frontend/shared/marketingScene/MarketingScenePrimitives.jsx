// Shared UI building blocks for the #280 «توليد المشهد التسويقي» redesign:
//   - SourcePhotoBox: customer-design image source box + linked product strip with a 56x56 `+` upload tile
//   - SingleSceneStage: single image viewport with pinned top-start switch and bottom-end actions
//   - StylesDeck: full-width 7-style grid below the workspace
//   - CatalogPhotosDialog: product-search catalog popup with drill-down to all product photos
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  Crown,
  Download,
  ImageIcon,
  ImagePlus,
  Images,
  Loader2,
  Maximize2,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Upload,
  X,
} from 'lucide-react';
import { productCode } from '../productCode.mjs';
import TruncatedValue from '../TruncatedValue.jsx';
import {
  ACCEPTED_MIMES,
  categoryNameOf,
  displayProductName,
  formatBytes,
  productPhotoEntries,
  themeVisualFor,
} from './marketingSceneModel.mjs';
import styles from './MarketingScene.module.css';

const ACCEPT_ATTR = ACCEPTED_MIMES.join(',');

function normaliseSearch(text) {
  return String(text ?? '').toLocaleLowerCase().replace(/[\u064B-\u0652]/g, '').trim();
}

// ── 1. Image Source Box + Product Photos Strip with `+` Upload Square ──────
export function SourcePhotoBox({
  sourceUrl,
  uploadedFile,
  uploadedPreviewUrl,
  useUploadedSource,
  selectedProduct,
  galleryImages,
  activeGalleryId,
  fileError,
  disabled,
  onPickFile,
  onClearPhoto,
  onUnlinkProduct,
  onSelectGalleryImage,
  onSelectUploadedSource,
  english,
  t,
}) {
  const fileInputRef = useRef(null);
  const [dragging, setDragging] = useState(false);

  const productLabel = selectedProduct ? displayProductName(selectedProduct, english) : '';
  const productCodeText = selectedProduct ? productCode(selectedProduct.id) : '';
  const showingCustomUpload = Boolean(useUploadedSource && uploadedFile);

  const dropHandlers = {
    onDragOver: (event) => {
      if (disabled) return;
      event.preventDefault();
      setDragging(true);
    },
    onDragLeave: () => setDragging(false),
    onDrop: (event) => {
      event.preventDefault();
      setDragging(false);
      if (disabled) return;
      const dropped = event.dataTransfer?.files?.[0];
      if (dropped) onPickFile(dropped);
    },
  };

  return (
    <div className={styles.sourceBoxWrap}>
      {sourceUrl ? (
        <div
          className={`${styles.thumbCard} ${dragging ? styles.dropZoneDragging : ''}`}
          {...dropHandlers}
        >
          <button
            type="button"
            className={styles.thumbButton}
            onClick={() => fileInputRef.current?.click()}
            disabled={disabled}
            aria-label={t.replacePhoto}
            title={t.replacePhoto}
          >
            <img
              src={sourceUrl}
              alt={productLabel || t.originalAlt}
              width={224}
              height={224}
              className={styles.thumbImg}
            />
          </button>

          <button
            type="button"
            className={styles.thumbClear}
            onClick={onClearPhoto}
            disabled={disabled}
            aria-label={t.removePhoto}
            title={t.removePhoto}
          >
            <X size={14} strokeWidth={1.8} aria-hidden="true" />
          </button>

          <div className={styles.thumbCaption}>
            <div className={styles.thumbCaptionMain}>
              <span className={styles.thumbCaptionName}>
                {selectedProduct ? (
                  <bdi>{productLabel}</bdi>
                ) : (
                  <TruncatedValue>{uploadedFile?.name || t.uploadedFilePill}</TruncatedValue>
                )}
              </span>
              <span className={styles.thumbCaptionMeta}>
                {selectedProduct ? (
                  <>
                    <bdi dir="ltr">{productCodeText}</bdi>
                    {showingCustomUpload ? ` · ${t.uploadedFilePill}` : ''}
                  </>
                ) : (
                  <bdi dir="ltr">{uploadedFile ? formatBytes(uploadedFile.size) : ''}</bdi>
                )}
              </span>
            </div>

            {selectedProduct ? (
              <button
                type="button"
                className={styles.unlinkBtn}
                onClick={onUnlinkProduct}
                disabled={disabled}
                aria-label={t.unlinkProduct}
                title={t.unlinkProduct}
              >
                <X size={13} aria-hidden="true" />
                <span>{english ? 'Unlink' : 'فصل'}</span>
              </button>
            ) : null}
          </div>
        </div>
      ) : (
        <button
          type="button"
          className={`${styles.dropZone} ${dragging ? styles.dropZoneDragging : ''}`}
          onClick={() => fileInputRef.current?.click()}
          disabled={disabled}
          {...dropHandlers}
        >
          <Upload size={28} aria-hidden="true" />
          <span className={styles.dropTitle}>{dragging ? t.dropHere : t.dropTitle}</span>
          <span className={styles.dropHint}>{t.dropFormats}</span>
        </button>
      )}

      <input
        ref={fileInputRef}
        type="file"
        accept={ACCEPT_ATTR}
        className={styles.hiddenInput}
        tabIndex={-1}
        aria-hidden="true"
        onChange={(event) => {
          const picked = event.target.files?.[0];
          event.target.value = '';
          if (picked) onPickFile(picked);
        }}
      />

      {selectedProduct ? (
        <div className={styles.miniGallery}>
          <div className={styles.miniGalleryHead}>
            <span className={styles.miniGalleryLabel}>{t.productGalleryThumbsLabel}</span>
            <span className={`${styles.miniGalleryCount} ${styles.num}`}>
              {t.galleryCount(galleryImages.length)}
            </span>
          </div>

          <div className={styles.miniGalleryRow} role="group" aria-label={t.productGalleryThumbsLabel}>
            {galleryImages.map((img, idx) => {
              const isSelected = !showingCustomUpload && activeGalleryId === img.id;
              return (
                <button
                  key={img.id}
                  type="button"
                  className={`${styles.miniThumbBtn} ${isSelected ? styles.miniThumbBtnActive : ''}`}
                  aria-pressed={isSelected}
                  onClick={() => onSelectGalleryImage(img.id)}
                  disabled={disabled}
                  title={img.isPrimary ? t.catalogPrimaryBadge : t.additionalPhoto(idx + 1)}
                >
                  <img src={img.url} alt="" width={56} height={56} />
                  {img.isPrimary ? (
                    <span className={styles.miniThumbCrown} aria-hidden="true">
                      <Crown size={10} />
                    </span>
                  ) : null}
                  <span className={styles.miniThumbIdx}><bdi dir="ltr">#{idx + 1}</bdi></span>
                </button>
              );
            })}

            {uploadedFile && uploadedPreviewUrl ? (
              <button
                type="button"
                className={`${styles.miniThumbBtn} ${showingCustomUpload ? styles.miniThumbBtnActive : ''}`}
                aria-pressed={showingCustomUpload}
                onClick={onSelectUploadedSource}
                disabled={disabled}
                aria-label={t.uploadedSourceThumbTitle}
                title={t.uploadedSourceThumbTitle}
                data-testid="uploaded-source-thumb"
              >
                <img src={uploadedPreviewUrl} alt="" width={56} height={56} />
                <span className={styles.miniUploadBadge} aria-hidden="true">
                  <Upload size={10} />
                </span>
              </button>
            ) : null}

            <button
              type="button"
              className={`${styles.miniAddBtn} ${dragging ? styles.dropZoneDragging : ''}`}
              onClick={() => fileInputRef.current?.click()}
              disabled={disabled}
              aria-label={t.addPhotoForScene}
              title={t.addPhotoForScene}
              data-testid="add-source-photo-btn"
              {...dropHandlers}
            >
              <Plus size={20} strokeWidth={2.2} aria-hidden="true" />
            </button>
          </div>

          {showingCustomUpload ? (
            <p className={styles.miniGalleryNote}>{t.uploadedForSceneNote}</p>
          ) : null}
        </div>
      ) : null}

      {fileError ? (
        <p className={styles.fieldError} role="alert">
          <AlertCircle size={15} aria-hidden="true" />
          <span>{fileError}</span>
        </p>
      ) : null}
    </div>
  );
}

// ── 2. Single Preview Image Stage (Pinned Corners, Settled No-Product Rule) ─
export function SingleSceneStage({
  sourceUrl,
  result,
  previewMode,
  onPreviewModeChange,
  generating,
  saving,
  publicationPending,
  onSave,
  onDownload,
  onDiscard,
  onZoom,
  t,
}) {
  const showingOriginal = Boolean(result) && previewMode === 'original' && Boolean(result.sourceUrl);
  const shownImageUrl = result
    ? (showingOriginal ? result.sourceUrl : result.imageUrl)
    : null;
  const hasLinkedProduct = result?.productId != null;

  return (
    <div className={styles.stageSurface}>
      <div className={styles.stageViewport} aria-label={t.previewRegion}>
        {generating ? (
          <div className={styles.stagePlaceholder} role="status" aria-live="polite">
            <span className={styles.stagePlaceholderIcon} aria-hidden="true">
              <Loader2 size={26} className={styles.spinIcon} />
            </span>
            <p className={styles.stagePlaceholderTitle}>{t.previewLoadingTitle}</p>
            <p className={styles.stagePlaceholderSub}>{t.previewLoadingSub}</p>
          </div>
        ) : shownImageUrl ? (
          <>
            <img
              src={shownImageUrl}
              alt={showingOriginal ? t.originalAlt : t.resultAlt}
              width={800}
              height={600}
              className={styles.stageImage}
            />

            {/* Pinned to stageViewport top-start (top-right in AR) so it never jumps on toggle */}
            <div
              className={styles.cornerSwitch}
              role="group"
              aria-label={t.viewToggleLabel}
              data-testid="scene-view-toggle"
            >
              <button
                type="button"
                className={`${styles.cornerSwitchBtn} ${!showingOriginal ? styles.cornerSwitchBtnActive : ''}`}
                aria-pressed={!showingOriginal}
                onClick={() => onPreviewModeChange('result')}
              >
                {t.viewResult}
              </button>
              <button
                type="button"
                className={`${styles.cornerSwitchBtn} ${showingOriginal ? styles.cornerSwitchBtnActive : ''}`}
                aria-pressed={showingOriginal}
                onClick={() => onPreviewModeChange('original')}
                disabled={!result.sourceUrl}
              >
                {t.viewOriginal}
              </button>
            </div>

            {/* Pinned to stageViewport bottom-end (bottom-left in AR) so it never jumps on toggle.
                - No product chosen -> Download + Zoom ONLY (owner decision: not saved anywhere)
                - Product chosen -> Save to Gallery (or ADR 0011 retry) + Download + Zoom + Discard */}
            <div className={styles.cornerActions} data-testid="scene-stage-actions">
              {hasLinkedProduct ? (
                publicationPending ? (
                  <button
                    type="button"
                    className={styles.overlayPrimaryBtn}
                    onClick={onSave}
                    disabled={saving}
                    aria-busy={saving || undefined}
                  >
                    {saving ? (
                      <Loader2 size={15} className={styles.spinIcon} aria-hidden="true" />
                    ) : (
                      <RefreshCw size={15} aria-hidden="true" />
                    )}
                    <span>{t.retryPublication}</span>
                  </button>
                ) : result.saved ? (
                  <button
                    type="button"
                    className={`${styles.overlayPrimaryBtn} ${styles.overlaySavedBtn}`}
                    disabled
                  >
                    <Check size={15} aria-hidden="true" />
                    <span>{t.savedBadge}</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    className={styles.overlayPrimaryBtn}
                    onClick={onSave}
                    disabled={saving}
                    aria-busy={saving || undefined}
                  >
                    {saving ? (
                      <Loader2 size={15} className={styles.spinIcon} aria-hidden="true" />
                    ) : (
                      <ImagePlus size={15} aria-hidden="true" />
                    )}
                    <span>{saving ? t.saving : t.saveToGallery}</span>
                  </button>
                )
              ) : null}

              <button
                type="button"
                className={hasLinkedProduct ? styles.overlayIvoryBtn : styles.overlayPrimaryBtn}
                onClick={onDownload}
              >
                <Download size={15} aria-hidden="true" />
                <span>{hasLinkedProduct ? t.download : t.downloadScene}</span>
              </button>

              <button
                type="button"
                className={styles.overlayIconBtn}
                onClick={() => onZoom?.({
                  src: shownImageUrl,
                  title: showingOriginal ? t.zoomOriginalTitle : t.zoomResultTitle,
                })}
                aria-label={t.zoomImage}
                title={t.zoomImage}
              >
                <Maximize2 size={15} aria-hidden="true" />
              </button>

              {hasLinkedProduct && !publicationPending ? (
                <button
                  type="button"
                  className={styles.overlayIconBtn}
                  onClick={onDiscard}
                  disabled={saving}
                  aria-label={t.discard}
                  title={t.discard}
                >
                  <X size={15} aria-hidden="true" />
                </button>
              ) : null}
            </div>
          </>
        ) : (
          <div className={styles.stagePlaceholder}>
            <span className={styles.stagePlaceholderIcon} aria-hidden="true">
              <ImageIcon size={24} />
            </span>
            <p className={styles.stagePlaceholderTitle}>{t.previewEmptyTitle}</p>
            <p className={styles.stagePlaceholderSub}>
              {sourceUrl ? t.previewReadyHint : t.previewEmptyHint}
            </p>
          </div>
        )}
      </div>

      {result && publicationPending ? (
        <div className={`${styles.stageBanner} ${styles.stageBannerWarning}`} role="alert">
          <span>{t.publicationPending}</span>
        </div>
      ) : result && !hasLinkedProduct ? (
        <div className={`${styles.stageBanner} ${styles.stageBannerInfo}`} role="status">
          <span>{t.noProductFooterNote}</span>
        </div>
      ) : null}
    </div>
  );
}

// ── 3. Styles Deck (Full-width below workspace) ────────────────────────────
export function StylesDeck({
  themes,
  loading,
  error,
  selectedThemeId,
  onSelect,
  onRetry,
  english,
  t,
}) {
  if (loading) {
    return (
      <div role="status" aria-live="polite" aria-label={t.stylesLoading}>
        <div className={styles.stylesSkeletonGrid}>
          {Array.from({ length: 7 }).map((_, idx) => (
            <div key={idx} className={styles.skeletonTile} aria-hidden="true" />
          ))}
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className={styles.stateCard} role="alert">
        <AlertCircle size={20} aria-hidden="true" />
        <span>{error}</span>
        <button type="button" className={`${styles.secondaryBtn} ${styles.smallBtn}`} onClick={onRetry}>
          <RotateCcw size={14} aria-hidden="true" />
          <span>{t.themesRetry}</span>
        </button>
      </div>
    );
  }

  if (!Array.isArray(themes) || themes.length === 0) {
    return (
      <div className={styles.stateCard} role="status">
        <AlertCircle size={20} aria-hidden="true" />
        <span>{t.stylesEmpty}</span>
      </div>
    );
  }

  return (
    <div className={styles.stylesGridA} role="radiogroup" aria-label={t.stylesTitle}>
      {themes.map((theme) => {
        const selected = theme.id === selectedThemeId;
        const visual = themeVisualFor(theme.id);
        const mainName = english ? theme.name_en : theme.name_ar;
        const altName = english ? theme.name_ar : theme.name_en;

        return (
          <button
            key={theme.id}
            type="button"
            role="radio"
            aria-checked={selected}
            className={`${styles.styleCard} ${selected ? styles.styleCardSelected : ''}`}
            onClick={() => onSelect(theme.id)}
          >
            <span
              className={styles.styleSwatch}
              style={{ background: visual.background }}
              aria-hidden="true"
            >
              <span className={styles.styleSwatchGlow} style={{ background: visual.accent }} />
            </span>

            <span className={styles.styleMeta}>
              <span className={styles.styleNameMain}>{mainName}</span>
              <span className={styles.styleNameAlt} lang={english ? 'ar' : 'en'} dir={english ? 'rtl' : 'ltr'}>
                {altName}
              </span>
            </span>

            {selected ? (
              <span className={styles.styleCheck} aria-hidden="true">
                <Check size={13} strokeWidth={2.5} />
              </span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}

// ── 4. Catalog Popup Dialog: Search by Product + All Photos of Selected ────
function CatalogPhoto({ src }) {
  const [failedSrc, setFailedSrc] = useState(null);
  if (src && failedSrc !== src) {
    return (
      <img
        src={src}
        alt=""
        width={160}
        height={160}
        loading="lazy"
        decoding="async"
        onError={() => setFailedSrc(src)}
      />
    );
  }
  return <ImageIcon size={26} aria-hidden="true" />;
}

export function CatalogPhotosDialog({
  open,
  onClose,
  products,
  productsLoading,
  productsError,
  onRetryProducts,
  selectedProductId,
  activeSourceUrl,
  resolveImageUrl,
  onPickPhoto,
  effectiveTheme,
  english,
  t,
}) {
  const titleId = useId();
  const searchId = useId();
  const dialogRef = useRef(null);
  const previousFocusRef = useRef(null);

  const [query, setQuery] = useState('');
  const [drillProductId, setDrillProductId] = useState(null);

  useEffect(() => {
    if (!open) return undefined;
    previousFocusRef.current = document.activeElement;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        if (drillProductId != null) {
          setDrillProductId(null);
        } else {
          onClose?.();
        }
        return;
      }
      if (event.key === 'Tab' && dialogRef.current) {
        const focusable = dialogRef.current.querySelectorAll(
          'button:not(:disabled), [href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])',
        );
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (!first || !last) return;
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    const focusTimer = setTimeout(() => {
      dialogRef.current?.focus();
    }, 10);

    return () => {
      clearTimeout(focusTimer);
      document.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = prevOverflow;
      previousFocusRef.current?.focus?.();
    };
  }, [open, onClose, drillProductId]);

  const productsWithPhotos = useMemo(
    () => (Array.isArray(products) ? products : []).map((product) => ({
      product,
      photos: productPhotoEntries(product, resolveImageUrl),
      label: displayProductName(product, english),
      code: productCode(product.id),
      category: categoryNameOf(product),
    })),
    [products, resolveImageUrl, english],
  );

  const needle = normaliseSearch(query);
  const matchingProducts = useMemo(() => {
    if (!needle) return productsWithPhotos;
    return productsWithPhotos.filter((entry) => (
      normaliseSearch(entry.product.name).includes(needle)
      || normaliseSearch(entry.product.english_name || entry.product.name_en).includes(needle)
      || normaliseSearch(entry.code).includes(needle)
      || normaliseSearch(entry.category).includes(needle)
    ));
  }, [productsWithPhotos, needle]);

  const drillEntry = drillProductId != null
    ? productsWithPhotos.find((entry) => String(entry.product.id) === String(drillProductId)) ?? null
    : null;

  if (!open) return null;

  const handleProductCardClick = (entry) => {
    if (entry.photos.length > 1) {
      setDrillProductId(entry.product.id);
      return;
    }
    onPickPhoto(entry.product, entry.photos[0] ?? null);
    onClose?.();
  };

  const handleSelectSinglePhoto = (product, photo) => {
    onPickPhoto(product, photo);
    setDrillProductId(null);
    onClose?.();
  };

  const dialog = (
    <div
      className={styles.modalBackdrop}
      data-theme={effectiveTheme}
      dir={english ? 'ltr' : 'rtl'}
      lang={english ? 'en' : 'ar'}
      onClick={() => onClose?.()}
    >
      <div
        ref={dialogRef}
        className={styles.modal}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        onClick={(event) => event.stopPropagation()}
        data-testid="catalog-photos-dialog"
      >
        <div className={styles.modalHead}>
          <div>
            <h2 id={titleId} className={styles.modalTitle}>{t.catalogTitle}</h2>
            <p className={styles.modalSub}>{t.catalogSub}</p>
          </div>
          <button
            type="button"
            className={styles.modalClose}
            onClick={() => onClose?.()}
            aria-label={t.close}
          >
            <X size={18} strokeWidth={1.7} aria-hidden="true" />
          </button>
        </div>

        <div className={styles.modalBody}>
          <div className={styles.field}>
            <label htmlFor={searchId} className={styles.fieldLabel}>
              {t.catalogSearchLabel}
            </label>
            <div className={styles.inputWrap}>
              <Search size={16} className={styles.inputIcon} aria-hidden="true" />
              <input
                id={searchId}
                name="catalog-search"
                type="search"
                dir="auto"
                autoComplete="off"
                className={styles.input}
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value);
                  setDrillProductId(null);
                }}
                placeholder={t.catalogSearchPlaceholder}
              />
            </div>
          </div>

          {productsLoading && productsWithPhotos.length === 0 ? (
            <div className={styles.stateCard} role="status">
              <Loader2 size={20} className={styles.spinIcon} aria-hidden="true" />
              <span>{t.catalogLoading}</span>
            </div>
          ) : productsError && productsWithPhotos.length === 0 ? (
            <div className={styles.stateCard} role="alert">
              <AlertCircle size={20} aria-hidden="true" />
              <span>{t.catalogError}</span>
              {onRetryProducts ? (
                <button type="button" className={`${styles.secondaryBtn} ${styles.smallBtn}`} onClick={onRetryProducts}>
                  <RotateCcw size={14} aria-hidden="true" />
                  <span>{t.themesRetry}</span>
                </button>
              ) : null}
            </div>
          ) : drillEntry ? (
            <>
              <div className={styles.drillHeader}>
                <div>
                  <div className={styles.drillTitle}><bdi>{drillEntry.label}</bdi></div>
                  <div className={styles.catalogMeta}>
                    <bdi dir="ltr">{drillEntry.code}</bdi> · {t.catalogPhotosCount(drillEntry.photos.length)}
                  </div>
                </div>
                <button
                  type="button"
                  className={`${styles.secondaryBtn} ${styles.smallBtn}`}
                  onClick={() => setDrillProductId(null)}
                >
                  {english ? <ArrowLeft size={14} aria-hidden="true" /> : <ArrowRight size={14} aria-hidden="true" />}
                  <span>{t.catalogBackToProducts}</span>
                </button>
              </div>
              <p className={styles.panelHint}>{t.catalogPickPhotoHint}</p>
              <div className={styles.catalogGrid} role="listbox" aria-label={drillEntry.label}>
                {drillEntry.photos.map((photo) => {
                  const isActive = activeSourceUrl === photo.url && String(selectedProductId) === String(drillEntry.product.id);
                  return (
                    <button
                      key={photo.key}
                      type="button"
                      role="option"
                      aria-selected={isActive}
                      className={`${styles.catalogCard} ${isActive ? styles.catalogCardSelected : ''}`}
                      onClick={() => handleSelectSinglePhoto(drillEntry.product, photo)}
                    >
                      <span className={styles.catalogPhotoWrap}>
                        <CatalogPhoto src={photo.url} />
                        {photo.isPrimary ? (
                          <span className={styles.catalogPrimaryTag}>
                            <Crown size={11} aria-hidden="true" />
                            <span>{t.catalogPrimaryBadge}</span>
                          </span>
                        ) : null}
                        <span className={styles.catalogPhotoBadge}>
                          <bdi dir="ltr">#{photo.index + 1}</bdi>
                        </span>
                      </span>
                      <span className={styles.catalogName}>
                        {photo.isPrimary ? t.catalogPrimaryBadge : t.additionalPhoto(photo.index + 1)}
                      </span>
                    </button>
                  );
                })}
              </div>
            </>
          ) : matchingProducts.length === 0 ? (
            <div className={styles.stateCard} role="status">
              <span>{t.catalogEmpty}</span>
            </div>
          ) : (
            <div className={styles.catalogGrid} role="listbox" aria-label={t.catalogTitle}>
              {matchingProducts.map((entry) => {
                const isSelected = String(entry.product.id) === String(selectedProductId);
                return (
                  <button
                    key={entry.product.id}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    className={`${styles.catalogCard} ${isSelected ? styles.catalogCardSelected : ''}`}
                    onClick={() => handleProductCardClick(entry)}
                  >
                    <span className={styles.catalogPhotoWrap}>
                      <CatalogPhoto src={entry.photos[0]?.url || ''} />
                      {entry.photos.length > 0 ? (
                        <span className={styles.catalogPhotoBadge}>
                          <Images size={11} aria-hidden="true" />
                          <span>{t.catalogPhotosCount(entry.photos.length)}</span>
                        </span>
                      ) : null}
                    </span>
                    <span className={styles.catalogName}>
                      <bdi>{entry.label}</bdi>
                    </span>
                    <span className={styles.catalogMeta}>
                      <bdi dir="ltr">{entry.code}</bdi>
                      {entry.category ? ` · ${entry.category}` : ''}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );

  return createPortal(dialog, document.body);
}

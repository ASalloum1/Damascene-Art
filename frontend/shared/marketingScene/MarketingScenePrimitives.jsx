// Shared UI building blocks for the #280 «توليد المشهد التسويقي» redesign:
//   - SourcePhotoBox: customer-design image source box (upload/drop + clear X + optional product info)
//   - SingleSceneStage: 1 image with top-start Original/Result switch and bottom-end actions
//   - StylesDeck: the 7 styles band (grid | editorial | ribbon)
//   - CatalogPhotosDialog: modal catalog popup with search and all product photos
//   - PrototypeSwitcher: floating bottom-center dev-only variant switcher
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronLeft,
  ChevronRight,
  Crown,
  Download,
  ImageIcon,
  ImagePlus,
  Images,
  Loader2,
  Maximize2,
  RefreshCw,
  RotateCcw,
  Search,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import { productCode } from '../productCode.mjs';
import TruncatedValue from '../TruncatedValue.jsx';
import {
  ACCEPTED_MIMES,
  SCENE_VARIANTS,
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

// ── 1. Customer-Style Image Source Box ─────────────────────────────────────
export function SourcePhotoBox({
  sourceUrl,
  uploadedFile,
  selectedProduct,
  galleryImages,
  activeGalleryId,
  fileError,
  disabled,
  compact = false,
  showMiniGallery = false,
  onPickFile,
  onClearPhoto,
  onUnlinkProduct,
  onSelectGalleryImage,
  english,
  t,
}) {
  const fileInputRef = useRef(null);
  const [dragging, setDragging] = useState(false);

  const productLabel = selectedProduct ? displayProductName(selectedProduct, english) : '';
  const productCodeText = selectedProduct ? productCode(selectedProduct.id) : '';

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
              className={`${styles.thumbImg} ${compact ? styles.thumbImgCompact : ''}`}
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
                    {uploadedFile ? ` · ${t.uploadedFilePill}` : ''}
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
          className={`${styles.dropZone} ${compact ? styles.dropZoneCompact : ''} ${dragging ? styles.dropZoneDragging : ''}`}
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

      {showMiniGallery && selectedProduct && galleryImages.length > 1 ? (
        <div className={styles.miniGallery}>
          <span className={styles.miniGalleryLabel}>{t.productGalleryThumbsLabel}</span>
          <div className={styles.miniGalleryRow} role="group" aria-label={t.productGalleryThumbsLabel}>
            {galleryImages.map((img, idx) => {
              const isSelected = !uploadedFile && activeGalleryId === img.id;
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
          </div>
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

// ── 2. Single Preview Image Stage (Note #3 + Settled No-Product Rule) ──────
export function SingleSceneStage({
  sourceUrl,
  result,
  previewMode,
  onPreviewModeChange,
  generating,
  saving,
  publicationPending,
  showSourceBeforeResult = false,
  hero = false,
  flush = false,
  onSave,
  onDownload,
  onDiscard,
  onZoom,
  t,
}) {
  const [loadedRatio, setLoadedRatio] = useState(null);

  const showingOriginal = Boolean(result) && previewMode === 'original' && Boolean(result.sourceUrl);
  const shownImageUrl = result
    ? (showingOriginal ? result.sourceUrl : result.imageUrl)
    : showSourceBeforeResult && sourceUrl
      ? sourceUrl
      : null;

  const sceneRatio = loadedRatio?.url === shownImageUrl ? loadedRatio.value : 4 / 3;
  const hasLinkedProduct = result?.productId != null;

  const handleImageLoad = (event) => {
    const { naturalWidth, naturalHeight } = event.currentTarget;
    if (naturalWidth && naturalHeight && shownImageUrl) {
      setLoadedRatio({ url: shownImageUrl, value: naturalWidth / naturalHeight });
    }
  };

  return (
    <div className={`${styles.stageSurface} ${flush ? styles.stageSurfaceFlush : ''}`}>
      <div
        className={`${styles.stageViewport} ${hero ? styles.stageViewportHero : ''}`}
        aria-label={t.previewRegion}
      >
        {generating ? (
          <div className={styles.stagePlaceholder} role="status" aria-live="polite">
            <span className={styles.stagePlaceholderIcon} aria-hidden="true">
              <Loader2 size={26} className={styles.spinIcon} />
            </span>
            <p className={styles.stagePlaceholderTitle}>{t.previewLoadingTitle}</p>
            <p className={styles.stagePlaceholderSub}>{t.previewLoadingSub}</p>
          </div>
        ) : shownImageUrl ? (
          <div className={styles.resultFit} style={{ '--scene-ratio': sceneRatio }}>
            <img
              src={shownImageUrl}
              alt={result ? (showingOriginal ? t.originalAlt : t.resultAlt) : t.originalAlt}
              width={800}
              height={600}
              className={styles.stageImage}
              onLoad={handleImageLoad}
            />

            {/* Top-start corner (top-right in AR): Original / Result toggle */}
            {result ? (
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
            ) : (
              <span className={styles.readyStageBadge}>
                <Sparkles size={13} aria-hidden="true" />
                <span>{t.viewOriginal}</span>
              </span>
            )}

            {/* Bottom-end corner (bottom-left in AR): Result actions
                - No product chosen -> Download ONLY (owner decision: not saved anywhere)
                - Product chosen -> Save to Gallery (or ADR 0011 retry) + Download + Discard */}
            {result ? (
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
            ) : null}
          </div>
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

// ── 3. Styles Deck (Note #4: placed full-width below workspace) ────────────
export function StylesDeck({
  themes,
  loading,
  error,
  selectedThemeId,
  onSelect,
  onRetry,
  layout = 'grid', // 'grid' | 'editorial' | 'ribbon'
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

  const gridClass = layout === 'editorial'
    ? styles.stylesGridB
    : layout === 'ribbon'
      ? styles.stylesRibbonC
      : styles.stylesGridA;

  return (
    <div className={gridClass} role="radiogroup" aria-label={t.stylesTitle}>
      {themes.map((theme) => {
        const selected = theme.id === selectedThemeId;
        const visual = themeVisualFor(theme.id);
        const mainName = english ? theme.name_en : theme.name_ar;
        const altName = english ? theme.name_ar : theme.name_en;
        const cue = english ? visual.cueEn : visual.cueAr;

        return (
          <button
            key={theme.id}
            type="button"
            role="radio"
            aria-checked={selected}
            className={`${styles.styleCard} ${layout === 'editorial' ? styles.styleCardEditorial : ''} ${selected ? styles.styleCardSelected : ''}`}
            onClick={() => onSelect(theme.id)}
          >
            <span
              className={`${styles.styleSwatch} ${layout === 'editorial' ? styles.styleSwatchEditorial : ''} ${layout === 'ribbon' ? styles.styleSwatchCompact : ''}`}
              style={{ background: visual.background }}
              aria-hidden="true"
            >
              <span className={styles.styleSwatchGlow} style={{ background: visual.accent }} />
            </span>

            <span className={`${styles.styleMeta} ${layout === 'editorial' ? styles.styleMetaEditorial : ''}`}>
              <span className={layout === 'ribbon' ? styles.styleNameCompact : styles.styleNameMain}>
                {mainName}
              </span>
              {layout === 'editorial' ? (
                <span className={styles.styleCue}>{cue}</span>
              ) : (
                <span className={styles.styleNameAlt} lang={english ? 'ar' : 'en'} dir={english ? 'rtl' : 'ltr'}>
                  {altName}
                </span>
              )}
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

// ── 4. Catalog Popup Dialog: Search + All Photos (Note #1) ─────────────────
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
  const [viewMode, setViewMode] = useState('products'); // 'products' | 'all-photos'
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

  const flattenedPhotos = useMemo(() => {
    const out = [];
    for (const entry of matchingProducts) {
      for (const photo of entry.photos) {
        out.push({ entry, photo });
      }
    }
    return out;
  }, [matchingProducts]);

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
          <div className={styles.dialogSearchRow}>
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

            <div className={styles.dialogModeChips} role="group" aria-label={t.catalogTitle}>
              <button
                type="button"
                className={`${styles.chip} ${viewMode === 'products' ? styles.chipActive : ''}`}
                aria-pressed={viewMode === 'products'}
                onClick={() => {
                  setViewMode('products');
                  setDrillProductId(null);
                }}
              >
                <span>{t.catalogModeProducts}</span>
              </button>
              <button
                type="button"
                className={`${styles.chip} ${viewMode === 'all-photos' ? styles.chipActive : ''}`}
                aria-pressed={viewMode === 'all-photos'}
                onClick={() => {
                  setViewMode('all-photos');
                  setDrillProductId(null);
                }}
              >
                <Images size={13} aria-hidden="true" />
                <span>{t.catalogModeAllPhotos}</span>
                <span className={styles.num}>({flattenedPhotos.length})</span>
              </button>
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
          ) : viewMode === 'all-photos' ? (
            flattenedPhotos.length === 0 ? (
              <div className={styles.stateCard} role="status">
                <span>{t.catalogNoPhotos}</span>
              </div>
            ) : (
              <div className={styles.catalogGrid} role="listbox" aria-label={t.catalogModeAllPhotos}>
                {flattenedPhotos.map(({ entry, photo }) => {
                  const isActive = activeSourceUrl === photo.url && String(selectedProductId) === String(entry.product.id);
                  return (
                    <button
                      key={photo.key}
                      type="button"
                      role="option"
                      aria-selected={isActive}
                      className={`${styles.catalogCard} ${isActive ? styles.catalogCardSelected : ''}`}
                      onClick={() => handleSelectSinglePhoto(entry.product, photo)}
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
                        <bdi>{entry.label}</bdi>
                      </span>
                      <span className={styles.catalogMeta}>
                        <bdi dir="ltr">{entry.code}</bdi>
                      </span>
                    </button>
                  );
                })}
              </div>
            )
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

// ── 5. Floating Dev-Only Prototype Variant Switcher (prototype/UI.md) ──────
export function PrototypeSwitcher({ current, onChange, dialogOpen, english, t }) {
  useEffect(() => {
    if (!import.meta.env.DEV) return undefined;
    const handleKey = (event) => {
      if (dialogOpen) return;
      const target = event.target;
      if (
        target instanceof HTMLElement
        && (target.tagName === 'INPUT'
          || target.tagName === 'TEXTAREA'
          || target.tagName === 'SELECT'
          || target.isContentEditable)
      ) {
        return;
      }
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
      const idx = SCENE_VARIANTS.findIndex((item) => item.id === current);
      if (idx === -1) return;
      const forward = english ? event.key === 'ArrowRight' : event.key === 'ArrowLeft';
      const nextIdx = (idx + (forward ? 1 : -1) + SCENE_VARIANTS.length) % SCENE_VARIANTS.length;
      event.preventDefault();
      onChange(SCENE_VARIANTS[nextIdx].id);
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [current, onChange, dialogOpen, english]);

  if (!import.meta.env.DEV) return null;

  const currentIdx = Math.max(0, SCENE_VARIANTS.findIndex((item) => item.id === current));
  const step = (delta) => {
    const nextIdx = (currentIdx + delta + SCENE_VARIANTS.length) % SCENE_VARIANTS.length;
    onChange(SCENE_VARIANTS[nextIdx].id);
  };

  return (
    <nav className={styles.switcherBar} aria-label={t.switcherLabel} data-testid="prototype-switcher">
      <button
        type="button"
        className={styles.switcherArrow}
        onClick={() => step(-1)}
        aria-label={t.prevVariant}
      >
        {english ? <ChevronLeft size={16} aria-hidden="true" /> : <ChevronRight size={16} aria-hidden="true" />}
      </button>

      {SCENE_VARIANTS.map((item) => {
        const active = item.id === current;
        return (
          <button
            key={item.id}
            type="button"
            className={`${styles.switcherPill} ${active ? styles.switcherPillActive : ''}`}
            aria-pressed={active}
            aria-label={`${item.id}: ${english ? item.en : item.ar}`}
            onClick={() => onChange(item.id)}
          >
            <span>{item.id}</span>
            <span className={styles.switcherPillText}> · {english ? item.en : item.ar}</span>
          </button>
        );
      })}

      <button
        type="button"
        className={styles.switcherArrow}
        onClick={() => step(1)}
        aria-label={t.nextVariant}
      >
        {english ? <ChevronRight size={16} aria-hidden="true" /> : <ChevronLeft size={16} aria-hidden="true" />}
      </button>
    </nav>
  );
}

// Shared UI building blocks for the #280 «توليد المشهد التسويقي» redesign:
//   - SourcePhotoBox: customer-design image source box + linked product strip with a 56x56 `+` upload tile
//   - SingleSceneStage: the picture, or what is happening to it, with pinned top-start switch and bottom-end actions
//   - StylesDeck: full-width 7-style grid below the workspace
//   - CatalogPhotosDialog: product-search catalog popup with drill-down to all product photos
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import LoadFailure from '../LoadFailure.jsx';
import Modal from '../ui/Modal.jsx';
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
  Search,
  Upload,
  X,
} from 'lucide-react';
import { productCode } from '../productCode.mjs';
import {
  ACCEPTED_MIMES,
  categoryNameOf,
  displayProductName,
  productPhotoEntries,
  themeVisualFor,
} from './marketingSceneModel.mjs';
import { handleRadioKeys, radioTabIndex } from '../radioGroupKeys.js';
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
  onSelectGalleryImage,
  onSelectUploadedSource,
  english,
  t,
}) {
  const fileInputRef = useRef(null);
  const [dragging, setDragging] = useState(false);

  const productLabel = selectedProduct ? displayProductName(selectedProduct, english) : '';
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
              width={360}
              height={240}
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
            <span className={styles.miniGalleryLabel}>
              <bdi>{productLabel}</bdi>
            </span>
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

// ── 2. The stage: one place for the empty, running, failed and finished picture ─
const SLOW_AFTER_S = 30;

/** The seconds that have passed. It ticks by itself, so the page around it does not draw again every second. */
function useSeconds(since) {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    const tick = () => setSeconds(Math.max(0, Math.floor((Date.now() - since) / 1000)));
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [since]);
  return seconds;
}

function StageRunning({ sourceUrl, startedAt, t }) {
  const seconds = useSeconds(startedAt);
  return (
    <>
      {sourceUrl ? <img src={sourceUrl} alt="" width={800} height={600} className={`${styles.stageImage} ${styles.stageWaiting}`} /> : null}
      <div className={styles.stageCard}>
        <Loader2 size={22} className={styles.spinIcon} aria-hidden="true" />
        <div>
          {/* The seconds stay outside: a reader would say each of them. */}
          <div role="status">
            <p className={styles.stagePlaceholderTitle}>{t.previewLoadingTitle}</p>
            <p className={styles.stagePlaceholderSub}>{seconds >= SLOW_AFTER_S ? t.previewLoadingSlow : t.previewLoadingSub}</p>
          </div>
          <p className={`${styles.stageElapsed} ${styles.num}`} role="timer">{t.elapsed(seconds)}</p>
        </div>
      </div>
    </>
  );
}

function StageFailure({ failure, onRetry, canRetry, t }) {
  return (
    <div className={styles.failure} role="alert">
      <AlertCircle size={18} aria-hidden="true" />
      <div>
        <strong>{failure.saving ? t.saveFailedTitle : t.failedTitle}</strong>
        <p>{failure.message}</p>
        {failure.counted ? <p>{t.failedCounts}</p> : null}
      </div>
      {failure.retry ? (
        <button type="button" className={`${styles.secondaryBtn} ${styles.smallBtn}`} onClick={onRetry} disabled={!canRetry}>
          <RefreshCw size={14} aria-hidden="true" />
          <span>{t.tryAgain}</span>
        </button>
      ) : null}
    </div>
  );
}

const VIEWS = ['result', 'original', 'compare'];

/** What the staff member should know about the picture on the stage, one line at a time. */
function stageNote(result, publicationPending, t) {
  if (publicationPending) return { text: t.publicationPending, tone: styles.stageBannerWarning, role: 'alert' };
  if (result.saved) return { text: t.savedNote };
  return { text: result.productId != null ? t.compareBeforeSaving : t.compareBeforeDownload };
}

export function SingleSceneStage({
  sourceUrl,
  result,
  previewMode,
  onPreviewModeChange,
  generating,
  startedAt,
  failure,
  canGenerate,
  onRetry,
  saving,
  publicationPending,
  onSave,
  onDownload,
  onDiscard,
  onZoom,
  t,
}) {
  const view = result?.sourceUrl ? previewMode : 'result';
  const showingOriginal = view === 'original';
  const hasLinkedProduct = result?.productId != null;
  const note = result && !generating ? stageNote(result, publicationPending, t) : null;
  const viewNames = { result: t.viewResult, original: t.viewOriginal, compare: t.viewCompare };

  return (
    <div className={styles.stageSurface}>
      <div className={styles.stageViewport} role="group" aria-label={t.previewRegion}>
        {generating ? (
          <StageRunning sourceUrl={sourceUrl} startedAt={startedAt} t={t} />
        ) : result ? (
          <>
            {view === 'compare' ? (
              <div className={styles.compare}>
                {[[result.sourceUrl, t.originalAlt, t.viewOriginal], [result.imageUrl, t.resultAlt, t.viewResult]].map(([src, alt, name]) => (
                  <figure key={name}>
                    <img src={src} alt={alt} width={400} height={400} />
                    <figcaption>{name}</figcaption>
                  </figure>
                ))}
              </div>
            ) : (
              <img
                src={showingOriginal ? result.sourceUrl : result.imageUrl}
                alt={showingOriginal ? t.originalAlt : t.resultAlt}
                width={800}
                height={600}
                className={styles.stageImage}
              />
            )}

            {/* Pinned to the stage's top-start corner, so it stays put between the views (#280) */}
            <div className={styles.cornerSwitch} role="group" aria-label={t.viewToggleLabel} data-testid="scene-view-toggle">
              {VIEWS.map((name) => (
                <button
                  key={name}
                  type="button"
                  className={styles.cornerSwitchBtn}
                  aria-pressed={view === name}
                  onClick={() => onPreviewModeChange(name)}
                  disabled={name !== 'result' && !result.sourceUrl}
                >
                  {viewNames[name]}
                </button>
              ))}
            </div>

            {/* Pinned to the stage's bottom-end corner (#280).
                - No product chosen -> Download + Zoom ONLY (owner decision: not saved anywhere)
                - Product chosen -> Save to Gallery (or ADR 0011 retry) + Download + Zoom + Discard */}
            <div className={styles.cornerActions} data-testid="scene-stage-actions">
              {!hasLinkedProduct ? null : result.saved ? (
                <span className={styles.savedMark}>
                  <Check size={16} aria-hidden="true" />
                  <span>{t.savedBadge}</span>
                </span>
              ) : (
                <button
                  type="button"
                  className={styles.primaryBtn}
                  onClick={onSave}
                  disabled={saving}
                  aria-busy={saving || undefined}
                >
                  {saving
                    ? <Loader2 size={16} className={styles.spinIcon} aria-hidden="true" />
                    : publicationPending ? <RefreshCw size={16} aria-hidden="true" /> : <ImagePlus size={16} aria-hidden="true" />}
                  <span>{publicationPending ? t.retryPublication : saving ? t.saving : t.saveToGallery}</span>
                </button>
              )}

              <button type="button" className={hasLinkedProduct ? styles.secondaryBtn : styles.primaryBtn} onClick={onDownload}>
                <Download size={16} aria-hidden="true" />
                <span>{hasLinkedProduct ? t.download : t.downloadScene}</span>
              </button>

              <button
                type="button"
                className={`${styles.secondaryBtn} ${styles.squareBtn}`}
                onClick={() => onZoom?.({
                  src: showingOriginal ? result.sourceUrl : result.imageUrl,
                  title: showingOriginal ? t.zoomOriginalTitle : t.zoomResultTitle,
                })}
                aria-label={t.zoomImage}
                title={t.zoomImage}
              >
                <Maximize2 size={16} aria-hidden="true" />
              </button>

              {hasLinkedProduct && !publicationPending ? (
                <button
                  type="button"
                  className={`${styles.secondaryBtn} ${styles.squareBtn}`}
                  onClick={onDiscard}
                  disabled={saving}
                  aria-label={t.discard}
                  title={t.discard}
                >
                  <X size={16} aria-hidden="true" />
                </button>
              ) : null}
            </div>
          </>
        ) : failure ? (
          <StageFailure failure={failure} onRetry={onRetry} canRetry={canGenerate} t={t} />
        ) : (
          <div className={styles.stagePlaceholder}>
            <ImageIcon size={26} aria-hidden="true" />
            <p className={styles.stagePlaceholderTitle}>{t.previewEmptyTitle}</p>
            <p className={styles.stagePlaceholderSub}>
              {sourceUrl ? t.previewReadyHint : t.previewEmptyHint}
            </p>
          </div>
        )}
      </div>

      {/* The last picture stays on the stage when the next one fails. */}
      {result && failure && !generating ? <StageFailure failure={failure} onRetry={onRetry} canRetry={canGenerate} t={t} /> : null}
      {note ? (
        <p className={`${styles.stageBanner} ${note.tone ?? ''}`} role={note.role ?? 'status'}>{note.text}</p>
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
      <LoadFailure inPanel compact title={english ? 'Could not load the styles' : 'تعذّر تحميل الأنماط'} cause={error} onRetry={onRetry} />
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
    <div className={styles.stylesGridA} role="radiogroup" aria-label={t.stylesTitle} onKeyDown={handleRadioKeys}>
      {themes.map((theme, index) => {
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
            tabIndex={radioTabIndex(themes, selectedThemeId, index)}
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
  english,
  t,
}) {
  const searchId = useId();
  const [query, setQuery] = useState('');
  const [drillProductId, setDrillProductId] = useState(null);

  const productsWithPhotos = useMemo(
    () => (Array.isArray(products) ? products : []).map((product) => ({
      product,
      photos: productPhotoEntries(product, resolveImageUrl),
      label: displayProductName(product, english),
      code: productCode(product.id),
      category: categoryNameOf(product, english),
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
      || normaliseSearch(categoryNameOf(entry.product)).includes(needle)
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

  // Escape goes back to the products before it closes the window.
  const stepBack = (event) => {
    if (event.key !== 'Escape' || drillProductId == null) return;
    event.stopPropagation();
    setDrillProductId(null);
  };

  return (
    <Modal isOpen onClose={onClose} title={t.catalogTitle} subtitle={t.catalogSub} closeLabel={t.close} size="lg" testId="catalog-photos-dialog">
        <div className={styles.catalog} onKeyDown={stepBack}>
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
            <LoadFailure inPanel compact title={english ? 'Could not load the products' : 'تعذّر تحميل قائمة المنتجات'} onRetry={onRetryProducts} />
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
    </Modal>
  );
}

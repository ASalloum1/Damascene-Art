import TruncatedValue from '../../../shared/TruncatedValue.jsx';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  Sparkles,
  UploadCloud,
  Trash2,
  Loader2,
  Search,
  AlertCircle,
  ImagePlus,
  X as XIcon,
  Check,
  RefreshCw,
  ArrowLeftRight,
  Package,
} from 'lucide-react';
import {
  fetchSceneThemes,
  generateMarketingScene,
  saveMarketingScene,
  SceneApiError,
} from '../api/sceneMarketingApi.js';
import { resolveImageUrl } from '../utils/imageUrl.js';
import ThemeStrip from '../components/scene/ThemeStrip.jsx';
import * as productImagesApi from '../api/productImagesApi.js';
import { SceneSourceStep } from '../../../shared/SceneSourcePicker.jsx';
import SceneStage from '../../../shared/SceneStage.jsx';
import { activeSceneSource, sceneSourceFile } from '../../../shared/sceneSource.mjs';
import useProductGalleryImages from '../../../shared/useProductGalleryImages.js';
import { useAuthPreferences } from '../../../shared/authPreferencesContext.js';
import { isPublicationPending, marketingSceneCopy, productOptionMeta, sceneErrorMessage } from '../../../shared/marketingSceneCopy.mjs';
import { useAuth } from '../context/AuthContext.jsx';
import { useStoreManager, useStoreResource } from '../context/StoreManagerContext.jsx';
import '../../../shared/approvedRestockTheme.css';
import styles from '../../../shared/MarketingScenePage.module.css';

// ── Constants ─────────────────────────────────────────────────────────
const MAX_IMAGE_BYTES = 10 * 1024 * 1024; // 10 MB (integration §2.4)
const ACCEPTED_MIMES = ['image/jpeg', 'image/png', 'image/webp'];
const ACCEPTED_EXT_RX = /\.(jpe?g|png|webp)$/i;
const SUBMIT_THROTTLE_MS = 5000; // 5-second client throttle (integration §7.6)

// Turns the picked product's id into the integer product_id the scene
// request needs (integration §2.4).
function numericProductId(rawId) {
  if (rawId == null) return null;
  if (typeof rawId === 'number') return rawId;
  const match = String(rawId).match(/\d+/);
  return match ? Number(match[0]) : null;
}

function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

// ── Toast (lightweight, page-local) ───────────────────────────────────
function Toast({ kind, message, onDismiss, closeLabel }) {
  const Icon =
    kind === 'success' ? Check : kind === 'error' ? AlertCircle : Sparkles;
  return (
    <div
      className={`${styles.toast} ${
        kind === 'success'
          ? styles.toastSuccess
          : kind === 'error'
            ? styles.toastError
            : styles.toastInfo
      }`}
      role="status"
      aria-live="polite"
    >
      <Icon size={16} />
      <span className={styles.toastText}>{message}</span>
      <button
        type="button"
        className={styles.toastClose}
        onClick={onDismiss}
        aria-label={closeLabel}
      >
        <XIcon size={14} />
      </button>
    </div>
  );
}

// ── Product picker ────────────────────────────────────────────────────
// The chosen product's photo; a missing or unreadable one falls back to a product icon.
function ChosenThumb({ src }) {
  const [failedSrc, setFailedSrc] = useState(null);
  const showImage = Boolean(src) && failedSrc !== src;
  return (
    <span className={styles.pickerChosenThumb}>
      {showImage ? (
        <img src={src} alt="" onError={() => setFailedSrc(src)} />
      ) : (
        <Package size={22} aria-hidden="true" />
      )}
    </span>
  );
}

function ProductPicker({ products, productId, thumbnail, onChange, t }) {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const inputRef = useRef(null);
  const changeRef = useRef(null);
  // After a choice focus moves to "Change product"; after a change it returns to the search.
  const focusAfterRef = useRef(null);

  useEffect(() => {
    const target = focusAfterRef.current;
    focusAfterRef.current = null;
    if (target === 'change') changeRef.current?.focus();
    else if (target === 'search') inputRef.current?.focus();
  }, [productId]);
  const pickerRef = useRef(null);
  const closeTimerRef = useRef(null);

  useEffect(() => () => clearTimeout(closeTimerRef.current), []);

  function openPicker() {
    clearTimeout(closeTimerRef.current);
    closeTimerRef.current = null;
    setOpen(true);
  }

  function scheduleClose() {
    clearTimeout(closeTimerRef.current);
    closeTimerRef.current = setTimeout(() => {
      if (!pickerRef.current?.contains(document.activeElement)) setOpen(false);
    }, 150);
  }

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return products;
    return products.filter(
      (p) =>
        String(p.name || '').toLowerCase().includes(q) ||
        String(p.id || '').toLowerCase().includes(q),
    );
  }, [products, query]);

  const selected = products.find((p) => p.id === productId);

  return (
    <div ref={pickerRef} className={styles.picker}>
      {selected ? (
        <div className={styles.pickerChosen}>
          <ChosenThumb src={thumbnail} />
          <span className={styles.pickerChosenText}>
            <span className={styles.pickerChosenName}><bdi>{selected.name}</bdi></span>
            <span className={styles.pickerChosenMeta}>{productOptionMeta(selected)}</span>
          </span>
          <button
            ref={changeRef}
            type="button"
            className={styles.pickerChange}
            onClick={() => {
              focusAfterRef.current = 'search';
              setQuery('');
              onChange(null);
            }}
          >
            <ArrowLeftRight size={14} aria-hidden="true" />
            {t.changeProduct}
          </button>
        </div>
      ) : (
        <div className={styles.pickerInputWrap}>
          <Search size={16} className={styles.pickerSearchIcon} />
          <input
            dir="auto"
            ref={inputRef}
            type="search"
            className={styles.pickerInput}
            placeholder={t.productSearchPlaceholder}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              openPicker();
            }}
            onFocus={openPicker}
            onBlur={scheduleClose}
            aria-label={t.productSearchLabel}
          />
        </div>
      )}
      {!selected && open ? (
        <div className={styles.pickerList} role="listbox">
          {filtered.length === 0 ? (
            <div className={styles.pickerEmpty}>{t.noMatches}</div>
          ) : (
            filtered.map((p) => (
              <button
                key={p.id}
                type="button"
                className={`${styles.pickerOption} ${
                  p.id === productId ? styles.pickerOptionSelected : ''
                }`}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  focusAfterRef.current = 'change';
                  setQuery('');
                  onChange(p.id);
                  setOpen(false);
                }}
                role="option"
                aria-selected={p.id === productId}
              >
                <span className={styles.pickerOptionName}><bdi>{p.name}</bdi></span>
                <span className={styles.pickerOptionMeta}>
                  {productOptionMeta(p)}
                </span>
              </button>
            ))
          )}
        </div>
      ) : null}
    </div>
  );
}

// ── Main page ─────────────────────────────────────────────────────────
function DirectMarketingScenePage() {
  const { preferences } = useAuthPreferences();
  const english = preferences.language === 'en';
  const t = marketingSceneCopy(english);
  const productsResource = useStoreResource('products');
  // Form state
  const [productId, setProductId] = useState(null);
  const [imageFile, setImageFile] = useState(null);
  const [imagePreview, setImagePreview] = useState(null);
  // #97 §3: the product's primary photo is the default source; a picked photo or an upload replaces it.
  const [sourceImageId, setSourceImageId] = useState(null);
  const [galleryReloadKey, setGalleryReloadKey] = useState(0);
  const [themes, setThemes] = useState([]);
  const [themesLoading, setThemesLoading] = useState(true);
  const [themesError, setThemesError] = useState(null);
  const [selectedThemeId, setSelectedThemeId] = useState(null);

  // Async state
  const [currentResult, setCurrentResult] = useState(null); // { id, image_url }
  const [submitting, setSubmitting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  // A failed save is shown under the scene it concerns; every other message stays by its control.
  const [saveError, setSaveError] = useState(null);
  const [toast, setToast] = useState(null); // { kind, message } | null
  const [forbidden, setForbidden] = useState(false);
  // ADR 0011: the scene is approved but its copy to the gallery failed; the same draft retries.
  const [publicationPending, setPublicationPending] = useState(false);

  // Refs
  const lastSubmitAt = useRef(0);
  const selectionVersionRef = useRef(0);
  const generateOperationRef = useRef(0);
  const saveOperationRef = useRef(0);
  const abortControllerRef = useRef(null);
  const uploadZoneRef = useRef(null);
  const fileInputRef = useRef(null);
  const blobUrlsRef = useRef(new Set());

  const gallery = useProductGalleryImages(numericProductId(productId), productImagesApi.list, galleryReloadKey);
  const gallerySource = imageFile ? null : activeSceneSource(gallery.images, sourceImageId);
  // Step 1's chosen-product card shows the gallery's primary photo, or the catalog photo meanwhile.
  const chosenProductImage = productsResource.data?.products?.find((p) => p.id === productId)?.image;
  const chosenProductThumb = gallery.images.find((image) => image.isPrimary)?.url
    ?? resolveImageUrl(typeof chosenProductImage === 'string' ? chosenProductImage : null);

  // Track blob URLs so we can revoke on unmount.
  const trackBlobUrl = useCallback((url) => {
    if (url && url.startsWith('blob:')) {
      blobUrlsRef.current.add(url);
    }
    return url;
  }, []);

  const clearImageState = useCallback(() => {
    if (imagePreview && imagePreview.startsWith('blob:')) {
      try {
        URL.revokeObjectURL(imagePreview);
      } catch {
        /* ignore */
      }
      blobUrlsRef.current.delete(imagePreview);
    }
    setImageFile(null);
    setImagePreview(null);
  }, [imagePreview]);

  const handleProductChange = (nextProductId) => {
    selectionVersionRef.current += 1;
    generateOperationRef.current += 1;
    saveOperationRef.current += 1;
    setProductId(nextProductId);
    setSourceImageId(null);
    clearImageState();
    setCurrentResult(null);
    setPublicationPending(false);
    setSubmitting(false);
    setSaving(false);
    setError(null);
    setSaveError(null);
    setToast(null);
  };

  // ── Fetch themes on mount (integration §2.3 lifecycle) ─────────────
  const loadThemes = useCallback((signal) => {
    setThemesLoading(true);
    setThemesError(null);
    fetchSceneThemes({ signal })
      .then((data) => {
        if (signal && signal.aborted) return;
        setThemes(Array.isArray(data.themes) ? data.themes : []);
        setThemesLoading(false);
      })
      .catch((err) => {
        if (signal && signal.aborted) return;
        if (err && err.name === 'AbortError') return;
        if (err instanceof SceneApiError && err.status === 403) {
          setForbidden(true);
        }
        setThemesError(err ?? new Error('themes failed'));
        setThemesLoading(false);
      });
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    loadThemes(controller.signal);
    return () => {
      selectionVersionRef.current += 1;
      generateOperationRef.current += 1;
      saveOperationRef.current += 1;
      controller.abort();
      // Revoke any blob URLs we created.
      for (const url of blobUrlsRef.current) {
        try {
          URL.revokeObjectURL(url);
        } catch {
          /* ignore */
        }
      }
      blobUrlsRef.current.clear();
      // Cancel in-flight generate/save.
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
        abortControllerRef.current = null;
      }
    };
    // loadThemes is stable (useCallback with no deps).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ── File handling ──────────────────────────────────────────────────
  const validateAndAcceptFile = useCallback(
    (file) => {
      if (!file) return;
      const isAcceptedMime = ACCEPTED_MIMES.includes(file.type);
      const isAcceptedExt = ACCEPTED_EXT_RX.test(file.name || '');
      if (!isAcceptedMime && !isAcceptedExt) {
        setError(t.wrongType);
        return;
      }
      if (file.size > MAX_IMAGE_BYTES) {
        setError(t.tooLarge(formatBytes(file.size)));
        return;
      }
      // Replace any prior preview blob.
      if (imagePreview && imagePreview.startsWith('blob:')) {
        try {
          URL.revokeObjectURL(imagePreview);
        } catch {
          /* ignore */
        }
        blobUrlsRef.current.delete(imagePreview);
      }
      const blob = URL.createObjectURL(file);
      trackBlobUrl(blob);
      setImageFile(file);
      setImagePreview(blob);
      setError(null);
    },
    [imagePreview, trackBlobUrl, t],
  );

  const onFileChange = (e) => {
    const file = e.target.files && e.target.files[0];
    if (file) validateAndAcceptFile(file);
    // Reset so picking the same file twice still triggers change.
    if (e.target) e.target.value = '';
  };

  const onDrop = (e) => {
    e.preventDefault();
    const file = e.dataTransfer.files && e.dataTransfer.files[0];
    if (file) validateAndAcceptFile(file);
  };

  const selectSourceImage = (id) => {
    clearImageState();
    setSourceImageId(id);
    setError(null);
  };

  // ── Submit handlers ────────────────────────────────────────────────
  const canSubmit =
    (!!imageFile || !!gallerySource) && !!selectedThemeId && !!productId && !submitting;

  const handleGenerate = async () => {
    if (!canSubmit) {
      if (!productId) {
        setError(t.needProduct);
        return;
      }
      if (!imageFile && !gallerySource) {
        setError(t.needImage);
        return;
      }
      if (!selectedThemeId) {
        setError(t.needTheme);
        return;
      }
      return;
    }

    // Throttle (integration §7.6 — 1 request / 5 seconds, client side).
    const now = Date.now();
    const elapsed = now - lastSubmitAt.current;
    if (elapsed < SUBMIT_THROTTLE_MS) {
      const wait = Math.ceil((SUBMIT_THROTTLE_MS - elapsed) / 1000);
      setError(t.wait(wait));
      return;
    }
    lastSubmitAt.current = now;

    const numericId = numericProductId(productId);
    if (numericId == null) {
      setError(t.invalidProduct);
      return;
    }

    const selectionVersion = selectionVersionRef.current;
    const operation = ++generateOperationRef.current;
    setSubmitting(true);
    setError(null);
    setSaveError(null);
    setCurrentResult(null);
    setPublicationPending(false);

    // Cancel any in-flight call before starting a new one.
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      setSaving(false);
    }
    const controller = new AbortController();
    abortControllerRef.current = controller;
    const ownsGeneration = () => (
      selectionVersionRef.current === selectionVersion
      && generateOperationRef.current === operation
      && abortControllerRef.current === controller
      && !controller.signal.aborted
    );

    try {
      // A gallery photo is read through this origin as a File, like the product windows do.
      const sourceFile = imageFile ?? await sceneSourceFile(gallerySource, {
        origin: window.location.origin,
        fetcher: (url, init) => fetch(url, { ...init, signal: controller.signal }),
      }).catch((cause) => {
        throw Object.assign(cause, { sceneSource: true });
      });
      if (!ownsGeneration()) return;
      const data = await generateMarketingScene(
        {
          imageFile: sourceFile,
          themeId: selectedThemeId,
          productId: numericId,
        },
        { signal: controller.signal },
      );
      if (!ownsGeneration()) return;
      setCurrentResult(data || null);
    } catch (err) {
      if (!ownsGeneration()) return;
      if (err && err.name === 'AbortError') return;
      if (err?.sceneSource) {
        console.error('MarketingScenePage.handleGenerate: source photo read failed', {
          productId: numericId,
          productImageId: gallerySource?.productImageId,
          status: err.status,
        });
        setError(t.sourceFetchFailed);
        // Nothing reached the scene service, so picking another photo may retry at once.
        lastSubmitAt.current = 0;
        return;
      }
      if (err instanceof SceneApiError && err.status === 403) {
        if (err.errorCode === 'forbidden_actor') setForbidden(true);
      }
      setError(sceneErrorMessage(err, 'generate', english));
    } finally {
      const ownsOperation = ownsGeneration();
      if (abortControllerRef.current === controller) {
        abortControllerRef.current = null;
      }
      if (ownsOperation) setSubmitting(false);
    }
  };

  const resetAfterSave = () => {
    clearImageState();
    setCurrentResult(null);
    setPublicationPending(false);
    setSelectedThemeId(null);
    setError(null);
    setSaveError(null);
    lastSubmitAt.current = 0;
    // The saved scene joined the gallery: read it again so it can be picked as a source too.
    setGalleryReloadKey((key) => key + 1);
    // KEEP: productId — manager often saves multiple scenes per product.
    // Focus the upload zone so the manager can pick the next photo.
    requestAnimationFrame(() => {
      try {
        uploadZoneRef.current && uploadZoneRef.current.focus();
      } catch {
        /* ignore */
      }
    });
  };

  const handleSave = async () => {
    if (!currentResult || !currentResult.id || saving) return;
    const selectionVersion = selectionVersionRef.current;
    const operation = ++saveOperationRef.current;
    setSaving(true);
    setError(null);
    setSaveError(null);

    const controller = new AbortController();
    abortControllerRef.current = controller;
    const ownsSave = () => (
      selectionVersionRef.current === selectionVersion
      && saveOperationRef.current === operation
      && abortControllerRef.current === controller
      && !controller.signal.aborted
    );

    try {
      await saveMarketingScene(currentResult.id, {
        signal: controller.signal,
      });
      if (!ownsSave()) return;
      setToast({
        kind: 'success',
        message: t.saved,
      });
      resetAfterSave();
    } catch (err) {
      if (!ownsSave()) return;
      if (err && err.name === 'AbortError') return;
      if (isPublicationPending(err)) {
        // Approved already: keep this draft so «إكمال نشر المشهد» retries the same /save.
        setPublicationPending(true);
        return;
      }
      setSaveError(sceneErrorMessage(err, 'save', english));
    } finally {
      const ownsOperation = ownsSave();
      if (abortControllerRef.current === controller) {
        abortControllerRef.current = null;
      }
      if (ownsOperation) setSaving(false);
    }
  };

  const handleDiscard = () => {
    setCurrentResult(null);
    setSelectedThemeId(null);
    setError(null);
    setSaveError(null);
    // KEEP: productId, imageFile, imagePreview — let user pick another theme
    // without re-uploading.
  };

  // ── Render guards ──────────────────────────────────────────────────
  if (forbidden) {
    return (
      <div className={styles.page} lang={english ? 'en' : 'ar'} dir={english ? 'ltr' : 'rtl'} data-approved-theme="">
        <div className={styles.forbidden} role="alert">
          <AlertCircle size={28} />
          <h2 className={styles.forbiddenTitle}>{t.forbiddenTitle}</h2>
          <p className={styles.forbiddenSub}>{t.forbiddenSub}</p>
        </div>
      </div>
    );
  }

  // ── Main render ────────────────────────────────────────────────────
  const previewSrc = currentResult
    ? resolveImageUrl(currentResult.image_url)
    : null;
  const stageSource = imageFile
    ? { src: imagePreview, alt: t.stageSourceAlt, caption: t.stageSourceUploaded }
    : gallerySource
      ? { src: gallerySource.url, alt: t.stageSourceAlt, caption: gallerySource.isPrimary ? t.stageSourcePrimary : t.stageSourcePicked }
      : null;
  const stageScene = previewSrc ? { src: previewSrc, alt: t.generatedAlt, caption: t.stageSceneReady } : null;
  // While the button is disabled, its hint names the missing step instead of the duration.
  const dockHint = submitting || canSubmit
    ? t.durationHint
    : !productId ? t.needProduct : !imageFile && !gallerySource ? t.needImage : t.needTheme;

  return (
    <div className={styles.page} lang={english ? 'en' : 'ar'} dir={english ? 'ltr' : 'rtl'} data-approved-theme="">
      {toast ? (
        <div className={styles.toastWrap}>
          <Toast
            kind={toast.kind}
            message={toast.message}
            onDismiss={() => setToast(null)}
            closeLabel={t.close}
          />
        </div>
      ) : null}

      <header className={styles.header}>
        <h1 className={styles.title}>{t.directTitle}</h1>
        <p className={styles.sub}>{t.directSub}</p>
      </header>

      <div className={styles.studio}>
        <div className={styles.setup}>
          <section className={styles.step}>
            <div className={styles.stepHeader}>
              <span className={styles.stepNumber}>1</span>
              <h2 className={styles.stepTitle}>{t.stepProduct}</h2>
            </div>
            <ProductPicker
              products={productsResource.data?.products ?? []}
              productId={productId}
              thumbnail={chosenProductThumb}
              onChange={handleProductChange}
              t={t}
            />
            {productsResource.error ? <p className={styles.errorBanner} role="alert">{t.productsError}</p> : null}
            {productsResource.isLoading ? <p className={styles.note} role="status">{t.productsLoading}</p> : null}
          </section>

          <section className={`${styles.step} ${styles.sourceArea}`}>
            <div className={styles.stepHeader}>
              <span className={styles.stepNumber}>2</span>
              <h2 className={styles.stepTitle}>{t.stepSource}</h2>
            </div>
            <SceneSourceStep
              productSelected={productId != null}
              gallery={gallery}
              source={gallerySource}
              uploaded={!!imageFile}
              onSelect={selectSourceImage}
              english={english}
              t={t}
            />
            {gallery.images.length > 0 ? <p className={styles.note}>{t.uploadAlternative}</p> : null}

            <div
              ref={uploadZoneRef}
              tabIndex={0}
              role="button"
              aria-label={t.uploadZone}
              className={`${styles.uploader} ${
                imagePreview ? styles.uploaderHasFile : ''
              }`}
              onClick={() => fileInputRef.current && fileInputRef.current.click()}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  fileInputRef.current && fileInputRef.current.click();
                }
              }}
              onDragOver={(e) => {
                e.preventDefault();
              }}
              onDrop={onDrop}
            >
              {imagePreview ? (
                <>
                  <img
                    src={imagePreview}
                    alt={t.uploadPreviewAlt}
                    className={styles.uploaderPreviewImg}
                  />
                  <span className={styles.uploaderText}>
                    <span className={styles.uploaderPreviewName}><TruncatedValue>{imageFile ? imageFile.name : ''}</TruncatedValue></span>
                    <span className={styles.uploaderSub}><bdi dir="ltr">{imageFile ? formatBytes(imageFile.size) : ''}</bdi></span>
                  </span>
                  <button
                    type="button"
                    className={styles.uploaderPreviewRemove}
                    onClick={(e) => {
                      e.stopPropagation();
                      clearImageState();
                    }}
                    aria-label={t.removeImageLabel}
                  >
                    <Trash2 size={13} aria-hidden="true" />
                    {t.removeImage}
                  </button>
                </>
              ) : (
                <>
                  <span className={styles.uploaderIcon} aria-hidden="true"><UploadCloud size={18} /></span>
                  <span className={styles.uploaderText}>
                    <span className={styles.uploaderHint}>{t.uploadHint}</span>
                    <span className={styles.uploaderSub}>{t.uploadFormats}</span>
                  </span>
                </>
              )}
              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className={styles.uploaderInput}
                onChange={onFileChange}
                tabIndex={-1}
              />
            </div>
          </section>

          <section className={styles.step}>
            <div className={styles.stepHeader}>
              <span className={styles.stepNumber}>3</span>
              <h2 className={styles.stepTitle}>{t.stepTheme}</h2>
            </div>
            <ThemeStrip
              themes={themes}
              loading={themesLoading}
              error={themesError ? sceneErrorMessage(themesError, 'themes', english) : null}
              selectedThemeId={selectedThemeId}
              onSelect={setSelectedThemeId}
              english={english}
              onRetry={() => {
                const controller = new AbortController();
                loadThemes(controller.signal);
              }}
            />
          </section>

          <div className={styles.dock}>
            {error ? (
              <div className={styles.errorBanner} role="alert">
                <AlertCircle size={16} aria-hidden="true" />
                <span>{error}</span>
              </div>
            ) : null}
            <button
              type="button"
              className={styles.primaryButton}
              onClick={handleGenerate}
              disabled={!canSubmit}
              aria-busy={submitting}
            >
              {submitting ? (
                <>
                  <Loader2 size={16} className={styles.spinIcon} aria-hidden="true" />
                  {t.generating}
                </>
              ) : (
                <>
                  <Sparkles size={16} aria-hidden="true" />
                  {t.generate}
                </>
              )}
            </button>
            <p className={styles.dockHint}>{dockHint}</p>
          </div>
        </div>

        <div className={styles.stageColumn}>
          <SceneStage
            title={t.previewTitle}
            source={stageSource}
            scene={stageScene}
            loading={submitting}
            english={english}
            copy={{
              sourceLabel: t.stageSourceLabel,
              sceneLabel: t.stageSceneLabel,
              sourceEmpty: t.stageSourceEmpty,
              sceneEmpty: t.previewEmpty,
              loading: t.previewLoading,
              zoomSource: t.zoomSource,
              zoomScene: t.zoomScene,
            }}
          >
            {currentResult && saveError ? (
              <div className={styles.errorBanner} role="alert">
                <AlertCircle size={16} aria-hidden="true" />
                <span>{saveError}</span>
              </div>
            ) : null}
            {currentResult && publicationPending ? (
              <div className={styles.publicationPending} role="alert">
                <AlertCircle size={18} aria-hidden="true" />
                <span>{t.publicationPending}</span>
                <button
                  type="button"
                  className={styles.saveButton}
                  onClick={handleSave}
                  disabled={saving}
                  aria-busy={saving}
                >
                  {saving
                    ? <Loader2 size={16} className={styles.spinIcon} aria-hidden="true" />
                    : <RefreshCw size={16} aria-hidden="true" />}
                  {t.retryPublication}
                </button>
              </div>
            ) : null}
            {currentResult && !publicationPending ? (
              <div className={styles.stageActions}>
                <button
                  type="button"
                  className={styles.saveButton}
                  onClick={handleSave}
                  disabled={saving}
                  aria-busy={saving}
                >
                  {saving ? (
                    <>
                      <Loader2 size={16} className={styles.spinIcon} aria-hidden="true" />
                      {t.saving}
                    </>
                  ) : (
                    <>
                      <ImagePlus size={16} aria-hidden="true" />
                      {t.save}
                    </>
                  )}
                </button>
                <button
                  type="button"
                  className={styles.discardButton}
                  onClick={handleDiscard}
                  disabled={saving}
                >
                  <XIcon size={16} aria-hidden="true" />
                  {t.discard}
                </button>
              </div>
            ) : null}
          </SceneStage>
        </div>
      </div>
    </div>
  );
}

function RequestMarketingScenePage() {
  const { preferences } = useAuthPreferences();
  const english = preferences.language === 'en';
  const t = marketingSceneCopy(english);
  const { request } = useStoreManager();
  const requestsResource = useStoreResource('productRequests');
  const requests = requestsResource.data?.requests ?? [];
  const attachableRequests = requests.filter((item) => item.status === 'pending' && item.proposal?.image);
  const [requestId, setRequestId] = useState('');
  const [themes, setThemes] = useState([]);
  const [themesLoading, setThemesLoading] = useState(true);
  const [themesError, setThemesError] = useState(false);
  const [selectedThemeId, setSelectedThemeId] = useState(null);
  const [previewUrl, setPreviewUrl] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const selectionVersionRef = useRef(0);
  const generateOperationRef = useRef(0);
  const selectedRequest = attachableRequests.find((item) => String(item.id) === requestId);
  const scene = selectedRequest?.proposal?.marketing_scene;
  const sourceImage = resolveImageUrl(selectedRequest?.proposal?.image);
  const selectedPreview = previewUrl || resolveImageUrl(scene?.preview_url || scene?.image_url);

  const loadThemes = useCallback((signal) => {
    setThemesLoading(true);
    setThemesError(false);
    fetchSceneThemes({ signal })
      .then((data) => {
        if (!signal?.aborted) setThemes(Array.isArray(data.themes) ? data.themes : []);
      })
      .catch((loadError) => {
        if (!signal?.aborted && loadError?.name !== 'AbortError') setThemesError(true);
      })
      .finally(() => {
        if (!signal?.aborted) setThemesLoading(false);
      });
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    loadThemes(controller.signal);
    return () => {
      selectionVersionRef.current += 1;
      generateOperationRef.current += 1;
      controller.abort();
    };
  }, [loadThemes]);

  async function generateForRequest() {
    if (!selectedRequest || !selectedThemeId || submitting) return;
    const selectionVersion = selectionVersionRef.current;
    const operation = ++generateOperationRef.current;
    const selectedRequestId = selectedRequest.id;
    const ownsGeneration = () => (
      selectionVersionRef.current === selectionVersion
      && generateOperationRef.current === operation
    );
    setSubmitting(true);
    setError('');
    try {
      const result = await request('generateProductRequestScene', selectedRequestId, { theme_id: selectedThemeId });
      if (ownsGeneration()) {
        setPreviewUrl(result.request.proposal.marketing_scene.preview_url);
      }
      requestsResource.refresh();
    } catch (generationError) {
      if (ownsGeneration()) {
        console.error('RequestMarketingScenePage.generateForRequest: generation failed', {
          requestId: selectedRequestId,
          status: generationError?.status,
        });
        const status = generationError?.status;
        setError(status === 422
          ? t.requestNeedsImageError
          : status === 429 || status === 503
            ? sceneErrorMessage({ status }, 'generate', english)
            : t.requestGenerateFailed);
      }
    } finally {
      if (ownsGeneration()) setSubmitting(false);
    }
  }

  function selectRequest(value) {
    selectionVersionRef.current += 1;
    generateOperationRef.current += 1;
    setRequestId(value);
    setPreviewUrl('');
    setSelectedThemeId(null);
    setError('');
    setSubmitting(false);
  }

  const missingStep = !selectedRequest ? t.needRequest : !sourceImage ? t.requestNeedsImage : !selectedThemeId ? t.needTheme : '';

  return (
    <div className={styles.page} lang={english ? 'en' : 'ar'} dir={english ? 'ltr' : 'rtl'} data-approved-theme="">
      <header className={styles.header}>
        <h1 className={styles.title}>{t.requestTitle}</h1>
        <p className={styles.sub}>{t.requestSub}</p>
      </header>

      <div className={styles.studio}>
        <div className={styles.setup}>
          <section className={styles.step}>
            <div className={styles.stepHeader}><span className={styles.stepNumber}>1</span><h2 className={styles.stepTitle}>{t.stepRequest}</h2></div>
            <label className={styles.requestSelectLabel} htmlFor="marketing-scene-request">{t.requestLabel}</label>
            <select id="marketing-scene-request" className={styles.requestSelect} value={requestId} onChange={(event) => selectRequest(event.target.value)}>
              <option value="">{t.requestPlaceholder}</option>
              {attachableRequests.map((item) => <option key={item.id} value={item.id}>{item.number} · {item.proposal?.name || item.product?.name || t.requestFallbackName}</option>)}
            </select>
            {requestsResource.error ? <p className={styles.errorBanner} role="alert">{t.requestsError}</p> : null}
            {requestsResource.isLoading ? <p role="status" className={styles.note}>{t.requestsLoading}</p> : null}
            {!requestsResource.isLoading && attachableRequests.length === 0 ? <p className={styles.note}>{t.noRequests}</p> : null}
            {sourceImage ? <p className={styles.note}>{t.requestSourceNote}</p> : null}
            {selectedRequest && !sourceImage ? <p className={styles.note}>{t.requestNeedsImage}</p> : null}
          </section>

          <section className={styles.step}>
            <div className={styles.stepHeader}><span className={styles.stepNumber}>2</span><h2 className={styles.stepTitle}>{t.stepRequestTheme}</h2></div>
            <ThemeStrip themes={themes} loading={themesLoading} error={themesError ? t.themesError : ''} selectedThemeId={selectedThemeId} onSelect={setSelectedThemeId} english={english} onRetry={() => loadThemes(new AbortController().signal)} />
          </section>

          <div className={styles.dock}>
            {error ? <div className={styles.errorBanner} role="alert"><AlertCircle size={16} aria-hidden="true" /><span>{error}</span></div> : null}
            <button type="button" className={styles.primaryButton} disabled={!selectedRequest || !selectedThemeId || submitting} onClick={generateForRequest} aria-busy={submitting}>
              {submitting ? <><Loader2 size={16} className={styles.spinIcon} aria-hidden="true" />{t.generating}</> : <><Sparkles size={16} aria-hidden="true" />{t.requestGenerate}</>}
            </button>
            <p className={styles.dockHint}>{submitting || !missingStep ? t.durationHint : missingStep}</p>
          </div>
        </div>

        <div className={styles.stageColumn}>
          <SceneStage
            title={t.previewTitle}
            ariaLabel={t.requestPreviewLabel}
            source={sourceImage ? { src: sourceImage, alt: t.requestSourceAlt, caption: t.stageSourcePrimary } : null}
            scene={selectedPreview ? { src: selectedPreview, alt: t.requestPreviewAlt, caption: t.stageSceneAttached } : null}
            loading={submitting}
            english={english}
            copy={{
              sourceLabel: t.stageSourceLabel,
              sceneLabel: t.stageSceneLabel,
              sourceEmpty: t.stageSourceEmpty,
              sceneEmpty: t.previewEmpty,
              loading: t.previewLoading,
              zoomSource: t.zoomSource,
              zoomScene: t.zoomScene,
            }}
          >
            {selectedPreview ? <p className={styles.note}>{t.requestAttached}</p> : null}
          </SceneStage>
        </div>
      </div>
    </div>
  );
}

export default function MarketingScenePage() {
  const { user } = useAuth();

  return user?.role === 'store-manager'
    ? <RequestMarketingScenePage />
    : <DirectMarketingScenePage />;
}

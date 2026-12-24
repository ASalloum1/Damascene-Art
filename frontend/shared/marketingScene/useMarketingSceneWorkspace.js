// Shared state and API orchestration hook for the #280 «توليد المشهد التسويقي» redesign.
// Supports product-optional generation:
//   - No product chosen -> generates cleanly, NOT saved on server, Download only.
//   - Product chosen -> generates linked to that product, Save to Gallery + Download + ADR 0011 retry.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { MAX_AI_PHOTO_BYTES } from '../aiPhoto.mjs';
import { activeSceneSource, sameOriginImagePath, sceneSourceFile } from '../sceneSource.mjs';
import useProductGalleryImages from '../useProductGalleryImages.js';
import { isPublicationPending, sceneErrorMessage } from '../marketingSceneCopy.mjs';
import {
  ACCEPTED_EXT_RX,
  ACCEPTED_MIMES,
  SUBMIT_THROTTLE_MS,
  downloadSceneImage,
  formatBytes,
  marketingSceneRedesignCopy,
  numericProductId,
} from './marketingSceneModel.mjs';

export function useMarketingSceneWorkspace({
  english,
  products,
  api,
  listProductImages,
  resolveImageUrl,
  notify,
}) {
  const t = useMemo(() => marketingSceneRedesignCopy(english), [english]);

  // Optional linked product (null = product-less mode)
  const [selectedProductId, setSelectedProductId] = useState(null);
  // Explicit photo chosen from the catalog popup ({ productId, url, isPrimary, index } | null)
  const [catalogPhoto, setCatalogPhoto] = useState(null);
  // Selected product gallery image id when switching inside the loaded product gallery
  const [sourceImageId, setSourceImageId] = useState(null);
  const [galleryReloadKey, setGalleryReloadKey] = useState(0);

  // Uploaded local file (used as generation source; never added directly to product gallery)
  const [uploadedFile, setUploadedFile] = useState(null);
  const [uploadedPreviewUrl, setUploadedPreviewUrl] = useState(null);
  const [useUploadedSource, setUseUploadedSource] = useState(false);
  const [fileError, setFileError] = useState('');

  // Themes from GET /api/staff/scene/themes
  const [themes, setThemes] = useState([]);
  const [themesLoading, setThemesLoading] = useState(true);
  const [themesError, setThemesError] = useState(null);
  const [selectedThemeId, setSelectedThemeId] = useState(null);

  // Generation, result, preview toggle, save, ADR 0011 retry
  const [generating, setGenerating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [currentResult, setCurrentResult] = useState(null);
  // { id, imageUrl, sourceUrl, productId, themeId, saved }
  const [previewMode, setPreviewMode] = useState('result'); // 'result' | 'original'
  const [publicationPending, setPublicationPending] = useState(false);
  const [forbidden, setForbidden] = useState(false);
  const [throttleRemaining, setThrottleRemaining] = useState(0);

  // Refs for clean cancellation and blob cleanup
  const lastSubmitAtRef = useRef(0);
  const operationRef = useRef(0);
  const saveOpRef = useRef(0);
  const abortRef = useRef(null);
  const blobUrlsRef = useRef(new Set());

  const selectedProduct = useMemo(
    () => (selectedProductId == null ? null : products.find((p) => String(p.id) === String(selectedProductId)) ?? null),
    [products, selectedProductId],
  );

  const gallery = useProductGalleryImages(numericProductId(selectedProductId), listProductImages, galleryReloadKey);

  const gallerySource = useMemo(() => {
    if (useUploadedSource && uploadedFile) return null;
    if (sourceImageId != null) {
      return activeSceneSource(gallery.images, sourceImageId);
    }
    if (catalogPhoto && String(catalogPhoto.productId) === String(selectedProductId)) {
      // A product whose gallery was never read lists its legacy photo as a relative `/storage` path,
      // while the gallery's first read names the backend origin: compare the paths, so the strip marks it.
      const pickedPath = sameOriginImagePath(catalogPhoto.url, window.location.origin);
      const matched = gallery.images.find((img) => sameOriginImagePath(img.url, window.location.origin) === pickedPath);
      if (matched) return matched;
      return {
        id: `catalog-${catalogPhoto.productId}-${catalogPhoto.index}`,
        url: catalogPhoto.url,
        isPrimary: catalogPhoto.isPrimary,
        productImageId: null,
      };
    }
    return activeSceneSource(gallery.images, null);
  }, [useUploadedSource, uploadedFile, sourceImageId, gallery.images, catalogPhoto, selectedProductId]);

  const activeSourceUrl = useUploadedSource && uploadedFile ? uploadedPreviewUrl : gallerySource?.url ?? null;
  const hasSource = Boolean((useUploadedSource && uploadedFile) || gallerySource?.url);
  const canGenerate = hasSource && Boolean(selectedThemeId) && !generating && throttleRemaining === 0;

  const revokeBlob = useCallback((url) => {
    if (url && url.startsWith('blob:')) {
      try {
        URL.revokeObjectURL(url);
      } catch {
        // Ignore already-revoked URL
      }
      blobUrlsRef.current.delete(url);
    }
  }, []);

  const clearUpload = useCallback(() => {
    setUploadedPreviewUrl((prev) => {
      revokeBlob(prev);
      return null;
    });
    setUploadedFile(null);
    setUseUploadedSource(false);
  }, [revokeBlob]);

  // Countdown tick for client 5-second throttle
  useEffect(() => {
    if (throttleRemaining <= 0) return undefined;
    const timer = setInterval(() => {
      const left = Math.ceil((SUBMIT_THROTTLE_MS - (Date.now() - lastSubmitAtRef.current)) / 1000);
      setThrottleRemaining(left > 0 ? left : 0);
    }, 300);
    return () => clearInterval(timer);
  }, [throttleRemaining]);

  // Load themes on mount
  const loadThemes = useCallback((signal) => {
    setThemesLoading(true);
    setThemesError(null);
    api.fetchSceneThemes({ signal })
      .then((data) => {
        if (signal?.aborted) return;
        setThemes(Array.isArray(data?.themes) ? data.themes : []);
        setThemesLoading(false);
      })
      .catch((err) => {
        if (signal?.aborted || err?.name === 'AbortError') return;
        if (err?.status === 403) setForbidden(true);
        setThemesError(err ?? new Error('themes_failed'));
        setThemesLoading(false);
      });
  }, [api]);

  useEffect(() => {
    const controller = new AbortController();
    const blobs = blobUrlsRef.current;
    loadThemes(controller.signal);
    return () => {
      operationRef.current += 1;
      saveOpRef.current += 1;
      controller.abort();
      if (abortRef.current) {
        abortRef.current.abort();
        abortRef.current = null;
      }
      for (const url of blobs) {
        try {
          URL.revokeObjectURL(url);
        } catch {
          // Ignore cleanup errors
        }
      }
      blobs.clear();
    };
  }, [loadThemes]);

  const reloadThemes = useCallback(() => {
    const controller = new AbortController();
    loadThemes(controller.signal);
  }, [loadThemes]);

  // Pick a local photo from device (click or drag & drop)
  const pickFile = useCallback((file) => {
    if (!file) return;
    const okMime = ACCEPTED_MIMES.includes(file.type);
    const okExt = ACCEPTED_EXT_RX.test(file.name || '');
    if (!okMime && !okExt) {
      setFileError(t.wrongType);
      return;
    }
    if (file.size > MAX_AI_PHOTO_BYTES) {
      setFileError(t.tooLarge(formatBytes(file.size)));
      return;
    }
    const blob = URL.createObjectURL(file);
    blobUrlsRef.current.add(blob);
    setUploadedPreviewUrl((prev) => {
      revokeBlob(prev);
      return blob;
    });
    setUploadedFile(file);
    setUseUploadedSource(true);
    setSourceImageId(null);
    setFileError('');
  }, [revokeBlob, t]);

  // Pick a product photo from the catalog popup (sets source AND links that product)
  const pickCatalogPhoto = useCallback((product, photoEntry) => {
    clearUpload();
    setFileError('');
    setSelectedProductId(product.id);
    setSourceImageId(null);
    setCatalogPhoto(
      photoEntry
        ? { productId: product.id, url: photoEntry.url, isPrimary: photoEntry.isPrimary, index: photoEntry.index }
        : null,
    );
    // Switching product clears a stale unsaved result tied to another product
    setCurrentResult((prev) => (prev && prev.productId !== numericProductId(product.id) ? null : prev));
    setPublicationPending(false);
  }, [clearUpload]);

  // Select a specific photo from the linked product's loaded gallery (keeps uploaded source switchable)
  const selectGalleryImage = useCallback((imageId) => {
    setUseUploadedSource(false);
    setFileError('');
    setSourceImageId(imageId);
    setCatalogPhoto(null);
  }, []);

  // Re-activate the uploaded source photo for the linked product
  const selectUploadedSource = useCallback(() => {
    if (!uploadedFile) return;
    setUseUploadedSource(true);
    setFileError('');
  }, [uploadedFile]);

  // Clear the active source photo box
  const clearSourcePhoto = useCallback(() => {
    setFileError('');
    if (useUploadedSource && uploadedFile) {
      clearUpload();
      return;
    }
    clearUpload();
    setSelectedProductId(null);
    setSourceImageId(null);
    setCatalogPhoto(null);
  }, [useUploadedSource, uploadedFile, clearUpload]);

  // Generate marketing scene (with OR without product!)
  const handleGenerate = useCallback(async () => {
    if (!hasSource) {
      setFileError(t.needImage);
      return;
    }
    if (!selectedThemeId) {
      notify?.({ type: 'warning', message: t.needTheme });
      return;
    }
    if (generating) return;

    const now = Date.now();
    const elapsed = now - lastSubmitAtRef.current;
    if (elapsed < SUBMIT_THROTTLE_MS) {
      const waitSec = Math.ceil((SUBMIT_THROTTLE_MS - elapsed) / 1000);
      setThrottleRemaining(waitSec);
      notify?.({ type: 'info', message: t.waitError(waitSec) });
      return;
    }
    lastSubmitAtRef.current = now;
    setThrottleRemaining(Math.ceil(SUBMIT_THROTTLE_MS / 1000));

    const op = ++operationRef.current;
    if (abortRef.current) {
      abortRef.current.abort();
      setSaving(false);
    }
    const controller = new AbortController();
    abortRef.current = controller;

    const ownsOp = () => operationRef.current === op && abortRef.current === controller && !controller.signal.aborted;

    const targetProductId = selectedProductId != null ? numericProductId(selectedProductId) : null;
    const snapshotSourceUrl = activeSourceUrl;
    const snapshotThemeId = selectedThemeId;

    setGenerating(true);
    setFileError('');
    setPublicationPending(false);

    try {
      const sourceFile = (useUploadedSource && uploadedFile)
        ? uploadedFile
        : await sceneSourceFile(gallerySource, {
            origin: window.location.origin,
            fetcher: (url, init) => fetch(url, { ...init, signal: controller.signal }),
          }).catch((cause) => {
            throw Object.assign(cause, { sceneSource: true });
          });

      if (!ownsOp()) return;

      const data = await api.generateMarketingScene(
        {
          imageFile: sourceFile,
          themeId: snapshotThemeId,
          productId: targetProductId,
        },
        { signal: controller.signal },
      );

      if (!ownsOp()) return;

      const resolvedResultUrl = data?.image_url ? resolveImageUrl(data.image_url) : null;
      setCurrentResult(
        data && resolvedResultUrl
          ? {
              id: data.id,
              imageUrl: resolvedResultUrl,
              sourceUrl: snapshotSourceUrl,
              productId: targetProductId,
              themeId: snapshotThemeId,
              saved: false,
            }
          : null,
      );
      setPreviewMode('result');
    } catch (err) {
      if (!ownsOp()) return;
      if (err?.name === 'AbortError') return;
      if (err?.sceneSource) {
        console.error('useMarketingSceneWorkspace.handleGenerate: source photo read failed', {
          productId: targetProductId,
          status: err?.status,
        });
        lastSubmitAtRef.current = 0;
        setThrottleRemaining(0);
        setFileError(t.sourceFetchFailed);
        notify?.({ type: 'error', message: t.sourceFetchFailed });
        return;
      }
      if (err?.status === 403 && err?.errorCode === 'forbidden_actor') {
        setForbidden(true);
      }
      notify?.({ type: 'error', message: sceneErrorMessage(err, 'generate', english) });
    } finally {
      const stillOwned = ownsOp();
      if (abortRef.current === controller) abortRef.current = null;
      if (stillOwned) setGenerating(false);
    }
  }, [
    hasSource,
    selectedThemeId,
    generating,
    selectedProductId,
    activeSourceUrl,
    useUploadedSource,
    uploadedFile,
    gallerySource,
    api,
    resolveImageUrl,
    notify,
    english,
    t,
  ]);

  // Save to product gallery — ONLY when a product is linked (productId != null)
  const handleSave = useCallback(async () => {
    if (!currentResult?.id || currentResult.productId == null || currentResult.saved || saving) return;

    const op = ++saveOpRef.current;
    const controller = new AbortController();
    abortRef.current = controller;
    const ownsSave = () => saveOpRef.current === op && abortRef.current === controller && !controller.signal.aborted;

    setSaving(true);
    try {
      await api.saveMarketingScene(currentResult.id, { signal: controller.signal });
      if (!ownsSave()) return;
      setPublicationPending(false);
      setCurrentResult((prev) => (prev && prev.id === currentResult.id ? { ...prev, saved: true } : prev));
      setGalleryReloadKey((k) => k + 1);
      lastSubmitAtRef.current = 0;
      setThrottleRemaining(0);
      notify?.({ type: 'success', message: t.savedToast });
    } catch (err) {
      if (!ownsSave() || err?.name === 'AbortError') return;
      if (isPublicationPending(err)) {
        setPublicationPending(true);
        notify?.({ type: 'warning', message: t.publicationPending });
        return;
      }
      notify?.({ type: 'error', message: sceneErrorMessage(err, 'save', english) });
    } finally {
      const stillOwned = ownsSave();
      if (abortRef.current === controller) abortRef.current = null;
      if (stillOwned) setSaving(false);
    }
  }, [currentResult, saving, api, notify, english, t]);

  const handleDownload = useCallback(async () => {
    if (!currentResult?.imageUrl) return;
    try {
      await downloadSceneImage(currentResult.imageUrl, currentResult.id);
    } catch (err) {
      console.error('useMarketingSceneWorkspace.handleDownload: preview fetch failed', {
        draftId: currentResult.id,
        reason: err?.message,
      });
      notify?.({ type: 'warning', message: t.previewExpired });
    }
  }, [currentResult, notify, t]);

  const handleDiscard = useCallback(() => {
    setCurrentResult(null);
    setPublicationPending(false);
    setPreviewMode('result');
  }, []);

  const handleReset = useCallback(() => {
    operationRef.current += 1;
    saveOpRef.current += 1;
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }
    clearUpload();
    setSelectedProductId(null);
    setSourceImageId(null);
    setCatalogPhoto(null);
    setSelectedThemeId(null);
    setCurrentResult(null);
    setPublicationPending(false);
    setPreviewMode('result');
    setGenerating(false);
    setSaving(false);
    setFileError('');
  }, [clearUpload]);

  const selectedTheme = useMemo(
    () => themes.find((item) => item.id === selectedThemeId) ?? null,
    [themes, selectedThemeId],
  );

  const missingStepHint = generating
    ? t.durationHint
    : !hasSource && !selectedThemeId
      ? t.needImageAndTheme
      : !hasSource
        ? t.needImage
        : !selectedThemeId
          ? t.needTheme
          : t.durationHint;

  return {
    t,
    forbidden,
    selectedProduct,
    selectedProductId,
    gallery,
    gallerySource,
    uploadedFile,
    uploadedPreviewUrl,
    useUploadedSource,
    activeSourceUrl,
    hasSource,
    fileError,
    themes,
    themesLoading,
    themesError: themesError ? sceneErrorMessage(themesError, 'themes', english) : null,
    selectedThemeId,
    selectedTheme,
    setSelectedThemeId,
    reloadThemes,
    generating,
    saving,
    throttleRemaining,
    canGenerate,
    missingStepHint,
    currentResult,
    previewMode,
    setPreviewMode,
    publicationPending,
    pickFile,
    pickCatalogPhoto,
    selectGalleryImage,
    selectUploadedSource,
    clearSourcePhoto,
    handleGenerate,
    handleSave,
    handleDownload,
    handleDiscard,
    handleReset,
  };
}

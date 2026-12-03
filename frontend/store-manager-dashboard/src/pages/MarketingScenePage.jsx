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
  Image as ImageIcon,
  Trash2,
  Loader2,
  Search,
  AlertCircle,
  Save,
  X as XIcon,
  Check,
} from 'lucide-react';
import {
  fetchSceneThemes,
  generateMarketingScene,
  saveMarketingScene,
  SceneApiError,
} from '../api/sceneMarketingApi.js';
import { resolveImageUrl } from '../utils/imageUrl.js';
import ThemeStrip from '../components/scene/ThemeStrip.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { useStoreManager, useStoreResource } from '../context/StoreManagerContext.jsx';
import styles from './MarketingScenePage.module.css';

// ── Constants ─────────────────────────────────────────────────────────
const MAX_IMAGE_BYTES = 10 * 1024 * 1024; // 10 MB (integration §2.4)
const ACCEPTED_MIMES = ['image/jpeg', 'image/png', 'image/webp'];
const ACCEPTED_EXT_RX = /\.(jpe?g|png|webp)$/i;
const SUBMIT_THROTTLE_MS = 5000; // 5-second client throttle (integration §7.6)

// Map error_code / status → user-facing Arabic copy. Wording is taken
// verbatim from the brief; never expose "budget" to the user.
function messageForError(err, context /* 'generate' | 'save' | 'themes' */) {
  if (!(err instanceof SceneApiError)) {
    return 'حدث خطأ غير متوقع، يرجى المحاولة لاحقاً';
  }

  const { status, errorCode } = err;

  if (status === 401 || errorCode === 'unauthenticated') {
    return 'الجلسة منتهية، يرجى تسجيل الدخول';
  }

  if (status === 403) {
    if (context === 'save' || errorCode === 'forbidden_owner') {
      return 'لا يمكنك حفظ مشهد أنشأه مدير آخر';
    }
    return 'ليست لديك الصلاحية';
  }

  if (status === 404 || errorCode === 'scene_not_found') {
    return 'تم حذف المشهد، يرجى توليد مشهد جديد';
  }

  if (errorCode === 'scene.theme_unknown') {
    return 'النمط المختار غير معروف، يرجى اختيار نمط آخر';
  }

  if (
    errorCode === 'scene.image_format_invalid' ||
    errorCode === 'scene.image_too_large' ||
    status === 413
  ) {
    return 'الصورة غير صالحة. يجب أن تكون JPEG أو PNG أو WEBP وحجمها أقل من ١٠ ميغابايت';
  }

  if (errorCode === 'scene.busy' || errorCode === 'scene.budget_exceeded') {
    return 'الخدمة مشغولة الآن، يرجى إعادة المحاولة بعد لحظات';
  }

  if (errorCode === 'scene.rate_limited' || status === 429) {
    return 'يرجى الانتظار قبل توليد مشهد جديد';
  }

  if (status === 422 && err.errors && typeof err.errors === 'object') {
    const first = Object.values(err.errors).flat().find(Boolean);
    if (first) return String(first);
    return 'يوجد خطأ في البيانات المُرسلة';
  }

  if (status >= 500) {
    return 'حدث خطأ في الخدمة، يرجى المحاولة لاحقاً';
  }

  return 'حدث خطأ غير متوقع، يرجى المحاولة لاحقاً';
}

// Mock products use string ids ("p1"..."p10"). Extract the numeric portion
// so we can submit an integer product_id per integration §2.4.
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
function Toast({ kind, message, onDismiss }) {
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
        aria-label="إغلاق"
      >
        <XIcon size={14} />
      </button>
    </div>
  );
}

// ── Product picker ────────────────────────────────────────────────────
function ProductPicker({ products, productId, onChange }) {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const closeTimerRef = useRef(null);

  const cancelCloseTimer = () => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  };

  useEffect(() => () => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
    }
  }, []);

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
    <div
      className={styles.picker}
      onFocus={cancelCloseTimer}
      onBlur={(event) => {
        if (event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget)) return;
        cancelCloseTimer();
        closeTimerRef.current = window.setTimeout(() => {
          closeTimerRef.current = null;
          setOpen(false);
        }, 150);
      }}
    >
      <div className={styles.pickerInputWrap}>
        <Search size={16} className={styles.pickerSearchIcon} />
        <input
          type="search"
          className={styles.pickerInput}
          placeholder="ابحث عن منتج بالاسم أو الرقم..."
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onFocus={() => setOpen(true)}
          aria-label="ابحث عن منتج"
        />
      </div>
      {selected ? (
        <div className={styles.pickerSelected}>
          <span className={styles.pickerSelectedDot} aria-hidden="true" />
          <span className={styles.pickerSelectedName}>{selected.name}</span>
          <span className={styles.pickerSelectedId}>#{selected.id}</span>
          <button
            type="button"
            className={styles.pickerSelectedClear}
            onClick={() => onChange(null)}
            aria-label="إلغاء اختيار المنتج"
          >
            <XIcon size={14} />
          </button>
        </div>
      ) : null}
      {open ? (
        <div className={styles.pickerList} role="listbox">
          {filtered.length === 0 ? (
            <div className={styles.pickerEmpty}>لا توجد نتائج مطابقة</div>
          ) : (
            filtered.map((p) => (
              <button
                key={p.id}
                type="button"
                className={`${styles.pickerOption} ${
                  p.id === productId ? styles.pickerOptionSelected : ''
                }`}
                onMouseDown={(e) => {
                  e.preventDefault();
                }}
                onClick={() => {
                  cancelCloseTimer();
                  onChange(p.id);
                  setOpen(false);
                }}
                role="option"
                aria-selected={p.id === productId}
              >
                <span className={styles.pickerOptionName}>{p.name}</span>
                <span className={styles.pickerOptionMeta}>
                  {p.category ? `${p.category} · ` : ''}#{p.id}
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
  const productsResource = useStoreResource('products');
  // Form state
  const [productId, setProductId] = useState(null);
  const [imageFile, setImageFile] = useState(null);
  const [imagePreview, setImagePreview] = useState(null);
  const [themes, setThemes] = useState([]);
  const [themesLoading, setThemesLoading] = useState(true);
  const [themesError, setThemesError] = useState(null);
  const [selectedThemeId, setSelectedThemeId] = useState(null);

  // Async state
  const [currentResult, setCurrentResult] = useState(null); // { id, image_url }
  const [submitting, setSubmitting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const [toast, setToast] = useState(null); // { kind, message } | null
  const [forbidden, setForbidden] = useState(false);

  // Refs
  const lastSubmitAt = useRef(0);
  const selectionVersionRef = useRef(0);
  const generateOperationRef = useRef(0);
  const saveOperationRef = useRef(0);
  const abortControllerRef = useRef(null);
  const uploadZoneRef = useRef(null);
  const fileInputRef = useRef(null);
  const blobUrlsRef = useRef(new Set());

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
    setCurrentResult(null);
    setSubmitting(false);
    setSaving(false);
    setError(null);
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
        setThemesError(messageForError(err, 'themes'));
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
        setError(
          'نوع الملف غير مدعوم. يرجى اختيار صورة JPEG أو PNG أو WEBP',
        );
        return;
      }
      if (file.size > MAX_IMAGE_BYTES) {
        setError(
          `الصورة كبيرة جداً (${formatBytes(file.size)}). الحد الأقصى ١٠ ميغابايت`,
        );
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
    [imagePreview, trackBlobUrl],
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

  // ── Submit handlers ────────────────────────────────────────────────
  const canSubmit =
    !!imageFile && !!selectedThemeId && !!productId && !submitting;

  const handleGenerate = async () => {
    if (!canSubmit) {
      if (!productId) {
        setError('يرجى اختيار منتج أولاً');
        return;
      }
      if (!imageFile) {
        setError('يرجى رفع صورة المنتج');
        return;
      }
      if (!selectedThemeId) {
        setError('يرجى اختيار نمط');
        return;
      }
      return;
    }

    // Throttle (integration §7.6 — 1 request / 5 seconds, client side).
    const now = Date.now();
    const elapsed = now - lastSubmitAt.current;
    if (elapsed < SUBMIT_THROTTLE_MS) {
      const wait = Math.ceil((SUBMIT_THROTTLE_MS - elapsed) / 1000);
      setError(`يرجى الانتظار ${wait} ثانية قبل المحاولة من جديد`);
      return;
    }
    lastSubmitAt.current = now;

    const numericId = numericProductId(productId);
    if (numericId == null) {
      setError('رقم المنتج غير صالح');
      return;
    }

    const selectionVersion = selectionVersionRef.current;
    const operation = ++generateOperationRef.current;
    setSubmitting(true);
    setError(null);
    setCurrentResult(null);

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
      const data = await generateMarketingScene(
        {
          imageFile,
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
      if (err instanceof SceneApiError && err.status === 403) {
        if (err.errorCode === 'forbidden_actor') setForbidden(true);
      }
      setError(messageForError(err, 'generate'));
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
    setSelectedThemeId(null);
    setError(null);
    lastSubmitAt.current = 0;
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
        message: 'تم حفظ المشهد في معرض المنتج',
      });
      resetAfterSave();
    } catch (err) {
      if (!ownsSave()) return;
      if (err && err.name === 'AbortError') return;
      setError(messageForError(err, 'save'));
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
    // KEEP: productId, imageFile, imagePreview — let user pick another theme
    // without re-uploading.
  };

  // ── Render guards ──────────────────────────────────────────────────
  if (forbidden) {
    return (
      <div className={styles.page}>
        <div className={styles.forbidden} role="alert">
          <AlertCircle size={28} />
          <h2 className={styles.forbiddenTitle}>ليست لديك الصلاحية</h2>
          <p className={styles.forbiddenSub}>
            هذه الصفحة متاحة لمدراء المتاجر والمشرفين فقط.
          </p>
        </div>
      </div>
    );
  }

  // ── Main render ────────────────────────────────────────────────────
  const previewSrc = currentResult
    ? resolveImageUrl(currentResult.image_url)
    : null;

  return (
    <div className={styles.page}>
      {toast ? (
        <div className={styles.toastWrap}>
          <Toast
            kind={toast.kind}
            message={toast.message}
            onDismiss={() => setToast(null)}
          />
        </div>
      ) : null}

      <header className={styles.hero}>
        <div className={styles.heroIcon} aria-hidden="true">
          <Sparkles size={22} strokeWidth={1.8} />
        </div>
        <div>
          <h1 className={styles.heroTitle}>مولّد المشهد التسويقي</h1>
          <p className={styles.heroSub}>
            ادمج صورة المنتج المعزولة عن الخلفية مع أحد الأنماط السبعة لإنتاج
            صور تسويقية احترافية.
          </p>
        </div>
      </header>

      <section className={styles.card}>
        <div className={styles.stepHeader}>
          <span className={styles.stepNumber}>١</span>
          <h2 className={styles.stepTitle}>اختر المنتج</h2>
        </div>
        <ProductPicker
          products={productsResource.data?.products ?? []}
          productId={productId}
          onChange={handleProductChange}
        />
        {productsResource.error ? <p className={styles.errorBanner} role="alert">تعذّر تحميل المنتجات المسموح بإدارتها.</p> : null}
        {productsResource.isLoading ? <p role="status">جاري تحميل المنتجات...</p> : null}
      </section>

      <section className={styles.card}>
        <div className={styles.stepHeader}>
          <span className={styles.stepNumber}>٢</span>
          <h2 className={styles.stepTitle}>ارفع صورة بخلفية موحدة</h2>
        </div>

        <div
          ref={uploadZoneRef}
          tabIndex={0}
          role="button"
          aria-label="منطقة رفع الصورة"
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
            <div className={styles.uploaderPreview}>
              <img
                src={imagePreview}
                alt="معاينة الصورة المرفوعة"
                className={styles.uploaderPreviewImg}
              />
              <div className={styles.uploaderPreviewMeta}>
                <span className={styles.uploaderPreviewName}>
                  <ImageIcon size={14} />
                  <span>{imageFile ? imageFile.name : ''}</span>
                </span>
                <span className={styles.uploaderPreviewSize}>
                  {imageFile ? formatBytes(imageFile.size) : ''}
                </span>
                <button
                  type="button"
                  className={styles.uploaderPreviewRemove}
                  onClick={(e) => {
                    e.stopPropagation();
                    clearImageState();
                  }}
                  aria-label="إزالة الصورة"
                >
                  <Trash2 size={14} />
                  إزالة
                </button>
              </div>
            </div>
          ) : (
            <div className={styles.uploaderEmpty}>
              <UploadCloud size={32} className={styles.uploaderIcon} />
              <span className={styles.uploaderHint}>
                اسحب وأفلِت الصورة هنا أو اضغط للاختيار
              </span>
              <span className={styles.uploaderSub}>
                JPEG / PNG / WEBP — حتى ١٠ ميغابايت
              </span>
            </div>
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

      <section className={styles.card}>
        <div className={styles.stepHeader}>
          <span className={styles.stepNumber}>٣</span>
          <h2 className={styles.stepTitle}>اختر نمطاً</h2>
        </div>
        <ThemeStrip
          themes={themes}
          loading={themesLoading}
          error={themesError}
          selectedThemeId={selectedThemeId}
          onSelect={setSelectedThemeId}
          onRetry={() => {
            const controller = new AbortController();
            loadThemes(controller.signal);
          }}
        />
      </section>

      {error ? (
        <div className={styles.errorBanner} role="alert">
          <AlertCircle size={18} />
          <span>{error}</span>
        </div>
      ) : null}

      <div className={styles.actionsBar}>
        <button
          type="button"
          className={styles.primaryButton}
          onClick={handleGenerate}
          disabled={!canSubmit}
          aria-busy={submitting}
        >
          {submitting ? (
            <>
              <Loader2 size={16} className={styles.spinIcon} />
              جاري التوليد...
            </>
          ) : (
            <>
              <Sparkles size={16} />
              توليد المشهد
            </>
          )}
        </button>
        <span className={styles.hintText}>
          قد تستغرق العملية بين ٥ و ١٥ ثانية
        </span>
      </div>

      <section className={styles.previewSection}>
        <div className={styles.stepHeader}>
          <span className={styles.stepNumber}>
            <Sparkles size={14} />
          </span>
          <h2 className={styles.stepTitle}>المعاينة</h2>
        </div>

        <div className={styles.previewBox}>
          {submitting ? (
            <div className={styles.previewLoading} aria-live="polite">
              <Loader2 size={28} className={styles.spinIcon} />
              <span>جاري إنشاء المشهد...</span>
            </div>
          ) : previewSrc ? (
            <img
              src={previewSrc}
              alt="المشهد التسويقي المُولَّد"
              className={styles.previewImg}
            />
          ) : (
            <div className={styles.previewEmpty}>
              <ImageIcon size={28} />
              <span>سيظهر المشهد المُولَّد هنا</span>
            </div>
          )}
        </div>

        {currentResult ? (
          <div className={styles.previewActions}>
            <button
              type="button"
              className={styles.saveButton}
              onClick={handleSave}
              disabled={saving}
              aria-busy={saving}
            >
              {saving ? (
                <>
                  <Loader2 size={16} className={styles.spinIcon} />
                  جاري الحفظ...
                </>
              ) : (
                <>
                  <Save size={16} />
                  حفظ في معرض المنتج
                </>
              )}
            </button>
            <button
              type="button"
              className={styles.discardButton}
              onClick={handleDiscard}
              disabled={saving}
            >
              <XIcon size={16} />
              تجاهل والمحاولة بنمط آخر
            </button>
          </div>
        ) : null}
      </section>
    </div>
  );
}

function RequestMarketingScenePage() {
  const { request } = useStoreManager();
  const requestsResource = useStoreResource('productRequests');
  const requests = requestsResource.data?.requests ?? [];
  const attachableRequests = requests.filter((item) => item.status === 'pending' && item.proposal?.image);
  const [requestId, setRequestId] = useState('');
  const [themes, setThemes] = useState([]);
  const [themesLoading, setThemesLoading] = useState(true);
  const [themesError, setThemesError] = useState('');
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
    setThemesError('');
    fetchSceneThemes({ signal })
      .then((data) => {
        if (!signal?.aborted) setThemes(Array.isArray(data.themes) ? data.themes : []);
      })
      .catch((loadError) => {
        if (!signal?.aborted && loadError?.name !== 'AbortError') setThemesError('تعذّر تحميل الأنماط. أعد المحاولة.');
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
        setError(generationError?.status === 422
          ? 'أرفق صورة منتج مع الطلب قبل توليد المشهد.'
          : 'تعذّر توليد المشهد. تحقق من الاتصال ثم حاول مجددًا.');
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

  return (
    <div className={styles.page}>
      <header className={styles.hero}>
        <div className={styles.heroIcon} aria-hidden="true"><Sparkles size={22} strokeWidth={1.8} /></div>
        <div>
          <h1 className={styles.heroTitle}>إرفاق مشهد تسويقي بطلب المنتج</h1>
          <p className={styles.heroSub}>اختر طلب إضافة أو تعديل صورة، أنشئ معاينة، ثم أرسلها للمراجعة. لا يظهر المشهد للزبائن قبل اعتماده.</p>
        </div>
      </header>

      <section className={styles.card}>
        <div className={styles.stepHeader}><span className={styles.stepNumber}>١</span><h2 className={styles.stepTitle}>اختر طلباً وصورة</h2></div>
        <label className={styles.requestSelectLabel} htmlFor="marketing-scene-request">طلب المنتج</label>
        <select id="marketing-scene-request" className={styles.requestSelect} value={requestId} onChange={(event) => selectRequest(event.target.value)}>
          <option value="">اختر طلباً بانتظار المراجعة</option>
          {attachableRequests.map((item) => <option key={item.id} value={item.id}>{item.number} · {item.proposal?.name || item.product?.name || 'بطاقة صنف'}</option>)}
        </select>
        {requestsResource.error ? <p className={styles.errorBanner} role="alert">تعذّر تحميل طلبات الفرع.</p> : null}
        {requestsResource.isLoading ? <p role="status">جاري تحميل الطلبات...</p> : null}
        {!requestsResource.isLoading && attachableRequests.length === 0 ? <p className={styles.requestNote}>لا توجد طلبات معلّقة لها صورة. أرسل طلب إضافة أو طلب تعديل صورة أولاً.</p> : null}
        {sourceImage ? <img className={styles.requestSourceImage} src={sourceImage} alt="صورة المنتج المرفقة بالطلب" /> : null}
        {selectedRequest && !sourceImage ? <p className={styles.requestNote}>أرفق صورة مع طلب المنتج كي تتمكن من توليد المشهد.</p> : null}
      </section>

      <section className={styles.card}>
        <div className={styles.stepHeader}><span className={styles.stepNumber}>٢</span><h2 className={styles.stepTitle}>اختر نمط المشهد</h2></div>
        <ThemeStrip themes={themes} loading={themesLoading} error={themesError} selectedThemeId={selectedThemeId} onSelect={setSelectedThemeId} onRetry={() => loadThemes(new AbortController().signal)} />
      </section>

      {selectedPreview ? (
        <section className={styles.previewSection} aria-label="معاينة المشهد التسويقي">
          <div className={styles.stepHeader}><span className={styles.stepNumber}>٣</span><h2 className={styles.stepTitle}>المعاينة</h2></div>
          <div className={styles.previewBox}><img src={selectedPreview} alt="معاينة المشهد التسويقي" className={styles.previewImg} /></div>
          <p className={styles.requestNote}>المشهد مرفق بالطلب وينتظر قرار المراجع المركزي.</p>
        </section>
      ) : null}
      {error ? <div className={styles.errorBanner} role="alert"><AlertCircle size={18} /><span>{error}</span></div> : null}
      <div className={styles.actionsBar}>
        <button type="button" className={styles.primaryButton} disabled={!selectedRequest || !selectedThemeId || submitting} onClick={generateForRequest}>
          {submitting ? <><Loader2 size={17} className={styles.spinIcon} />جاري التوليد...</> : <><Sparkles size={17} />توليد المشهد وإرفاقه بالطلب</>}
        </button>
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

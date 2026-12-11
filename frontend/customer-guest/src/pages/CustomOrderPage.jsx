import { customerFetch } from '../api/customerAuth.js';
import { lazy, Suspense, useState, useRef, useEffect } from 'react';
import { Paperclip, AlertCircle, CheckCircle, Sparkles } from 'lucide-react';
import { useApi } from '../context/apiContext.js';
import { SectionHeader } from '../components/SectionHeader.jsx';
import { InputField } from '../components/InputField.jsx';
import { Button } from '../components/Button.jsx';
import { resolveImageUrl } from '../utils/imageUrl.js';
import { useAuthPreferences } from '../../../shared/authPreferencesContext.js';
import { readVariant, useLocationSearch } from '../../../shared/specialRequestsPrototype/prototypeUrl.js';
import styles from './CustomOrderPage.module.css';

// PROTOTYPE ONLY (#244): `?variant=C` swaps in the approved request prototype in a
// dev build. Without the param (or with round 1's A or B) the page below renders as before.
const PROTOTYPE_VARIANTS = ['C'];
const CustomOrderPrototype = import.meta.env.DEV
  ? lazy(() => import('./wholesalePrototype/CustomOrderPrototype.jsx'))
  : null;

const SCENE_KEYS = [
  'damascene.scene.referenceImageUrl',
  'damascene.scene.referenceImageId',
  'damascene.scene.referenceImagePrompt',
];

const clearSceneKeys = () => {
  SCENE_KEYS.forEach((k) => {
    try { sessionStorage.removeItem(k); } catch { /* ignore */ }
  });
};

// Must match StoreSpecialOrderRequest: jpg, png or webp, at most 10 MB.
const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const PHOTO_MAX_BYTES = 10 * 1024 * 1024;

// Arabic first, English when the customer chose it; 0-9 digits in both (#57).
const COPY = {
  ar: {
    title: 'طلب مخصص',
    subtitle: 'صمّم قطعتك الفنية الخاصة',
    intro: 'هل تريد قطعة فنية بمواصفات خاصة؟ أخبرنا بتفاصيل حلمك وسنعمل مع حرفيينا لتحويله إلى حقيقة.',
    required: 'مطلوب',
    fillRequired: 'يرجى تعبئة الحقول المطلوبة',
    photoError: 'لم تُقبل الصورة المرجعية: يجب أن تكون بصيغة JPG أو PNG أو WEBP وبحجم لا يتجاوز 10 ميغابايت',
    reviewFields: 'يرجى مراجعة الحقول المطلوبة',
    sendError: 'حدث خطأ في إرسال الطلب',
    sendFailed: 'فشل في إرسال الطلب. يرجى المحاولة مجددًا.',
    success: (id) => `تم إنشاء طلبك بنجاح! رقم الطلب: ${id}`,
    category: 'نوع المنتج',
    categoryPlaceholder: 'اختر نوع المنتج',
    dimensions: 'الأبعاد التقريبية',
    dimensionsPlaceholder: 'مثلاً: 60×40 سم',
    budget: 'الميزانية التقريبية ($)',
    budgetPlaceholder: 'مثلاً: 500',
    budgetHint: 'أدخل المبلغ بالدولار الأمريكي',
    variants: 'الألوان والتفاصيل المفضلة',
    variantsPlaceholder: 'مثلاً: أزرق، ذهبي، تصاميم هندسية',
    description: 'وصف القطعة المطلوبة',
    descriptionPlaceholder: 'صف لنا بالتفصيل ما تريده: التصميم، الألوان، الاستخدام...',
    fromScene: 'تم استخدام الصورة من محرر المشاهد',
    chosen: (name) => `تم اختيار: ${name}`,
    upload: 'ارفع صورة مرجعية (اختياري)',
    photoLabel: 'صورة مرجعية',
    sending: 'جاري الإرسال...',
    send: 'إرسال الطلب',
  },
  en: {
    title: 'Custom Order',
    subtitle: 'Design your own piece',
    intro: 'Want a piece made to your own specifications? Tell us the details and we will work with our artisans to make it real.',
    required: 'Required',
    fillRequired: 'Fill in the required fields',
    photoError: 'The reference photo was not accepted: it must be JPG, PNG or WEBP and no larger than 10 MB',
    reviewFields: 'Check the required fields',
    sendError: 'The order could not be sent',
    sendFailed: 'The order could not be sent. Please try again.',
    success: (id) => `Your order was created. Order number: ${id}`,
    category: 'Product type',
    categoryPlaceholder: 'Choose a product type',
    dimensions: 'Approximate dimensions',
    dimensionsPlaceholder: 'For example: 60×40 cm',
    budget: 'Approximate budget ($)',
    budgetPlaceholder: 'For example: 500',
    budgetHint: 'Enter the amount in US dollars',
    variants: 'Preferred colors and details',
    variantsPlaceholder: 'For example: blue, gold, geometric patterns',
    description: 'Description of the piece',
    descriptionPlaceholder: 'Describe what you want in detail: design, colors, use...',
    fromScene: 'The photo from the scene editor is attached',
    chosen: (name) => `Chosen: ${name}`,
    upload: 'Upload a reference photo (optional)',
    photoLabel: 'Reference photo',
    sending: 'Sending...',
    send: 'Send Order',
  },
};

// The stored category stays Arabic; English shows a translated label.
const CATEGORIES = [
  ['فسيفساء / موزاييك', 'Mosaic'],
  ['خشب مطعّم بالصدف', 'Mother-of-pearl inlaid wood'],
  ['زجاج منفوخ', 'Blown glass'],
  ['بروكار حريري', 'Silk brocade'],
  ['نحاسيات', 'Copperware'],
  ['أخرى', 'Other'],
];

const deriveSceneFilename = (url) => {
  try {
    const path = new URL(url, 'http://x').pathname;
    const base = path.split('/').pop() || 'scene-reference';
    return base.includes('.') ? base : `${base}.jpg`;
  } catch {
    return 'scene-reference.jpg';
  }
};

export function CustomOrderPage() {
  const { preferences } = useAuthPreferences();
  const english = preferences.language === 'en';
  const t = english ? COPY.en : COPY.ar;
  const { baseUrl, endpoints } = useApi();
  const fileInputRef = useRef(null);
  const sceneHandoffRef = useRef(undefined);
  
  // Form state
  const [formData, setFormData] = useState({
    category: '',
    dimensions: '',
    budget: '',
    description: '',
    variants: '',
  });
  
  const [photoFile, setPhotoFile] = useState(null);
  const [fromSceneEditor, setFromSceneEditor] = useState(false);

  // UI state
  const [isLoading, setIsLoading] = useState(false);
  const [successMessage, setSuccessMessage] = useState('');
  const [errorMessage, setErrorMessage] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});

  useEffect(() => {
    let mounted = true;
    const controller = new AbortController();

    if (sceneHandoffRef.current === undefined) {
      const safeGet = (k) => {
        try { return sessionStorage.getItem(k); } catch { return null; }
      };
      const url = safeGet(SCENE_KEYS[0]);
      const id = safeGet(SCENE_KEYS[1]);
      sceneHandoffRef.current = url && id ? { url, id, prompt: safeGet(SCENE_KEYS[2]) ?? '' } : null;
      clearSceneKeys();
    }
    const handoff = sceneHandoffRef.current;

    if (!handoff) return () => {};

    (async () => {
      try {
        const resolved = resolveImageUrl(handoff.url);
        const res = await fetch(resolved, {
          signal: controller.signal,
          headers: { 'ngrok-skip-browser-warning': 'true' },
        });
        const ct = res.headers.get('content-type') || '';
        if (!res.ok || !ct.startsWith('image/')) return;
        const blob = await res.blob();
        if (!mounted) return;
        const file = new File([blob], deriveSceneFilename(handoff.url), {
          type: blob.type || 'image/jpeg',
        });
        setPhotoFile(file);
        setFromSceneEditor(true);
        if (handoff.prompt && handoff.prompt.trim()) {
          setFormData((prev) =>
            prev.description && prev.description.trim()
              ? prev
              : { ...prev, description: handoff.prompt }
          );
        }
      } catch { /* Users can still attach a reference image manually. */ }
    })();

    return () => {
      mounted = false;
      controller.abort();
    };
  }, []);

  const handleInputChange = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => ({
      ...prev,
      [name]: value,
    }));
    setFieldErrors((prev) => {
      if (!prev[name]) return prev;
      const next = { ...prev };
      delete next[name];
      return next;
    });
    // Clear messages when user starts editing
    setErrorMessage('');
    setSuccessMessage('');
  };

  const handleFileUpload = (e) => {
    const file = e.target.files?.[0];
    if (file) {
      setPhotoFile(file);
      setFromSceneEditor(false);
      setErrorMessage('');
    }
  };

  const handleUploadClick = () => {
    fileInputRef.current?.click();
  };

  const validateForm = () => {
    const next = {};
    if (!formData.category) next.category = t.required;
    if (!formData.budget.trim()) next.budget = t.required;
    if (!formData.description.trim()) next.description = t.required;
    if (Object.keys(next).length) {
      setFieldErrors(next);
      setErrorMessage(t.fillRequired);
      return false;
    }
    if (photoFile && (!PHOTO_TYPES.includes(photoFile.type) || photoFile.size > PHOTO_MAX_BYTES)) {
      setFieldErrors({});
      setErrorMessage(t.photoError);
      return false;
    }
    setFieldErrors({});
    return true;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    
    if (!validateForm()) {
      return;
    }

    setIsLoading(true);
    setErrorMessage('');
    setSuccessMessage('');

    try {
      // multipart/form-data so the reference image travels as a file; the
      // browser sets the Content-Type header with its boundary.
      const body = new FormData();
      body.append('category', formData.category);
      const variants = formData.variants || formData.dimensions;
      if (variants) body.append('variants', variants);
      body.append('budget', String(parseInt(formData.budget, 10)));
      body.append('description', formData.description);
      if (photoFile) body.append('photo', photoFile, photoFile.name);

      const response = await customerFetch(`${baseUrl}${endpoints.specialOrders}`, {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'ngrok-skip-browser-warning': 'true',
        },
        body,
      });

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        if (errorData.errors?.photo) throw new Error(t.photoError);
        throw new Error(response.status === 422 ? t.reviewFields : t.sendError);
      }

      const data = await response.json();
      
      // Success
      setSuccessMessage(t.success(data.data.special_order.id));
      
      // Reset form
      setFormData({
        category: '',
        dimensions: '',
        budget: '',
        description: '',
        variants: '',
      });
      setPhotoFile(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
      setFromSceneEditor(false);
      clearSceneKeys();

    } catch (error) {
      setErrorMessage(error.message || t.sendFailed);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className={styles.container} dir={english ? 'ltr' : 'rtl'} lang={english ? 'en' : 'ar'}>
      <SectionHeader title={t.title} subtitle={t.subtitle} />
      <div className={styles.card}>
        <p className={styles.intro}>{t.intro}</p>

        {/* Error Message */}
        {errorMessage && (
          <div className={`${styles.messageBox} ${styles.messageError}`} role="alert">
            <AlertCircle size={20} aria-hidden="true" />
            <span>{errorMessage}</span>
          </div>
        )}

        {/* Success Message */}
        {successMessage && (
          <div className={`${styles.messageBox} ${styles.messageSuccess}`}>
            <CheckCircle size={20} />
            <span>{successMessage}</span>
          </div>
        )}

        <form onSubmit={handleSubmit}>
          <InputField
            label={t.category}
            select
            options={CATEGORIES.map(([value, label]) => ({ value, label: english ? label : value }))}
            placeholder={t.categoryPlaceholder}
            name="category"
            value={formData.category}
            onChange={handleInputChange}
            disabled={isLoading}
            required
            error={fieldErrors.category}
          />

          <div className={styles.twoCol}>
            <InputField
              label={t.dimensions}
              placeholder={t.dimensionsPlaceholder}
              name="dimensions"
              value={formData.dimensions}
              onChange={handleInputChange}
              disabled={isLoading}
            />
            <InputField
              label={t.budget}
              placeholder={t.budgetPlaceholder}
              name="budget"
              value={formData.budget}
              onChange={handleInputChange}
              disabled={isLoading}
              required
              error={fieldErrors.budget}
              hint={t.budgetHint}
            />
          </div>

          <InputField
            label={t.variants}
            placeholder={t.variantsPlaceholder}
            name="variants"
            value={formData.variants}
            onChange={handleInputChange}
            disabled={isLoading}
          />

          <InputField
            label={t.description}
            textarea
            placeholder={t.descriptionPlaceholder}
            rows={5}
            name="description"
            value={formData.description}
            onChange={handleInputChange}
            disabled={isLoading}
            required
            error={fieldErrors.description}
          />

          {fromSceneEditor && photoFile && (
            <div className={styles.sceneNotice}>
              <Sparkles size={14} />
              <span>{t.fromScene}</span>
            </div>
          )}
          <div
            className={styles.uploadZone}
            onClick={handleUploadClick}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                handleUploadClick();
              }
            }}
          >
            <Paperclip size={28} className={styles.uploadIcon} />
            <span className={styles.uploadText}>
              {photoFile ? t.chosen(photoFile.name) : t.upload}
            </span>
          </div>
          <input
            ref={fileInputRef}
            type="file"
            accept={PHOTO_TYPES.join(',')}
            aria-label={t.photoLabel}
            onChange={handleFileUpload}
            style={{ display: 'none' }}
          />

          <Button
            variant="primary"
            full
            type="submit"
            disabled={isLoading}
          >
            {isLoading ? t.sending : t.send}
          </Button>
        </form>
      </div>
    </div>
  );
}

// PROTOTYPE ONLY (#244): picks the prototype or the page; remove with the switcher.
export default function CustomOrderRoute(props) {
  const variant = readVariant(useLocationSearch(), PROTOTYPE_VARIANTS);
  if (!variant || !CustomOrderPrototype) return <CustomOrderPage {...props} />;
  return (
    <Suspense fallback={null}>
      <CustomOrderPrototype variant={variant} {...props} />
    </Suspense>
  );
}

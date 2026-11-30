import { customerFetch } from '../api/customerAuth.js';
import { useState, useRef, useEffect } from 'react';
import { Paperclip, AlertCircle, CheckCircle, Sparkles } from 'lucide-react';
import { useApi } from '../context/apiContext.js';
import { SectionHeader } from '../components/SectionHeader.jsx';
import { InputField } from '../components/InputField.jsx';
import { Button } from '../components/Button.jsx';
import { resolveImageUrl } from '../utils/imageUrl.js';
import styles from './CustomOrderPage.module.css';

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

// Must match StoreSpecialOrderRequest: jpg, png or webp, at most 2 MB.
const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const PHOTO_MAX_BYTES = 2 * 1024 * 1024;
const PHOTO_ERROR = 'الصورة يجب أن تكون بصيغة JPG أو PNG أو WEBP وبحجم لا يتجاوز ٢ ميغابايت';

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
    if (!formData.category) next.category = 'مطلوب';
    if (!formData.budget.trim()) next.budget = 'مطلوب';
    if (!formData.description.trim()) next.description = 'مطلوب';
    if (Object.keys(next).length) {
      setFieldErrors(next);
      setErrorMessage('يرجى تعبئة الحقول المطلوبة');
      return false;
    }
    if (photoFile && (!PHOTO_TYPES.includes(photoFile.type) || photoFile.size > PHOTO_MAX_BYTES)) {
      setFieldErrors({});
      setErrorMessage(PHOTO_ERROR);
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
        if (errorData.errors?.photo) throw new Error(PHOTO_ERROR);
        throw new Error(
          response.status === 422 ? 'يرجى مراجعة الحقول المطلوبة' : 'حدث خطأ في إرسال الطلب'
        );
      }

      const data = await response.json();
      
      // Success
      setSuccessMessage(`تم إنشاء طلبك بنجاح! رقم الطلب: ${data.data.special_order.id}`);
      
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
      setErrorMessage(error.message || 'فشل في إرسال الطلب. يرجى المحاولة مجددًا.');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className={styles.container}>
      <SectionHeader title="طلب مخصص" subtitle="صمّم قطعتك الفنية الخاصة" />
      <div className={styles.card}>
        <p className={styles.intro}>
          هل تريد قطعة فنية بمواصفات خاصة؟ أخبرنا بتفاصيل حلمك وسنعمل مع حرفيينا لتحويله إلى حقيقة.
        </p>

        {/* Error Message */}
        {errorMessage && (
          <div className={`${styles.messageBox} ${styles.messageError}`}>
            <AlertCircle size={20} />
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
            label="نوع المنتج"
            select
            options={[
              'فسيفساء / موزاييك',
              'خشب مطعّم بالصدف',
              'زجاج منفوخ',
              'بروكار حريري',
              'نحاسيات',
              'أخرى',
            ]}
            placeholder="اختر نوع المنتج"
            name="category"
            value={formData.category}
            onChange={handleInputChange}
            disabled={isLoading}
            required
            error={fieldErrors.category}
          />

          <div className={styles.twoCol}>
            <InputField
              label="الأبعاد التقريبية"
              placeholder="مثلاً: ٦٠×٤٠ سم"
              name="dimensions"
              value={formData.dimensions}
              onChange={handleInputChange}
              disabled={isLoading}
            />
            <InputField
              label="الميزانية التقريبية ($)"
              placeholder="مثلاً: ٥٠٠"
              name="budget"
              value={formData.budget}
              onChange={handleInputChange}
              disabled={isLoading}
              required
              error={fieldErrors.budget}
              hint="أدخل المبلغ بالدولار الأمريكي"
            />
          </div>

          <InputField
            label="الألوان والتفاصيل المفضلة"
            placeholder="مثلاً: أزرق، ذهبي، تصاميم هندسية"
            name="variants"
            value={formData.variants}
            onChange={handleInputChange}
            disabled={isLoading}
          />

          <InputField
            label="وصف القطعة المطلوبة"
            textarea
            placeholder="صف لنا بالتفصيل ما تريده: التصميم، الألوان، الاستخدام..."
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
              <span>تم استخدام الصورة من محرر المشاهد</span>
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
              {photoFile ? `تم اختيار: ${photoFile.name}` : 'ارفع صورة مرجعية (اختياري)'}
            </span>
          </div>
          <input
            ref={fileInputRef}
            type="file"
            accept={PHOTO_TYPES.join(',')}
            aria-label="صورة مرجعية"
            onChange={handleFileUpload}
            style={{ display: 'none' }}
          />

          <Button
            variant="primary"
            full
            type="submit"
            disabled={isLoading}
          >
            {isLoading ? 'جاري الإرسال...' : 'إرسال الطلب'}
          </Button>
        </form>
      </div>
    </div>
  );
}

export default CustomOrderPage;

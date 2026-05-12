import { useState, useRef, useEffect } from 'react';
import { Paperclip, AlertCircle, CheckCircle, Sparkles } from 'lucide-react';
import { useApi } from '../context/ApiContext.jsx';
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
    try { sessionStorage.removeItem(k); } catch (_) { /* ignore */ }
  });
};

const deriveSceneFilename = (url) => {
  try {
    const path = new URL(url, 'http://x').pathname;
    const base = path.split('/').pop() || 'scene-reference';
    return base.includes('.') ? base : `${base}.jpg`;
  } catch (_) {
    return 'scene-reference.jpg';
  }
};

export function CustomOrderPage() {
  const { baseUrl, bearerToken, endpoints } = useApi();
  const fileInputRef = useRef(null);
  
  // Form state
  const [formData, setFormData] = useState({
    category: '',
    dimensions: '',
    budget: '',
    description: '',
    variants: '',
  });
  
  const [photoFile, setPhotoFile] = useState(null);
  const [photoFileName, setPhotoFileName] = useState('');
  const [fromSceneEditor, setFromSceneEditor] = useState(false);

  // UI state
  const [isLoading, setIsLoading] = useState(false);
  const [successMessage, setSuccessMessage] = useState('');
  const [errorMessage, setErrorMessage] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});

  useEffect(() => {
    let mounted = true;
    const controller = new AbortController();

    const safeGet = (k) => {
      try { return sessionStorage.getItem(k); } catch (_) { return null; }
    };
    const url = safeGet(SCENE_KEYS[0]);
    const id = safeGet(SCENE_KEYS[1]);
    const prompt = safeGet(SCENE_KEYS[2]) ?? '';

    if (!url || !id) {
      clearSceneKeys();
      return () => {};
    }

    (async () => {
      try {
        const resolved = resolveImageUrl(url);
        const res = await fetch(resolved, {
          signal: controller.signal,
          headers: { 'ngrok-skip-browser-warning': 'true' },
        });
        const ct = res.headers.get('content-type') || '';
        if (!res.ok || !ct.startsWith('image/')) {
          clearSceneKeys();
          return;
        }
        const blob = await res.blob();
        if (!mounted) return;
        const file = new File([blob], deriveSceneFilename(url), {
          type: blob.type || 'image/jpeg',
        });
        setPhotoFile(file);
        setPhotoFileName(file.name);
        setFromSceneEditor(true);
        if (prompt && prompt.trim()) {
          setFormData((prev) =>
            prev.description && prev.description.trim()
              ? prev
              : { ...prev, description: prompt }
          );
        }
        clearSceneKeys();
      } catch (_) {
        clearSceneKeys();
      }
    })();

    return () => {
      mounted = false;
      controller.abort();
      clearSceneKeys();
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
      setPhotoFileName(file.name);
      setFromSceneEditor(false);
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
      // Prepare the request body
      const requestBody = {
        category: formData.category,
        variants: formData.variants || formData.dimensions,
        budget: parseInt(formData.budget, 10),
        description: formData.description,
        photo: photoFileName || 'no-photo.jpg',
      };

      // Make the API call
      const response = await fetch(`${baseUrl}${endpoints.specialOrders}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${bearerToken}`,
          'ngrok-skip-browser-warning': 'true',
        },
        body: JSON.stringify(requestBody),
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.message || 'حدث خطأ في إرسال الطلب');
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
      setPhotoFileName('');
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

          {fromSceneEditor && photoFileName && (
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
              {photoFileName ? `تم اختيار: ${photoFileName}` : 'ارفع صورة مرجعية (اختياري)'}
            </span>
          </div>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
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

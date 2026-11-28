import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  Crown,
  ImagePlus,
  Maximize2,
  Sparkles,
} from 'lucide-react';
import styles from './MarketingSceneDraftPrototype.module.css';
import PrototypeImageLightbox from './PrototypeImageLightbox.jsx';
import {
  MAX_PRODUCT_IMAGES,
  activeImagesCount,
  imageDisplayLabel,
} from './productMultiImagesPrototypeData.js';

export default function MarketingSceneDraftPrototype({
  sourceImage,
  images = null,
  sourceImageId = null,
  onSourceImageIdChange = null,
  sceneImage,
  sampleScene,
  onSceneImageChange,
  onAddSceneToGallery,
  maxImages = MAX_PRODUCT_IMAGES,
  lang = 'ar',
}) {
  const isEn = lang === 'en';
  const [preview, setPreview] = useState(null);

  const galleryImages = useMemo(() => (Array.isArray(images) ? images : []), [images]);
  const isGalleryMode = Array.isArray(images);
  const isGalleryFull = activeImagesCount(galleryImages) >= maxImages;
  const sceneAdded = galleryImages.some((image) => image.url === sceneImage && image.reviewChange !== 'removed');

  const activeSourceObj = useMemo(() => {
    if (!isGalleryMode) return null;
    if (galleryImages.length === 0) return null;
    if (sourceImageId) {
      const matched = galleryImages.find((img) => img.id === sourceImageId);
      if (matched) return matched;
    }
    return galleryImages.find((img) => img.isPrimary) || galleryImages[0];
  }, [isGalleryMode, galleryImages, sourceImageId]);

  const resolvedSourceUrl = isGalleryMode ? (activeSourceObj?.url || '') : sourceImage;

  function generate() {
    if (resolvedSourceUrl) onSceneImageChange(sampleScene);
  }

  return (
    <>
      <section className={styles.scene} aria-labelledby="marketing-scene-title">
        <div className={styles.heading}>
          <div className={styles.headingIntro}>
            <span className={styles.headingIcon}><Sparkles size={18} aria-hidden="true" /></span>
            <div className={styles.headingCopy}>
              <div className={styles.titleLine}>
                <h3 id="marketing-scene-title">{isEn ? 'Marketing Scene' : 'مشهد تسويقي'}</h3>
                {sceneImage && <span className={styles.readyBadge}>{isEn ? 'Ready to preview' : 'جاهز للمعاينة'}</span>}
              </div>
              <p>{isEn
                ? 'Add the generated scene to the gallery, then choose the primary photo there.'
                : 'أضف المشهد إلى المعرض، ثم اختر الصورة الأساسية من هناك.'}</p>
            </div>
          </div>
          <button
            type="button"
            className={styles.generate}
            onClick={generate}
            disabled={!resolvedSourceUrl || isGalleryFull}
          >
            <Sparkles size={16} aria-hidden="true" />
            {sceneImage ? (isEn ? 'Regenerate' : 'إعادة التوليد') : (isEn ? 'Generate Scene' : 'توليد المشهد')}
          </button>
        </div>

        {isGalleryFull && (
          <div className={styles.fullAlert} role="alert">
            <AlertTriangle size={16} aria-hidden="true" />
            <div>
              <strong>{isEn ? `Gallery reached the 5-photo limit (${galleryImages.length}/${maxImages})` : `اكتمل الحد الأقصى للمعرض (${galleryImages.length}/${maxImages})`}</strong>
              <span>
                {isEn
                  ? 'Remove one photo above before generating or attaching a marketing scene.'
                  : 'احذف صورة واحدة على الأقل أعلاه قبل توليد أو إرفاق مشهد تسويقي جديد.'}
              </span>
            </div>
          </div>
        )}

        {isGalleryMode && galleryImages.length > 1 && onSourceImageIdChange && (
          <div className={styles.sourcePicker}>
            <span className={styles.sourcePickerLabel}>
              {isEn ? 'Source photo for scene generation (defaults to Primary):' : 'صورة المصدر لتوليد المشهد (الأساسية افتراضياً):'}
            </span>
            <div className={styles.sourceThumbs} role="group" aria-label={isEn ? 'Choose source photo for marketing scene' : 'اختيار صورة المصدر للمشهد التسويقي'}>
              {galleryImages.map((img, idx) => {
                const isSelected = activeSourceObj?.id === img.id;
                const label = imageDisplayLabel(img, idx, lang);
                return (
                  <button
                    key={img.id}
                    type="button"
                    aria-pressed={isSelected}
                    className={`${styles.sourceThumbBtn} ${isSelected ? styles.sourceThumbBtnActive : ''}`}
                    onClick={() => onSourceImageIdChange(img.id)}
                    title={label}
                  >
                    <img src={img.url} alt={label} />
                    {img.isPrimary && (
                      <span className={styles.sourceCrown} title={isEn ? 'Primary photo' : 'الصورة الأساسية'}>
                        <Crown size={10} aria-hidden="true" />
                      </span>
                    )}
                    <span className={styles.sourceIdx}>#{idx + 1}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {sceneImage && resolvedSourceUrl ? (
          <div className={styles.comparison} aria-label={isEn ? 'Compare product photo with proposed scene' : 'مقارنة صورة القطعة بالمشهد المقترح'} aria-live="polite">
            <figure className={styles.sourceFigure}>
              <button
                type="button"
                className={styles.imageFrame}
                onClick={() => setPreview({
                  src: resolvedSourceUrl,
                  alt: isEn ? 'Selected source product photo' : 'صورة القطعة المختارة كمصدر',
                  title: isEn ? 'Source Photo' : 'صورة المصدر',
                })}
                aria-label={isEn ? 'Zoom source photo' : 'تكبير صورة المصدر'}
                title={isEn ? 'View full-size photo' : 'عرض الصورة بالحجم الكامل'}
              >
                <img src={resolvedSourceUrl} alt={isEn ? 'Selected source product photo' : 'صورة القطعة المختارة كمصدر'} />
                <span className={styles.zoomHint}><Maximize2 size={14} aria-hidden="true" /></span>
              </button>
              <figcaption>
                <strong>{isEn ? 'Source Photo' : 'صورة المصدر'}</strong>
                <span>{activeSourceObj?.isPrimary ? (isEn ? 'Primary' : 'الأساسية') : (isEn ? 'Selected' : 'مختارة')}</span>
              </figcaption>
            </figure>
            {isEn
              ? <ArrowRight className={styles.arrow} size={20} aria-hidden="true" />
              : <ArrowLeft className={styles.arrow} size={20} aria-hidden="true" />}
            <figure className={styles.sceneFigure}>
              <button
                type="button"
                className={styles.imageFrame}
                onClick={() => setPreview({
                  src: sceneImage,
                  alt: isEn ? 'Proposed marketing scene preview' : 'معاينة المشهد التسويقي المقترح',
                  title: isEn ? 'Proposed Scene' : 'المشهد المقترح',
                })}
                aria-label={isEn ? 'Zoom proposed scene' : 'تكبير المشهد المقترح'}
                title={isEn ? 'View full-size photo' : 'عرض الصورة بالحجم الكامل'}
              >
                <img src={sceneImage} alt={isEn ? 'Proposed marketing scene preview' : 'معاينة المشهد التسويقي المقترح'} />
                <span className={styles.zoomHint}><Maximize2 size={14} aria-hidden="true" /></span>
              </button>
              <figcaption>
                <strong>{isEn ? 'Proposed Scene' : 'المشهد المقترح'}</strong>
                <span className={styles.resultBadge}><Check size={13} aria-hidden="true" /> {isEn ? 'Ready to attach' : 'جاهز للإرفاق'}</span>
              </figcaption>
            </figure>
          </div>
        ) : (
          <div className={`${styles.sourceState} ${resolvedSourceUrl ? styles.sourceReady : ''}`} role="status">
            <span className={styles.sourceStateIcon}>
              {resolvedSourceUrl ? <Check size={17} aria-hidden="true" /> : <ImagePlus size={19} aria-hidden="true" />}
            </span>
            <div>
              <strong>
                {resolvedSourceUrl
                  ? (isEn ? 'Source photo ready for scene generation' : 'صورة المصدر جاهزة لتوليد المشهد')
                  : (isEn ? 'Waiting for product photo' : 'بانتظار صورة الصنف')}
              </strong>
              <span>
                {resolvedSourceUrl
                  ? (activeSourceObj?.isPrimary
                    ? (isEn ? 'Will generate from the Primary photo (or pick another above).' : 'سيُنشأ المشهد من الصورة الأساسية تلقائياً (أو اختر صورة أخرى أعلاه).')
                    : (isEn ? 'Will generate from your selected source photo.' : 'سيُنشأ المشهد من الصورة المختارة كمصدر.'))
                  : (isEn ? 'Upload at least 1 product photo to enable scene generation.' : 'ارفع صورة واحدة على الأقل لتفعيل توليد المشهد.')}
              </span>
            </div>
          </div>
        )}

        {sceneImage && (
          <button type="button" className={styles.generate}
            onClick={onAddSceneToGallery} disabled={sceneAdded || isGalleryFull}>
            {sceneAdded ? <Check size={16} aria-hidden="true" /> : <ImagePlus size={16} aria-hidden="true" />}
            {sceneAdded ? (isEn ? 'Added to gallery' : 'مضافة إلى المعرض') : (isEn ? 'Add to gallery' : 'إضافة إلى المعرض')}
          </button>
        )}
      </section>
      {preview && (
        <PrototypeImageLightbox
          lang={lang}
          src={preview.src}
          alt={preview.alt}
          title={isEn ? `Zoomed preview: ${preview.title}` : `معاينة مكبّرة: ${preview.title}`}
          onClose={() => setPreview(null)}
        />
      )}
    </>
  );
}

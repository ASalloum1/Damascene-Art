// «مشهد تسويقي» section for add and edit windows, ported from the approved #98 prototype
// (`prototype/product-multi-images` @ e13c4f18, MarketingSceneDraftPrototype.jsx).
// Generation is the owner's async call; adding to the gallery is an explicit click that never
// changes the primary photo, and the scene counts toward the 5-photo limit.
import { useId, useMemo, useState } from 'react';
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
import ImageLightbox from './ImageLightbox.jsx';
import { MAX_GALLERY_IMAGES, activeImagesCount, imageDisplayLabel } from './productGallery.mjs';
import './approvedRestockTheme.css';
import styles from './MarketingSceneSection.module.css';

/**
 * @param images the window's gallery images (draft, live or proposal); removed ones are ignored
 * @param sourceImageId selected source photo id; defaults to the primary
 * @param onSourceImageIdChange `(id) => void`; omit to hide the source picker
 * @param sceneImage generated scene preview URL, or '' before generation
 * @param generating true while the owner's generate request runs
 * @param error generation or attach error text
 * @param onGenerate `(sourceImage) => void`; `sourceImage` is the chosen gallery image
 *   (`{ id, url, file?, productImageId? }`) so the owner can send its file or saved id
 * @param onAddSceneToGallery `() => void`; append with `addSceneToImages` (or the scene route)
 * @param sceneAdded overrides detection (by URL) of whether the scene is already in the gallery
 * @param addLabel overrides the add button's text, e.g. «إكمال نشر المشهد» when an approved
 *   scene still awaits publication (ADR 0011) and the same action retries it
 */
export default function MarketingSceneSection({
  images = [],
  sourceImageId = null,
  onSourceImageIdChange = null,
  sceneImage = '',
  generating = false,
  error = '',
  onGenerate,
  onAddSceneToGallery,
  sceneAdded: sceneAddedOverride,
  maxImages = MAX_GALLERY_IMAGES,
  english = false,
  addLabel = '',
}) {
  const titleId = useId();
  const lang = english ? 'en' : 'ar';
  const [preview, setPreview] = useState(null);

  const galleryImages = useMemo(
    () => (Array.isArray(images) ? images.filter((image) => image.reviewChange !== 'removed') : []),
    [images],
  );
  const activeCount = activeImagesCount(galleryImages);
  const isGalleryFull = activeCount >= maxImages;
  const sceneAdded = sceneAddedOverride ?? galleryImages.some((image) => image.url === sceneImage);

  const activeSource = useMemo(() => {
    if (galleryImages.length === 0) return null;
    if (sourceImageId != null) {
      const matched = galleryImages.find((image) => image.id === sourceImageId);
      if (matched) return matched;
    }
    return galleryImages.find((image) => image.isPrimary) || galleryImages[0];
  }, [galleryImages, sourceImageId]);

  const sourceUrl = activeSource?.url || '';

  return (
    <>
      <section className={styles.scene} data-approved-theme="" dir={english ? 'ltr' : 'rtl'} lang={lang} aria-labelledby={titleId}>
        <div className={styles.heading}>
          <div className={styles.headingIntro}>
            <span className={styles.headingIcon}><Sparkles size={18} aria-hidden="true" /></span>
            <div className={styles.headingCopy}>
              <div className={styles.titleLine}>
                <h3 id={titleId}>{english ? 'Marketing Scene' : 'مشهد تسويقي'}</h3>
                {sceneImage ? <span className={styles.readyBadge}>{english ? 'Ready to preview' : 'جاهز للمعاينة'}</span> : null}
              </div>
              <p>{english
                ? 'Add the generated scene to the gallery, then choose the primary photo there.'
                : 'أضف المشهد إلى المعرض، ثم اختر الصورة الأساسية من هناك.'}</p>
            </div>
          </div>
          <button
            type="button"
            className={styles.generate}
            onClick={() => activeSource && onGenerate?.(activeSource)}
            disabled={!sourceUrl || isGalleryFull || generating}
            aria-busy={generating || undefined}
          >
            <Sparkles size={16} aria-hidden="true" />
            {generating
              ? (english ? 'Generating…' : 'جارٍ التوليد…')
              : sceneImage ? (english ? 'Regenerate' : 'إعادة التوليد') : (english ? 'Generate Scene' : 'توليد المشهد')}
          </button>
        </div>

        {isGalleryFull ? (
          <div className={styles.fullAlert} role="alert">
            <AlertTriangle size={16} aria-hidden="true" />
            <div>
              <strong>{english
                ? `Gallery reached the 5-photo limit (${activeCount}/${maxImages})`
                : `اكتمل الحد الأقصى للمعرض (${activeCount}/${maxImages})`}</strong>
              <span>{english
                ? 'Remove one photo above before generating or attaching a marketing scene.'
                : 'احذف صورة واحدة على الأقل أعلاه قبل توليد أو إرفاق مشهد تسويقي جديد.'}</span>
            </div>
          </div>
        ) : null}

        {galleryImages.length > 1 && onSourceImageIdChange ? (
          <div className={styles.sourcePicker}>
            <span className={styles.sourcePickerLabel}>
              {english ? 'Source photo for scene generation (defaults to Primary):' : 'صورة المصدر لتوليد المشهد (الأساسية افتراضياً):'}
            </span>
            <div className={styles.sourceThumbs} role="group" aria-label={english ? 'Choose source photo for marketing scene' : 'اختيار صورة المصدر للمشهد التسويقي'}>
              {galleryImages.map((image, index) => {
                const selected = activeSource?.id === image.id;
                const label = imageDisplayLabel(image, index, lang);
                return (
                  <button
                    key={image.id}
                    type="button"
                    aria-pressed={selected}
                    className={`${styles.sourceThumbBtn} ${selected ? styles.sourceThumbBtnActive : ''}`}
                    onClick={() => onSourceImageIdChange(image.id)}
                    title={label}
                  >
                    <img src={image.url} alt={label} />
                    {image.isPrimary ? (
                      <span className={styles.sourceCrown} title={english ? 'Primary photo' : 'الصورة الأساسية'}>
                        <Crown size={10} aria-hidden="true" />
                      </span>
                    ) : null}
                    <span className={styles.sourceIdx} dir="ltr">#{index + 1}</span>
                  </button>
                );
              })}
            </div>
          </div>
        ) : null}

        {sceneImage && sourceUrl ? (
          <div className={styles.comparison} aria-label={english ? 'Compare product photo with proposed scene' : 'مقارنة صورة القطعة بالمشهد المقترح'} aria-live="polite">
            <figure className={styles.sourceFigure}>
              <button
                type="button"
                className={styles.imageFrame}
                onClick={() => setPreview({
                  src: sourceUrl,
                  alt: english ? 'Selected source product photo' : 'صورة القطعة المختارة كمصدر',
                  title: english ? 'Source Photo' : 'صورة المصدر',
                })}
                aria-label={english ? 'Zoom source photo' : 'تكبير صورة المصدر'}
                title={english ? 'View full-size photo' : 'عرض الصورة بالحجم الكامل'}
              >
                <img src={sourceUrl} alt={english ? 'Selected source product photo' : 'صورة القطعة المختارة كمصدر'} />
                <span className={styles.zoomHint}><Maximize2 size={14} aria-hidden="true" /></span>
              </button>
              <figcaption>
                <strong>{english ? 'Source Photo' : 'صورة المصدر'}</strong>
                <span>{activeSource?.isPrimary ? (english ? 'Primary' : 'الأساسية') : (english ? 'Selected' : 'مختارة')}</span>
              </figcaption>
            </figure>
            {english
              ? <ArrowRight className={styles.arrow} size={20} aria-hidden="true" />
              : <ArrowLeft className={styles.arrow} size={20} aria-hidden="true" />}
            <figure className={styles.sceneFigure}>
              <button
                type="button"
                className={styles.imageFrame}
                onClick={() => setPreview({
                  src: sceneImage,
                  alt: english ? 'Proposed marketing scene preview' : 'معاينة المشهد التسويقي المقترح',
                  title: english ? 'Proposed Scene' : 'المشهد المقترح',
                })}
                aria-label={english ? 'Zoom proposed scene' : 'تكبير المشهد المقترح'}
                title={english ? 'View full-size photo' : 'عرض الصورة بالحجم الكامل'}
              >
                <img src={sceneImage} alt={english ? 'Proposed marketing scene preview' : 'معاينة المشهد التسويقي المقترح'} />
                <span className={styles.zoomHint}><Maximize2 size={14} aria-hidden="true" /></span>
              </button>
              <figcaption>
                <strong>{english ? 'Proposed Scene' : 'المشهد المقترح'}</strong>
                <span className={styles.resultBadge}><Check size={13} aria-hidden="true" /> {english ? 'Ready to attach' : 'جاهز للإرفاق'}</span>
              </figcaption>
            </figure>
          </div>
        ) : (
          <div className={`${styles.sourceState} ${sourceUrl ? styles.sourceReady : ''}`} role="status">
            <span className={styles.sourceStateIcon}>
              {sourceUrl ? <Check size={17} aria-hidden="true" /> : <ImagePlus size={19} aria-hidden="true" />}
            </span>
            <div>
              <strong>{sourceUrl
                ? (english ? 'Source photo ready for scene generation' : 'صورة المصدر جاهزة لتوليد المشهد')
                : (english ? 'Waiting for product photo' : 'بانتظار صورة الصنف')}</strong>
              <span>{sourceUrl
                ? (activeSource?.isPrimary
                  ? (english ? 'Will generate from the Primary photo (or pick another above).' : 'سيُنشأ المشهد من الصورة الأساسية تلقائياً (أو اختر صورة أخرى أعلاه).')
                  : (english ? 'Will generate from your selected source photo.' : 'سيُنشأ المشهد من الصورة المختارة كمصدر.'))
                : (english ? 'Upload at least 1 product photo to enable scene generation.' : 'ارفع صورة واحدة على الأقل لتفعيل توليد المشهد.')}</span>
            </div>
          </div>
        )}

        {error ? <p className={styles.errorNote} role="alert">{error}</p> : null}

        {sceneImage ? (
          <button
            type="button"
            className={styles.generate}
            onClick={() => onAddSceneToGallery?.()}
            disabled={sceneAdded || isGalleryFull || generating}
          >
            {sceneAdded ? <Check size={16} aria-hidden="true" /> : <ImagePlus size={16} aria-hidden="true" />}
            {sceneAdded ? (english ? 'Added to gallery' : 'مضافة إلى المعرض') : addLabel || (english ? 'Add to gallery' : 'إضافة إلى المعرض')}
          </button>
        ) : null}
      </section>
      {preview ? (
        <ImageLightbox
          english={english}
          src={preview.src}
          alt={preview.alt}
          title={english ? `Zoomed preview: ${preview.title}` : `معاينة مكبّرة: ${preview.title}`}
          onClose={() => setPreview(null)}
        />
      ) : null}
    </>
  );
}

import { useState } from 'react';
import { ArrowLeft, ArrowRight, Check, ImagePlus, Maximize2, Sparkles } from 'lucide-react';
import styles from './MarketingSceneDraftPrototype.module.css';
import PrototypeImageLightbox from './PrototypeImageLightbox.jsx';

export default function MarketingSceneDraftPrototype({
  sourceImage,
  sceneImage,
  sampleScene,
  includeScene,
  onSceneImageChange,
  onIncludeSceneChange,
  lang = 'ar',
}) {
  const isEn = lang === 'en';
  const [preview, setPreview] = useState(null);

  function generate() {
    onSceneImageChange(sampleScene);
    onIncludeSceneChange(true);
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
            <p>{isEn ? 'Optional AI preview from the product photo, attached after review.' : 'معاينة اختيارية من صورة الصنف، تُرفق بالطلب بعد مراجعتها.'}</p>
          </div>
        </div>
        <button type="button" className={styles.generate} onClick={generate} disabled={!sourceImage}>
          <Sparkles size={16} aria-hidden="true" />
          {sceneImage ? (isEn ? 'Regenerate' : 'إعادة التوليد') : (isEn ? 'Generate Scene' : 'توليد المشهد')}
        </button>
      </div>

      {sceneImage && sourceImage ? (
        <div className={styles.comparison} aria-label={isEn ? 'Compare product photo with proposed scene' : 'مقارنة صورة القطعة بالمشهد المقترح'} aria-live="polite">
          <figure className={styles.sourceFigure}>
            <button
              type="button"
              className={styles.imageFrame}
              onClick={() => setPreview({
                src: sourceImage,
                alt: isEn ? 'Original product photo' : 'صورة القطعة الأصلية',
                title: isEn ? 'Original Photo' : 'الصورة الأصلية',
              })}
              aria-label={isEn ? 'Zoom original photo' : 'تكبير الصورة الأصلية'}
              title={isEn ? 'View full-size photo' : 'عرض الصورة بالحجم الكامل'}
            >
              <img src={sourceImage} alt={isEn ? 'Original product photo' : 'صورة القطعة الأصلية'} />
              <span className={styles.zoomHint}><Maximize2 size={14} aria-hidden="true" /></span>
            </button>
            <figcaption>
              <strong>{isEn ? 'Original Photo' : 'الصورة الأصلية'}</strong>
              <span>{isEn ? 'Before scene generation' : 'قبل إنشاء المشهد'}</span>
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
        <div className={`${styles.sourceState} ${sourceImage ? styles.sourceReady : ''}`} role="status">
          <span className={styles.sourceStateIcon}>
            {sourceImage ? <Check size={17} aria-hidden="true" /> : <ImagePlus size={19} aria-hidden="true" />}
          </span>
          <div>
            <strong>{sourceImage ? (isEn ? 'Photo ready for preview' : 'الصورة جاهزة للمعاينة') : (isEn ? 'Waiting for product photo' : 'بانتظار صورة الصنف')}</strong>
            <span>{sourceImage ? (isEn ? 'Scene will be generated from the uploaded photo.' : 'سيُنشأ المشهد من الصورة المرفقة.') : (isEn ? 'Upload a clear photo of the item to enable scene generation.' : 'ارفع صورة واضحة للقطعة لتفعيل إنشاء المشهد.')}</span>
          </div>
        </div>
      )}

      {sceneImage && (
        <label className={`${styles.attach} ${includeScene ? styles.attachIncluded : ''}`}>
          <input type="checkbox" checked={includeScene} onChange={event => onIncludeSceneChange(event.target.checked)} />
          <span className={styles.attachCopy}>
            <strong>{isEn ? 'Attach scene to request' : 'إرفاق المشهد مع الطلب'}</strong>
            <small>{includeScene ? (isEn ? 'Will appear in the product gallery after approval.' : 'سيظهر في معرض الصنف بعد الاعتماد.') : (isEn ? 'Attach to include in the product gallery after approval.' : 'أرفقه ليظهر في معرض الصنف بعد الاعتماد.')}</small>
          </span>
          <span className={styles.attachStatus}>{includeScene ? (isEn ? 'Attached' : 'مرفق بالطلب') : (isEn ? 'Optional' : 'اختياري')}</span>
        </label>
      )}
    </section>
    {preview && <PrototypeImageLightbox lang={lang} src={preview.src} alt={preview.alt} title={isEn ? `Zoomed preview: ${preview.title}` : `معاينة مكبّرة: ${preview.title}`} onClose={() => setPreview(null)} />}
    </>
  );
}

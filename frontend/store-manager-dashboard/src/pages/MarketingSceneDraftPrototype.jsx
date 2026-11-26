import { useState } from 'react';
import { ArrowLeft, Check, ImagePlus, Maximize2, Sparkles } from 'lucide-react';
import styles from './MarketingSceneDraftPrototype.module.css';
import PrototypeImageLightbox from './PrototypeImageLightbox.jsx';

export default function MarketingSceneDraftPrototype({
  sourceImage,
  sceneImage,
  sampleScene,
  includeScene,
  onSceneImageChange,
  onIncludeSceneChange,
}) {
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
              <h3 id="marketing-scene-title">مشهد تسويقي</h3>
              {sceneImage && <span className={styles.readyBadge}>جاهز للمعاينة</span>}
            </div>
            <p>معاينة اختيارية من صورة الصنف، تُرفق بالطلب بعد مراجعتها.</p>
          </div>
        </div>
        <button type="button" className={styles.generate} onClick={generate} disabled={!sourceImage}>
          <Sparkles size={16} aria-hidden="true" />
          {sceneImage ? 'إعادة التوليد' : 'توليد المشهد'}
        </button>
      </div>

      {sceneImage && sourceImage ? (
        <div className={styles.comparison} aria-label="مقارنة صورة القطعة بالمشهد المقترح" aria-live="polite">
          <figure className={styles.sourceFigure}>
            <button type="button" className={styles.imageFrame} onClick={() => setPreview({ src: sourceImage, alt: 'صورة القطعة الأصلية', title: 'الصورة الأصلية' })} aria-label="تكبير الصورة الأصلية" title="عرض الصورة بالحجم الكامل">
              <img src={sourceImage} alt="صورة القطعة الأصلية" />
              <span className={styles.zoomHint}><Maximize2 size={14} aria-hidden="true" /></span>
            </button>
            <figcaption>
              <strong>الصورة الأصلية</strong>
              <span>قبل إنشاء المشهد</span>
            </figcaption>
          </figure>
          <ArrowLeft className={styles.arrow} size={20} aria-hidden="true" />
          <figure className={styles.sceneFigure}>
            <button type="button" className={styles.imageFrame} onClick={() => setPreview({ src: sceneImage, alt: 'معاينة المشهد التسويقي المقترح', title: 'المشهد المقترح' })} aria-label="تكبير المشهد المقترح" title="عرض الصورة بالحجم الكامل">
              <img src={sceneImage} alt="معاينة المشهد التسويقي المقترح" />
              <span className={styles.zoomHint}><Maximize2 size={14} aria-hidden="true" /></span>
            </button>
            <figcaption>
              <strong>المشهد المقترح</strong>
              <span className={styles.resultBadge}><Check size={13} aria-hidden="true" /> جاهز للإرفاق</span>
            </figcaption>
          </figure>
        </div>
      ) : (
        <div className={`${styles.sourceState} ${sourceImage ? styles.sourceReady : ''}`} role="status">
          <span className={styles.sourceStateIcon}>
            {sourceImage ? <Check size={17} aria-hidden="true" /> : <ImagePlus size={19} aria-hidden="true" />}
          </span>
          <div>
            <strong>{sourceImage ? 'الصورة جاهزة للمعاينة' : 'بانتظار صورة الصنف'}</strong>
            <span>{sourceImage ? 'سيُنشأ المشهد من الصورة المرفقة.' : 'ارفع صورة واضحة للقطعة لتفعيل إنشاء المشهد.'}</span>
          </div>
        </div>
      )}

      {sceneImage && (
        <label className={`${styles.attach} ${includeScene ? styles.attachIncluded : ''}`}>
          <input type="checkbox" checked={includeScene} onChange={event => onIncludeSceneChange(event.target.checked)} />
          <span className={styles.attachCopy}>
            <strong>إرفاق المشهد مع الطلب</strong>
            <small>{includeScene ? 'سيظهر في معرض الصنف بعد الاعتماد.' : 'أرفقه ليظهر في معرض الصنف بعد الاعتماد.'}</small>
          </span>
          <span className={styles.attachStatus}>{includeScene ? 'مرفق بالطلب' : 'اختياري'}</span>
        </label>
      )}
    </section>
    {preview && <PrototypeImageLightbox src={preview.src} alt={preview.alt} title={`معاينة مكبّرة: ${preview.title}`} onClose={() => setPreview(null)} />}
    </>
  );
}

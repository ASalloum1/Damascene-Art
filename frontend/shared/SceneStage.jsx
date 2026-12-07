// Result stage of the «توليد المشهد التسويقي» pages: the source photo beside the generated scene,
// ported from the comparison in the approved «مشهد تسويقي» section (#98 prototype @ e13c4f18,
// MarketingSceneSection.jsx). The page passes its own actions, notes and errors as children.
import { useId, useState } from 'react';
import { ArrowLeft, ArrowRight, ImageIcon, Loader2, Maximize2, Sparkles } from 'lucide-react';
import ImageLightbox from './ImageLightbox.jsx';
import styles from './SceneStage.module.css';

function StageFigure({ kind, src, alt, label, caption, zoomLabel, onZoom, placeholder, loading, loadingText }) {
  return (
    <figure className={`${styles.figure} ${kind === 'scene' ? styles.sceneFigure : styles.sourceFigure}`}>
      <div className={styles.frame} data-filled={src ? 'true' : undefined}>
        {loading ? (
          <div className={styles.frameState} aria-live="polite">
            <Loader2 size={24} className={styles.spin} aria-hidden="true" />
            <span>{loadingText}</span>
          </div>
        ) : src ? (
          <>
            <img src={src} alt={alt} />
            <button type="button" className={styles.zoom} onClick={onZoom} aria-label={zoomLabel} title={zoomLabel}>
              <Maximize2 size={14} aria-hidden="true" />
            </button>
          </>
        ) : (
          <div className={styles.frameState}>
            {kind === 'scene' ? <Sparkles size={22} aria-hidden="true" /> : <ImageIcon size={22} aria-hidden="true" />}
            <span>{placeholder}</span>
          </div>
        )}
      </div>
      <figcaption>
        <strong>{label}</strong>
        {caption ? <span>{caption}</span> : null}
      </figcaption>
    </figure>
  );
}

/**
 * @param title the stage heading (h2)
 * @param source `{ src, alt, caption }` or null before a photo is chosen
 * @param scene `{ src, alt, caption }` or null before a scene exists
 * @param loading true while the scene is generated
 * @param copy labels: sourceLabel, sceneLabel, sourceEmpty, sceneEmpty, loading, zoomSource, zoomScene
 * @param ariaLabel optional region name (the branch request page names its preview)
 */
export default function SceneStage({ title, source, scene, loading = false, copy, english = false, ariaLabel, children }) {
  const titleId = useId();
  const [preview, setPreview] = useState(null);
  const Arrow = english ? ArrowRight : ArrowLeft;

  return (
    <div className={styles.container}>
      <section className={styles.stage} aria-labelledby={ariaLabel ? undefined : titleId} aria-label={ariaLabel}>
        <h2 id={titleId} className={styles.title}>{title}</h2>
        <div className={styles.comparison}>
          <StageFigure
            kind="source"
            src={source?.src}
            alt={source?.alt}
            label={copy.sourceLabel}
            caption={source?.caption}
            zoomLabel={copy.zoomSource}
            onZoom={() => setPreview({ src: source.src, title: copy.sourceLabel })}
            placeholder={copy.sourceEmpty}
          />
          <Arrow className={styles.arrow} size={18} aria-hidden="true" />
          <StageFigure
            kind="scene"
            src={loading ? null : scene?.src}
            alt={scene?.alt}
            label={copy.sceneLabel}
            caption={loading ? null : scene?.caption}
            zoomLabel={copy.zoomScene}
            onZoom={() => setPreview({ src: scene.src, title: copy.sceneLabel })}
            placeholder={copy.sceneEmpty}
            loading={loading}
            loadingText={copy.loading}
          />
        </div>
        {children}
        {preview ? (
          <ImageLightbox
            english={english}
            src={preview.src}
            alt={preview.title}
            title={english ? `Zoomed preview: ${preview.title}` : `معاينة مكبّرة: ${preview.title}`}
            onClose={() => setPreview(null)}
          />
        ) : null}
      </section>
    </div>
  );
}

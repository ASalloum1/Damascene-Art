// PROTOTYPE ONLY (#252), scene editor variant B «خطوات متتالية»: one centred column of three
// numbered steps: the photo, the description, then the result as a before and after pair,
// with «توليداتي السابقة» (the approved strip, #231) under it. Real wiring: useSceneScreen,
// which wraps the same useSceneEditor hook as variant A; the photo picker, the description
// box, the generate button and the strip are A's own components.
import { ArrowLeft, ArrowRight, Check, Download, ImageIcon, Timer } from 'lucide-react';
import { SourceImagePicker } from '../../SceneEditor/components/SourceImagePicker.jsx';
import { PromptInput } from '../../SceneEditor/components/PromptInput.jsx';
import { GenerateButton } from '../../SceneEditor/components/GenerateButton.jsx';
import { HistoryStrip } from '../../SceneEditor/components/HistoryStrip.jsx';
import { resolveImageUrl } from '../../../utils/imageUrl.js';
import { ForcedStateRibbon } from '../shared/ForcedStateRibbon.jsx';
import { useSceneScreen } from './useSceneScreen.js';
import { downloadScene } from './sceneParts.js';
import { IdeaChips, SceneError } from './SceneOutcome.jsx';
import '../shared/surface.css';
import parts from '../shared/parts.module.css';
import styles from './SceneEditorB.module.css';

function Step({ index, title, done, extra, children }) {
  return (
    <section className={styles.step} aria-labelledby={`scene-b-step-${index}`}>
      <span className={`${styles.marker} ${done ? styles.markerDone : ''}`} aria-hidden="true">
        {done ? <Check size={16} strokeWidth={3} /> : index}
      </span>
      <div className={styles.stepBody}>
        <h2 id={`scene-b-step-${index}`} className={styles.stepTitle}>
          {title}
          {done ? <span className={parts.srOnly}> ({extra.stepDone})</span> : null}
        </h2>
        {children}
      </div>
    </section>
  );
}

export default function SceneEditorB(props) {
  const screen = useSceneScreen(props);
  const { english, theme, t, extra, forcedState, view } = screen;
  const resultUrl = view.result ? resolveImageUrl(view.result.image_url) || view.result.image_url : null;
  const hasSource = Boolean(view.source) || (screen.sourceType === 'upload' ? Boolean(screen.uploadFile) : screen.catalogProductId != null);

  return (
    <div className={`smart-surface ${styles.page}`} data-auth-theme={theme} dir={english ? 'ltr' : 'rtl'} lang={english ? 'en' : 'ar'}>
      <div className={styles.container}>
        <ForcedStateRibbon state={forcedState} english={english} />
        <button type="button" className={parts.back} onClick={() => props.onNavigate?.('home')}>
          {english ? <ArrowLeft size={16} aria-hidden="true" /> : <ArrowRight size={16} aria-hidden="true" />}
          <span>{t.back}</span>
        </button>
        <header className={styles.header}>
          <h1 className={styles.title}>{t.title}</h1>
          <p className={styles.subtitle}>{extra.subtitle}</p>
        </header>

        <Step index={1} title={extra.steps[0]} done={hasSource} extra={extra}>
          <SourceImagePicker
            sourceType={screen.sourceType}
            onSourceTypeChange={screen.handleSourceTypeChange}
            uploadFile={screen.uploadFile}
            onUploadFileChange={screen.setUploadFile}
            catalogProductId={screen.catalogProductId}
            onCatalogProductSelect={screen.setCatalogProductId}
            disabled={view.generating}
            t={t}
          />
        </Step>

        <Step index={2} title={extra.steps[1]} done={Boolean(view.result)} extra={extra}>
          <PromptInput value={screen.prompt} onChange={screen.setPrompt} disabled={view.generating} t={t} />
          <IdeaChips extra={extra} onPick={screen.setPrompt} disabled={view.generating} className={styles.ideas} />
          {view.error ? <SceneError message={view.error} code={view.errorCode} extra={extra} /> : null}
          <div className={styles.generate}>
            <GenerateButton
              onClick={screen.handleGenerate}
              disabled={!screen.canGenerate || Boolean(forcedState)}
              generating={view.generating}
              throttleRemaining={screen.throttleRemaining}
              t={t}
            />
          </div>
        </Step>

        <Step index={3} title={extra.steps[2]} done={false} extra={extra}>
          <div className={styles.pair} aria-label={t.preview} role="group">
            <figure className={styles.side}>
              <figcaption className={styles.sideLabel}>{extra.before}</figcaption>
              <div className={styles.frame}>
                {view.source ? <img src={view.source} alt={t.chosenImageAlt} /> : <ImageIcon size={36} aria-hidden="true" />}
              </div>
            </figure>
            <figure className={styles.side}>
              <figcaption className={styles.sideLabel}>{extra.after}</figcaption>
              <div className={`${styles.frame} ${view.generating ? parts.shimmer : ''}`} aria-busy={view.generating || undefined}>
                {resultUrl ? <img src={resultUrl} alt={t.resultAlt} /> : null}
                {!resultUrl && !view.generating ? <p className={styles.frameHint}>{extra.resultEmpty}</p> : null}
                {view.generating ? (
                  <p className={styles.frameStatus} role="status">
                    <strong>{t.resultLoading}</strong>
                    <span>{t.resultLoadingSub}</span>
                  </p>
                ) : null}
              </div>
            </figure>
          </div>
          {view.slow ? (
            <div className={`${parts.slow} ${styles.slow}`} role="status">
              <Timer size={18} aria-hidden="true" />
              <span>{extra.slow}</span>
            </div>
          ) : null}
          {resultUrl ? (
            <div className={styles.resultActions}>
              <button type="button" className={parts.primary} onClick={screen.handleUseForCustomOrder}>{extra.useForOrder}</button>
              <button type="button" className={parts.secondary} onClick={() => downloadScene(resultUrl, view.result.id)}>
                <Download size={16} aria-hidden="true" />
                {t.download}
              </button>
            </div>
          ) : null}
        </Step>

        <div className={styles.history}>
          {view.history.length ? (
            <HistoryStrip items={view.history} onRestore={screen.handleRestoreHistory} t={t} />
          ) : (
            <section className={styles.historyEmpty} aria-label={t.historyRegion}>
              <h2>{t.historyTitle}</h2>
              <p>{extra.historyEmpty}</p>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}

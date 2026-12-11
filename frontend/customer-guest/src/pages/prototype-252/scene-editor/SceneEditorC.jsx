// PROTOTYPE ONLY (#252), scene editor variant C «لوحة العمل»: a large canvas leads; the
// description sits under it like a message box with idea chips, and a side rail holds the
// photo source and «توليداتي السابقة» (the approved strip, #231). The canvas shows the
// chosen photo, then the scene being made over it, then the result with an original and
// result toggle. Real wiring: useSceneScreen (useSceneEditor, as variant A) and A's photo
// picker, description box and strip.
import { useState } from 'react';
import { ArrowLeft, ArrowRight, Download, ImagePlus, Sparkles, Timer } from 'lucide-react';
import { SourceImagePicker } from '../../SceneEditor/components/SourceImagePicker.jsx';
import { PromptInput } from '../../SceneEditor/components/PromptInput.jsx';
import { HistoryStrip } from '../../SceneEditor/components/HistoryStrip.jsx';
import { resolveImageUrl } from '../../../utils/imageUrl.js';
import { ForcedStateRibbon } from '../shared/ForcedStateRibbon.jsx';
import { useSceneScreen } from './useSceneScreen.js';
import { downloadScene } from './sceneParts.js';
import { IdeaChips, SceneError } from './SceneOutcome.jsx';
import '../shared/surface.css';
import parts from '../shared/parts.module.css';
import styles from './SceneEditorC.module.css';

export default function SceneEditorC(props) {
  const screen = useSceneScreen(props);
  const { english, theme, t, extra, forcedState, view } = screen;
  // Which image the canvas shows once there is a result: the scene, or the original photo.
  const [showOriginal, setShowOriginal] = useState(false);
  const resultUrl = view.result ? resolveImageUrl(view.result.image_url) || view.result.image_url : null;
  const showingResult = Boolean(resultUrl) && !showOriginal;
  const canvasImage = showingResult ? resultUrl : view.source;
  const buttonLabel = view.generating ? t.generating : screen.throttleRemaining > 0 ? t.wait(screen.throttleRemaining) : t.generate;

  return (
    <div className={`smart-surface ${styles.page}`} data-auth-theme={theme} dir={english ? 'ltr' : 'rtl'} lang={english ? 'en' : 'ar'}>
      <div className={styles.container}>
        <ForcedStateRibbon state={forcedState} english={english} />
        <div className={styles.head}>
          <button type="button" className={parts.back} onClick={() => props.onNavigate?.('home')}>
            {english ? <ArrowLeft size={16} aria-hidden="true" /> : <ArrowRight size={16} aria-hidden="true" />}
            <span>{t.back}</span>
          </button>
          <h1 className={styles.title}>{t.title}</h1>
          <p className={styles.subtitle}>{extra.subtitle}</p>
        </div>

        <div className={styles.workspace}>
          <section className={styles.stageColumn} aria-label={t.preview}>
            <div className={`${styles.canvas} ${styles.orderCanvas}`} aria-busy={view.generating || undefined}>
              {canvasImage ? (
                <img
                  className={`${styles.canvasImage} ${view.generating ? styles.canvasDim : ''}`}
                  src={canvasImage}
                  alt={showingResult ? t.resultAlt : t.chosenImageAlt}
                />
              ) : (
                <div className={styles.canvasEmpty}>
                  <ImagePlus size={40} aria-hidden="true" />
                  <strong>{extra.canvasEmptyTitle}</strong>
                  <span>{extra.canvasEmptyBody}</span>
                </div>
              )}

              {resultUrl && !view.generating ? (
                <div className={styles.toggle} role="group" aria-label={t.preview}>
                  <button type="button" aria-pressed={!showOriginal} onClick={() => setShowOriginal(false)}>{extra.result}</button>
                  <button type="button" aria-pressed={showOriginal} onClick={() => setShowOriginal(true)}>{extra.original}</button>
                </div>
              ) : null}

              {view.generating ? (
                <div className={styles.working} role="status">
                  <span className={styles.workingBar} aria-hidden="true" />
                  <strong>{t.resultLoading}</strong>
                  <span>{view.slow ? extra.slow : t.resultLoadingSub}</span>
                  {view.slow ? <Timer className={styles.workingIcon} size={18} aria-hidden="true" /> : null}
                </div>
              ) : null}

              {view.error && !view.generating ? (
                <div className={styles.canvasError}>
                  <SceneError message={view.error} code={view.errorCode} extra={extra} compact />
                </div>
              ) : null}

              {resultUrl && !view.generating ? (
                <div className={styles.canvasActions}>
                  <button type="button" className={parts.primary} onClick={screen.handleUseForCustomOrder}>{extra.useForOrder}</button>
                  <button type="button" className={styles.roundButton} onClick={() => downloadScene(resultUrl, view.result.id)} aria-label={t.download} title={t.download}>
                    <Download size={18} aria-hidden="true" />
                  </button>
                </div>
              ) : null}
            </div>

            <div className={`${styles.composer} ${styles.orderComposer}`}>
              <PromptInput value={screen.prompt} onChange={screen.setPrompt} disabled={view.generating} t={t} />
              <div className={styles.composerFoot}>
                <IdeaChips extra={extra} onPick={screen.setPrompt} disabled={view.generating} />
                <button
                  type="button"
                  className={`${parts.primary} ${styles.generate}`}
                  onClick={() => {
                    setShowOriginal(false);
                    screen.handleGenerate();
                  }}
                  disabled={!screen.canGenerate || Boolean(forcedState)}
                  aria-busy={view.generating || undefined}
                >
                  <Sparkles size={16} aria-hidden="true" />
                  {buttonLabel}
                </button>
              </div>
            </div>
          </section>

          <aside className={styles.rail} aria-label={t.controls}>
            <section className={`${styles.railSection} ${styles.orderSource}`} aria-labelledby="scene-c-source">
              <h2 id="scene-c-source" className={styles.railTitle}>{extra.sourcePanel}</h2>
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
            </section>
            <div className={`${styles.railSection} ${styles.orderHistory}`}>
              {view.history.length ? (
                <HistoryStrip
                  items={view.history}
                  onRestore={(item) => {
                    setShowOriginal(false);
                    screen.handleRestoreHistory(item);
                  }}
                  t={t}
                />
              ) : (
                <section aria-label={t.historyRegion}>
                  <h2 className={styles.railTitle}>{t.historyTitle}</h2>
                  <p className={styles.historyEmpty}>{extra.historyEmpty}</p>
                </section>
              )}
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
}

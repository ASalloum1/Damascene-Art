// PROTOTYPE ONLY (#252 round 2): the scene editor on base A, with C's image box. The photo
// controls live in the box: the customer's photo shows there, the generated scene replaces
// it in the same box with a «الأصل / النتيجة» toggle, and «تنزيل» and «استخدم في طلب مخصص»
// sit on the result. «من الكتالوج» opens a popup with search. The description starts at 2
// lines and grows. «توليداتي السابقة» (#231) keeps a note when there are none (owner, Q72).
// Real wiring: useSceneScreen (useSceneEditor, the hook the current page uses).
import { useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Download, ImageIcon, ImagePlus, Sparkles, Timer, Upload, X } from 'lucide-react';
import { PromptInput } from '../../SceneEditor/components/PromptInput.jsx';
import { HistoryStrip } from '../../SceneEditor/components/HistoryStrip.jsx';
import { resolveImageUrl } from '../../../utils/imageUrl.js';
import { ForcedStateRibbon } from '../shared/ForcedStateRibbon.jsx';
import { useSceneScreen } from './useSceneScreen.js';
import { downloadScene } from './sceneParts.js';
import { SceneError } from './SceneOutcome.jsx';
import { CatalogDialog } from './CatalogDialog.jsx';
import '../shared/surface.css';
import parts from '../shared/parts.module.css';
import styles from './SceneEditorRound2.module.css';

const ACCEPT_MIMES = 'image/jpeg,image/png,image/webp';

export default function SceneEditorRound2(props) {
  const screen = useSceneScreen(props);
  const { english, theme, t, extra, forcedState, view } = screen;
  const fileInputRef = useRef(null);
  const [catalogOpen, setCatalogOpen] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [showOriginal, setShowOriginal] = useState(false);

  // Which source each generated result came from, so «الأصل» never shows an unrelated photo.
  const [pending, setPending] = useState(null); // { source, before } from the generate click
  const [pair, setPair] = useState(null); // { resultId, source }
  if (pending && view.result && view.result !== pending.before) {
    setPair({ resultId: view.result.id, source: pending.source });
    setPending(null);
  } else if (pending && !view.generating && view.error) {
    setPending(null);
  }
  // The result shows until the customer picks another photo; a restored generation shows anew.
  const [shown, setShown] = useState({ result: null, source: null });
  if (view.result !== shown.result) setShown({ result: view.result, source: view.source });
  const resultVisible = Boolean(view.result) && shown.source === view.source;
  const canCompare = resultVisible && Boolean(view.source) && pair?.resultId === view.result.id && pair.source === view.source;
  const resultUrl = resultVisible ? resolveImageUrl(view.result.image_url) || view.result.image_url : null;
  const showingResult = Boolean(resultUrl) && !(canCompare && showOriginal);
  const boxImage = showingResult ? resultUrl : view.source;

  const pickFile = (file) => {
    if (!file) return;
    setShowOriginal(false);
    screen.handleSourceTypeChange('upload');
    screen.setUploadFile(file);
  };

  const pickProduct = (product) => {
    setShowOriginal(false);
    screen.handleSourceTypeChange('catalog');
    screen.setCatalogProductId(product.id, product);
    setCatalogOpen(false);
  };

  const clearPhoto = () => {
    if (screen.sourceType === 'catalog') screen.setCatalogProductId(null);
    else screen.setUploadFile(null);
  };

  const generate = () => {
    setShowOriginal(false);
    setPending({ source: view.source, before: view.result });
    screen.handleGenerate();
  };

  const buttonLabel = view.generating ? t.generating : screen.throttleRemaining > 0 ? t.wait(screen.throttleRemaining) : t.generate;
  const busy = view.generating || Boolean(forcedState);

  return (
    <div className={`smart-surface ${styles.page}`} data-auth-theme={theme} dir={english ? 'ltr' : 'rtl'} lang={english ? 'en' : 'ar'}>
      <div className={styles.container}>
        <ForcedStateRibbon state={forcedState} english={english} />
        <header className={styles.head}>
          <button type="button" className={parts.back} onClick={() => props.onNavigate?.('home')}>
            {english ? <ArrowLeft size={16} aria-hidden="true" /> : <ArrowRight size={16} aria-hidden="true" />}
            <span>{t.back}</span>
          </button>
          <h1 className={styles.title}>{t.title}</h1>
          <p className={styles.subtitle}>{t.subtitle}</p>
        </header>

        <section className={styles.studio} aria-label={t.preview}>
          <div
            className={`${styles.box} ${dragging ? styles.boxDragging : ''}`}
            aria-busy={view.generating || undefined}
            onDragOver={(event) => {
              if (busy) return;
              event.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(event) => {
              event.preventDefault();
              setDragging(false);
              if (!busy) pickFile(event.dataTransfer.files?.[0]);
            }}
          >
            {boxImage ? (
              <img
                className={`${styles.boxImage} ${view.generating ? styles.boxDim : ''}`}
                src={boxImage}
                alt={showingResult ? t.resultAlt : t.chosenImageAlt}
              />
            ) : (
              <div className={styles.empty}>
                <ImagePlus size={40} aria-hidden="true" />
                <strong>{dragging ? extra.dropHere : extra.canvasEmptyTitle}</strong>
                <span>{extra.canvasEmptyBody}</span>
                <div className={styles.emptyActions}>
                  <button type="button" className={parts.primary} onClick={() => fileInputRef.current?.click()} disabled={busy}>
                    <Upload size={16} aria-hidden="true" />
                    {t.uploadTab}
                  </button>
                  <button type="button" className={styles.ghost} onClick={() => setCatalogOpen(true)} disabled={busy}>
                    <ImageIcon size={16} aria-hidden="true" />
                    {t.catalogTab}
                  </button>
                </div>
                <span className={styles.hint}>{t.dropHint}</span>
              </div>
            )}

            {canCompare && !view.generating ? (
              <div className={styles.toggle} role="group" aria-label={extra.compare}>
                <button type="button" aria-pressed={!showOriginal} onClick={() => setShowOriginal(false)}>{extra.result}</button>
                <button type="button" aria-pressed={showOriginal} onClick={() => setShowOriginal(true)}>{extra.original}</button>
              </div>
            ) : null}

            {boxImage && !view.generating ? (
              <div className={styles.tools} role="group" aria-label={extra.photoTools}>
                <button type="button" onClick={() => fileInputRef.current?.click()} disabled={busy}>
                  <Upload size={15} aria-hidden="true" />
                  <span>{extra.uploadPhoto}</span>
                </button>
                <button type="button" onClick={() => setCatalogOpen(true)} disabled={busy}>
                  <ImageIcon size={15} aria-hidden="true" />
                  <span>{t.catalogTab}</span>
                </button>
                {view.source && !resultVisible ? (
                  <button type="button" className={styles.toolIcon} onClick={clearPhoto} disabled={busy} aria-label={t.removeImage} title={t.removeImage}>
                    <X size={16} aria-hidden="true" />
                  </button>
                ) : null}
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
              <div className={styles.boxError}>
                <SceneError message={view.error} code={view.errorCode} extra={extra} compact />
              </div>
            ) : null}

            {showingResult && !view.generating && !view.error ? (
              <div className={styles.actions}>
                <button type="button" className={parts.primary} onClick={screen.handleUseForCustomOrder}>{t.useForOrder}</button>
                <button type="button" className={styles.light} onClick={() => downloadScene(resultUrl, view.result.id)}>
                  <Download size={16} aria-hidden="true" />
                  {t.download}
                </button>
              </div>
            ) : null}

            <input
              ref={fileInputRef}
              type="file"
              accept={ACCEPT_MIMES}
              className={parts.srOnly}
              tabIndex={-1}
              aria-hidden="true"
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = '';
                pickFile(file);
              }}
            />
          </div>

          <div className={styles.composer}>
            <PromptInput value={screen.prompt} onChange={screen.setPrompt} disabled={view.generating} t={t} autoGrow />
            <button
              type="button"
              className={`${parts.primary} ${styles.generate}`}
              onClick={generate}
              disabled={!screen.canGenerate || Boolean(forcedState)}
              aria-busy={view.generating || undefined}
            >
              <Sparkles size={16} aria-hidden="true" />
              {buttonLabel}
            </button>
          </div>
        </section>

        <div className={styles.history}>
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
            <section aria-label={t.historyRegion} className={styles.historyEmptyCard}>
              <h2 className={styles.historyTitle}>{t.historyTitle}</h2>
              <p className={styles.historyEmpty}>{extra.historyEmpty}</p>
            </section>
          )}
        </div>
      </div>

      <CatalogDialog
        open={catalogOpen}
        onClose={() => setCatalogOpen(false)}
        onPick={pickProduct}
        selectedId={screen.catalogProductId}
        theme={theme}
        t={t}
        extra={extra}
      />
    </div>
  );
}

// PROTOTYPE ONLY (#252 round 6): variant D, the scene editor redesigned from scratch. A navy
// workbench under the navbar holds the product photo (click or drop to upload, or «اختيار من
// الكتالوج») beside «وصف المشهد», whose icon-only generate button sits inside the field. Below,
// a stage shows the scene: it develops over the product photo while generating, compares with
// the original, and carries its description, «تنزيل» and «استخدم في طلب مخصص» in its footer.
// «توليداتي السابقة» lists the last 3 scenes with the words that made them; opening one brings
// both back. Wiring: useSceneScreen (useSceneEditor, the hook the current page uses, plus ?state=).
import { useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Download, ImageIcon, ImagePlus, Loader2, Sparkles, Timer, X } from 'lucide-react';
import { resolveImageUrl } from '../../../utils/imageUrl.js';
import { ForcedStateRibbon } from '../shared/ForcedStateRibbon.jsx';
import { useSceneScreen } from './useSceneScreen.js';
import { downloadScene } from './sceneParts.js';
import { SceneError } from './SceneOutcome.jsx';
import { CatalogDialog } from './CatalogDialog.jsx';
import { SceneDescriptionField } from './SceneDescriptionField.jsx';
import '../shared/surface.css';
import styles from './SceneEditorD.module.css';

const ACCEPT_MIMES = 'image/jpeg,image/png,image/webp';

export default function SceneEditorD(props) {
  const screen = useSceneScreen(props);
  const { english, theme, t, extra, forcedState, view } = screen;
  const fileInputRef = useRef(null);
  const [catalogOpen, setCatalogOpen] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [showOriginal, setShowOriginal] = useState(false);
  // A photo picked while a scene is shown: the stage shows the new photo, ready to generate.
  const [freshPick, setFreshPick] = useState(false);
  const busy = view.generating || Boolean(forcedState);

  // Which photo each generated scene came from, so «الأصل» never shows an unrelated photo.
  const [pending, setPending] = useState(null); // { source, before } from the generate press
  const [pair, setPair] = useState(null); // { resultId, source }
  if (pending && view.result && view.result !== pending.before) {
    setPair({ resultId: view.result.id, source: pending.source });
    setPending(null);
  } else if (pending && !view.generating && view.error) {
    setPending(null);
  }
  const resultUrl = view.result?.image_url ? resolveImageUrl(view.result.image_url) || view.result.image_url : null;
  const canCompare = Boolean(resultUrl && view.source) && pair?.resultId === view.result.id && pair.source === view.source;
  const showingOriginal = canCompare && showOriginal;
  const productName = screen.sourceType === 'catalog' ? screen.catalogProduct?.name : null;

  const pickFile = (file) => {
    if (!file) return;
    setShowOriginal(false);
    setFreshPick(true);
    screen.handleSourceTypeChange('upload');
    screen.setUploadFile(file);
  };
  const pickProduct = (product) => {
    setShowOriginal(false);
    setFreshPick(true);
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
    setFreshPick(false);
    setPending({ source: view.source, before: view.result });
    screen.handleGenerate();
  };
  const restore = (item) => {
    setShowOriginal(false);
    setFreshPick(false);
    screen.handleRestoreHistory(item);
    if (item.prompt) screen.setPrompt(item.prompt);
  };
  const dropProps = {
    onDragOver: (event) => {
      if (busy) return;
      event.preventDefault();
      setDragging(true);
    },
    onDragLeave: () => setDragging(false),
    onDrop: (event) => {
      event.preventDefault();
      setDragging(false);
      if (!busy) pickFile(event.dataTransfer.files?.[0]);
    },
  };

  let stage;
  const showScene = Boolean(resultUrl) && !(freshPick && view.source);
  const quiet = !view.generating && !view.error && !showScene;
  if (view.generating) {
    stage = (
      <div className={styles.developing} role="status">
        {view.source ? (
          <div className={styles.developingFrame}>
            <img className={styles.developingPhoto} src={view.source} alt="" />
            <span className={styles.light} aria-hidden="true" />
          </div>
        ) : null}
        <div className={styles.progress}>
          <Loader2 size={18} className={styles.spin} aria-hidden="true" />
          <span>
            <strong>{t.resultLoading}</strong>
            <span>{view.slow ? extra.slow : t.resultLoadingSub}</span>
          </span>
          {view.slow ? <Timer size={18} aria-hidden="true" /> : null}
        </div>
      </div>
    );
  } else if (view.error) {
    stage = (
      <div className={styles.stageMessage}>
        {view.source ? <img className={styles.stageGhost} src={view.source} alt="" /> : null}
        <div className={styles.errorWrap}>
          <SceneError message={view.error} code={view.errorCode} extra={extra} />
        </div>
      </div>
    );
  } else if (showScene) {
    stage = (
      <>
        <img className={styles.scene} src={showingOriginal ? view.source : resultUrl} alt={showingOriginal ? t.chosenImageAlt : t.resultAlt} />
        {canCompare ? (
          <div className={styles.compare} role="group" aria-label={extra.compare}>
            <button type="button" aria-pressed={!showOriginal} onClick={() => setShowOriginal(false)}>{extra.result}</button>
            <button type="button" aria-pressed={showOriginal} onClick={() => setShowOriginal(true)}>{extra.original}</button>
          </div>
        ) : null}
      </>
    );
  } else if (view.source) {
    stage = (
      <div className={styles.stageMessage}>
        <img className={styles.stageProduct} src={view.source} alt={productName || t.chosenImageAlt} />
        <p className={styles.stageHint}>
          <Sparkles size={16} aria-hidden="true" />
          {extra.dStageReady}
        </p>
      </div>
    );
  } else {
    stage = (
      <div className={styles.stageMessage}>
        <p className={styles.stageTitle}>{extra.dStageEmptyTitle}</p>
        <p className={styles.stageBody}>{extra.dStageEmptyBody}</p>
      </div>
    );
  }

  return (
    <div className={`smart-surface ${styles.page}`} data-auth-theme={theme} dir={english ? 'ltr' : 'rtl'} lang={english ? 'en' : 'ar'}>
      <section className={styles.bench} aria-label={t.controls}>
        <div className={styles.container}>
          <ForcedStateRibbon state={forcedState} english={english} />
          <button type="button" className={styles.back} onClick={() => props.onNavigate?.('home')}>
            {english ? <ArrowLeft size={16} aria-hidden="true" /> : <ArrowRight size={16} aria-hidden="true" />}
            <span>{t.back}</span>
          </button>
          <h1 className={styles.title}>{t.title}</h1>
          <p className={styles.subtitle}>{t.subtitle}</p>

          <div className={styles.work}>
            <div className={styles.slotColumn} role="group" aria-label={t.sourceGroup}>
              {view.source ? (
                <div className={`${styles.slot} ${styles.slotFilled} ${dragging ? styles.slotDragging : ''}`} {...dropProps}>
                  <button
                    type="button"
                    className={styles.slotPhoto}
                    onClick={() => fileInputRef.current?.click()}
                    disabled={busy}
                    aria-label={extra.replacePhoto}
                    title={extra.replacePhoto}
                  >
                    <img src={view.source} alt={productName || t.chosenImageAlt} />
                  </button>
                  <button
                    type="button"
                    className={styles.slotClear}
                    onClick={clearPhoto}
                    disabled={busy}
                    aria-label={t.removeImage}
                    title={t.removeImage}
                  >
                    <X size={14} strokeWidth={1.5} aria-hidden="true" />
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  className={`${styles.slot} ${styles.slotEmpty} ${dragging ? styles.slotDragging : ''}`}
                  onClick={() => fileInputRef.current?.click()}
                  disabled={busy}
                  {...dropProps}
                >
                  <ImagePlus size={26} strokeWidth={1.5} aria-hidden="true" />
                  <strong>{dragging ? extra.dropHere : extra.dSlotEmpty}</strong>
                  <span>{extra.dSlotHint}</span>
                </button>
              )}
              <button type="button" className={styles.catalogLink} onClick={() => setCatalogOpen(true)} disabled={busy}>
                <ImageIcon size={15} aria-hidden="true" />
                <span>{extra.dCatalogLink}</span>
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept={ACCEPT_MIMES}
                className={styles.srOnly}
                tabIndex={-1}
                aria-hidden="true"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  event.target.value = '';
                  pickFile(file);
                }}
              />
            </div>

            <div className={styles.words}>
              <SceneDescriptionField
                className={styles.benchField}
                value={screen.prompt}
                onChange={screen.setPrompt}
                disabled={view.generating}
                onGenerate={generate}
                canGenerate={screen.canGenerate && !forcedState}
                generating={view.generating}
                throttleRemaining={screen.throttleRemaining}
                t={t}
              />
            </div>
          </div>
        </div>
      </section>

      <div className={`${styles.container} ${styles.below}`}>
        <section className={styles.stageBlock} aria-label={t.preview}>
          <div className={`${styles.stage} ${quiet ? styles.stageQuiet : ''}`} aria-busy={view.generating || undefined}>{stage}</div>
          {showScene && !view.generating && !view.error ? (
            <div className={styles.stageFooter}>
              <p className={styles.caption}>
                <span className={styles.captionLabel}>{extra.dSceneWords}</span>
                <span className={styles.captionText}>{view.result.prompt || screen.prompt}</span>
              </p>
              <div className={styles.actions}>
                <button type="button" className={styles.secondary} onClick={() => downloadScene(resultUrl, view.result.id)}>
                  <Download size={16} aria-hidden="true" />
                  <span>{t.download}</span>
                </button>
                <button type="button" className={styles.primary} onClick={screen.handleUseForCustomOrder}>
                  <span>{t.useForOrder}</span>
                  {english ? <ArrowRight size={16} aria-hidden="true" /> : <ArrowLeft size={16} aria-hidden="true" />}
                </button>
              </div>
            </div>
          ) : null}
        </section>

        <section className={styles.ledger} aria-label={t.historyRegion}>
          <h2 className={styles.ledgerTitle}>{t.historyTitle}</h2>
          {view.history.length ? (
            <ul className={styles.ledgerList}>
              {view.history.map((item) => {
                const current = view.result?.id === item.id;
                const image = resolveImageUrl(item.image_url) || item.image_url;
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      className={`${styles.entry} ${current ? styles.entryCurrent : ''}`}
                      onClick={() => restore(item)}
                      aria-pressed={current}
                      aria-label={extra.dRestore(item.prompt)}
                    >
                      <img src={image} alt="" />
                      <span className={styles.entryText}>
                        <span className={styles.entryWords}>{item.prompt}</span>
                        {current ? <span className={styles.entryNow}>{extra.dShowing}</span> : null}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className={styles.ledgerEmpty}>{extra.historyEmpty}</p>
          )}
        </section>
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

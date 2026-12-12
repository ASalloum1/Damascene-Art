// PROTOTYPE ONLY (#252 round 6): A′, the current page (round 1 A) with the owner's three notes
// and nothing else changed:
//   1. «تنزيل» and «استخدم في طلب مخصص» sit inside the result image (as round 1 C), not in a row
//      under it.
//   2. No «رفع من الجهاز» / «من الكتالوج» tabs: the photo box is the upload target (click, or
//      drag and drop), and «اختيار من الكتالوج» opens the catalog popup; its photo goes in the box.
//   3. «وصف المشهد» is a one-line field that grows, with the icon-only generate button inside.
// Round 7, after the owner chose A′: the description is the assistant composer's well and button;
// the download button reads in both themes; the two cards share one height and the preview keeps
// one size in every state; «توليداتي السابقة» is D's ledger, full width under both cards.
// The rest is A: its header, two columns, cards and copy. The page wears the
// prototype's surface so it follows the dark appearance too (the host is light-only today).
// Wiring: useSceneScreen (useSceneEditor, the hook the current page uses, plus ?state=).
import { useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Download, ImageIcon, Loader2, Upload, X } from 'lucide-react';
import { SectionHeader } from '../../../components/SectionHeader.jsx';
import { resolveImageUrl } from '../../../utils/imageUrl.js';
import { ForcedStateRibbon } from '../shared/ForcedStateRibbon.jsx';
import { useSceneScreen } from './useSceneScreen.js';
import { downloadScene } from './sceneParts.js';
import { CatalogDialog } from './CatalogDialog.jsx';
import { SceneDescriptionField } from './SceneDescriptionField.jsx';
import { SceneHistoryLedger } from './SceneHistoryLedger.jsx';
import '../shared/surface.css';
import a from '../../SceneEditor/SceneEditor.module.css';
import styles from './SceneEditorA2.module.css';

const ACCEPT_MIMES = 'image/jpeg,image/png,image/webp';

export default function SceneEditorA2(props) {
  const screen = useSceneScreen(props);
  const { english, theme, t, extra, forcedState, view } = screen;
  const fileInputRef = useRef(null);
  const [catalogOpen, setCatalogOpen] = useState(false);
  const [dragging, setDragging] = useState(false);
  const busy = view.generating || Boolean(forcedState);

  const pickFile = (file) => {
    if (!file) return;
    screen.handleSourceTypeChange('upload');
    screen.setUploadFile(file);
  };
  const pickProduct = (product) => {
    screen.handleSourceTypeChange('catalog');
    screen.setCatalogProductId(product.id, product);
    setCatalogOpen(false);
  };
  const clearPhoto = () => {
    if (screen.sourceType === 'catalog') screen.setCatalogProductId(null);
    else screen.setUploadFile(null);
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

  const resultUrl = view.result?.image_url ? resolveImageUrl(view.result.image_url) || view.result.image_url : null;
  const productName = screen.sourceType === 'catalog' ? screen.catalogProduct?.name : null;

  return (
    <div className={`smart-surface ${a.page}`} data-auth-theme={theme} dir={english ? 'ltr' : 'rtl'} lang={english ? 'en' : 'ar'}>
      <div className={a.container}>
        <ForcedStateRibbon state={forcedState} english={english} />
        <header className={a.pageHeader}>
          <button type="button" className={a.backLink} onClick={() => props.onNavigate?.('home')}>
            {english ? <ArrowLeft size={16} aria-hidden="true" /> : <ArrowRight size={16} aria-hidden="true" />}
            <span>{t.back}</span>
          </button>
        </header>

        <SectionHeader title={t.title} subtitle={t.subtitle} />

        <div className={`${a.workArea} ${styles.workArea}`}>
          <section className={a.controlsColumn} aria-label={t.controls}>
            <div className={a.sourcePicker} role="group" aria-label={t.sourceGroup}>
              {view.source ? (
                <div className={`${a.thumbCard} ${styles.photo} ${dragging ? styles.dragging : ''}`} {...dropProps}>
                  <button
                    type="button"
                    className={styles.photoButton}
                    onClick={() => fileInputRef.current?.click()}
                    disabled={busy}
                    aria-label={extra.replacePhoto}
                    title={extra.replacePhoto}
                  >
                    <img src={view.source} alt={productName || t.chosenImageAlt} className={a.thumbImg} />
                  </button>
                  {productName ? <div className={a.thumbCaption}>{productName}</div> : null}
                  <button
                    type="button"
                    className={a.thumbClear}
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
                  className={`${a.uploadDropZone} ${dragging ? styles.dragging : ''}`}
                  onClick={() => fileInputRef.current?.click()}
                  disabled={busy}
                  {...dropProps}
                >
                  <Upload size={32} aria-hidden="true" />
                  <span className={a.uploadDropTitle}>{dragging ? extra.dropHere : t.dropTitle}</span>
                  <span className={a.uploadDropHint}>{t.dropHint}</span>
                </button>
              )}
              <button type="button" className={`${a.resultActionSecondary} ${styles.catalogButton}`} onClick={() => setCatalogOpen(true)} disabled={busy}>
                <ImageIcon size={16} aria-hidden="true" />
                <span>{extra.catalogButton}</span>
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept={ACCEPT_MIMES}
                className={a.hiddenInput}
                tabIndex={-1}
                aria-hidden="true"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  event.target.value = '';
                  pickFile(file);
                }}
              />
            </div>

            <SceneDescriptionField
              value={screen.prompt}
              onChange={screen.setPrompt}
              disabled={view.generating}
              onGenerate={screen.handleGenerate}
              canGenerate={screen.canGenerate && !forcedState}
              generating={view.generating}
              throttleRemaining={screen.throttleRemaining}
              t={t}
            />

            {view.error ? (
              <div className={a.errorBanner} role="alert">
                {view.error}
              </div>
            ) : null}
          </section>

          <section className={a.previewColumn} aria-label={t.preview}>
            {view.generating ? (
              <div className={`${a.resultPanel} ${a.resultPanelLoading} ${styles.previewPanel}`} role="status">
                <Loader2 size={36} className={a.spinIcon} aria-hidden="true" />
                <p className={a.resultLoadingText}>{t.resultLoading}</p>
                <p className={a.resultLoadingSub}>{t.resultLoadingSub}</p>
              </div>
            ) : resultUrl ? (
              <div className={`${a.resultPanel} ${styles.previewPanel}`}>
                <div className={`${a.resultImageWrap} ${styles.resultFrame}`}>
                  <img src={resultUrl} alt={t.resultAlt} className={a.resultImage} />
                  <div className={styles.overlay}>
                    <button type="button" className={styles.useButton} onClick={screen.handleUseForCustomOrder}>
                      {english ? <ArrowRight size={16} aria-hidden="true" /> : <ArrowLeft size={16} aria-hidden="true" />}
                      <span>{t.useForOrder}</span>
                    </button>
                    <button
                      type="button"
                      className={styles.downloadButton}
                      onClick={() => downloadScene(resultUrl, view.result.id)}
                      aria-label={t.download}
                      title={t.download}
                    >
                      <Download size={18} aria-hidden="true" />
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <div className={`${a.resultPanel} ${a.resultPanelEmpty} ${styles.previewPanel}`}>
                <ImageIcon size={48} className={a.resultEmptyIcon} aria-hidden="true" />
                <p className={a.resultEmptyText}>{extra.resultEmptyIcon}</p>
              </div>
            )}

          </section>
        </div>

        <SceneHistoryLedger
          className={styles.history}
          items={view.history}
          currentId={view.result?.id}
          onRestore={screen.handleRestoreHistory}
          t={t}
          extra={extra}
        />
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

// SceneEditorPage: the customer's «محرّر المشهد», design A′ as the owner approved it on #252
// (prototype c0410f6c, /scene-editor?variant=A):
//   1. «تنزيل» and «استخدم في طلب مخصص» sit inside the result image.
//   2. The photo box is the upload target (click, or drag and drop), and «اختيار من الكتالوج»
//      opens the catalog popup; its photo goes in the box.
//   3. «وصف المشهد» is the assistant composer's well with the icon-only generate button inside.
//   4. The two cards share one height and the preview keeps one size in every state.
//   5. «توليداتي السابقة» is the shared ledger, full width under both cards.
// The page wears the smart-service surface so it follows the dark appearance too.
// State and wiring: useSceneEditor (network calls in src/api/sceneEditor.js).
import { useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Download, ImageIcon, Loader2, Upload, X } from 'lucide-react';
import { SectionHeader } from '../../components/SectionHeader.jsx';
import { resolveImageUrl } from '../../utils/imageUrl.js';
import { useAuthPreferences } from '../../../../shared/authPreferencesContext.js';
import { useSceneEditor } from './useSceneEditor.js';
import { downloadScene } from './downloadScene.js';
import { CatalogDialog } from './components/CatalogDialog.jsx';
import { SceneDescriptionField } from './components/SceneDescriptionField.jsx';
import { SceneHistoryLedger } from './components/SceneHistoryLedger.jsx';
import '../../styles/smartSurface.css';
import a from './SceneEditor.module.css';
import styles from './SceneEditorPage.module.css';

const ACCEPT_MIMES = 'image/jpeg,image/png,image/webp';

export default function SceneEditorPage(props) {
  const screen = useSceneEditor(props);
  const { preferences } = useAuthPreferences();
  const theme = preferences.theme;
  const { english, t } = screen;
  const view = {
    source: screen.sourceType === 'upload' ? screen.uploadPreviewUrl : screen.catalogProduct?.image ?? null,
    generating: screen.generating,
    result: screen.currentResult,
    history: screen.previousGenerations,
    error: screen.error,
  };
  const fileInputRef = useRef(null);
  const [catalogOpen, setCatalogOpen] = useState(false);
  const [dragging, setDragging] = useState(false);
  const busy = view.generating;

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
  // The shown scene's width / height, read when it loads; 4:3 until then.
  const [loadedRatio, setLoadedRatio] = useState(null);
  const sceneRatio = loadedRatio?.url === resultUrl ? loadedRatio.value : 4 / 3;
  const handleResultLoad = (event) => {
    const { naturalWidth, naturalHeight } = event.currentTarget;
    if (naturalWidth && naturalHeight) setLoadedRatio({ url: resultUrl, value: naturalWidth / naturalHeight });
  };
  const productName = screen.sourceType === 'catalog' ? screen.catalogProduct?.name : null;

  return (
    <div className={`smart-surface ${a.page}`} data-auth-theme={theme} dir={english ? 'ltr' : 'rtl'} lang={english ? 'en' : 'ar'}>
      <div className={a.container}>
        <header className={a.pageHeader}>
          <button type="button" className={a.backLink} onClick={() => props.onNavigate?.('home')}>
            {english ? <ArrowLeft size={16} aria-hidden="true" /> : <ArrowRight size={16} aria-hidden="true" />}
            <span>{t.back}</span>
          </button>
        </header>

        <SectionHeader as="h1" title={t.title} subtitle={t.subtitle} />

        <div className={`${a.workArea} ${styles.workArea}`}>
          <section className={a.controlsColumn} aria-label={t.controls}>
            <div className={`${a.sourcePicker} ${styles.photoPicker}`} role="group" aria-label={t.sourceGroup}>
              {view.source ? (
                <div className={`${a.thumbCard} ${styles.photo} ${dragging ? styles.dragging : ''}`} {...dropProps}>
                  <button
                    type="button"
                    className={styles.photoButton}
                    onClick={() => fileInputRef.current?.click()}
                    disabled={busy}
                    aria-label={t.replacePhoto}
                    title={t.replacePhoto}
                  >
                    <img src={view.source} alt={productName || t.chosenImageAlt} className={a.thumbImg} />
                  </button>
                  {productName ? <div className={a.thumbCaption}><bdi>{productName}</bdi></div> : null}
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
                  <span className={a.uploadDropTitle}>{dragging ? t.dropHere : t.dropTitle}</span>
                  <span className={a.uploadDropHint}>{t.dropHint}</span>
                </button>
              )}
              <button type="button" className={`${a.resultActionSecondary} ${styles.catalogButton}`} onClick={() => setCatalogOpen(true)} disabled={busy}>
                <ImageIcon size={16} aria-hidden="true" />
                <span>{t.catalogButton}</span>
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
              canGenerate={screen.canGenerate}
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
              <div className={`${a.resultPanel} ${styles.previewPanel} ${sceneRatio < 1 ? styles.portrait : ''}`}>
                <div className={`${a.resultImageWrap} ${styles.resultFrame}`}>
                  {/* The picture's own box inside the fixed frame (#255 review): a scene that is not
                      4:3 stays whole, and the buttons sit on the picture, not across a band. */}
                  <div className={styles.resultFit} style={{ '--scene-ratio': sceneRatio }}>
                  <img src={resultUrl} alt={t.resultAlt} className={a.resultImage} onLoad={handleResultLoad} />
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
              </div>
            ) : (
              <div className={`${a.resultPanel} ${a.resultPanelEmpty} ${styles.previewPanel}`}>
                <ImageIcon size={48} className={a.resultEmptyIcon} aria-hidden="true" />
                <p className={a.resultEmptyText}>{t.resultEmptyIcon}</p>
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
        />
      </div>

      <CatalogDialog
        open={catalogOpen}
        onClose={() => setCatalogOpen(false)}
        onPick={pickProduct}
        selectedId={screen.catalogProductId}
        theme={theme}
        t={t}
      />
    </div>
  );
}

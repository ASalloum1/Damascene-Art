// Balanced Studio layout (chosen design for #280 «توليد المشهد التسويقي»):
// - Top row: equal-height 2-card split (Source card with upload/catalog + generate dock
//   beside the single preview image stage with pinned corner controls).
// - Bottom band: full-width 7-style grid in the «توليداتي السابقة» slot.
// The parts follow each other as the work does: photo, style, generate, result. A phone shows them in that
// order, and so do the keys; on a wide page the button closes the photo's card (#404).
import { useRef } from 'react';
import { ImageIcon, Loader2, Sparkles } from 'lucide-react';
import {
  SingleSceneStage,
  SourcePhotoBox,
  StylesDeck,
} from './MarketingScenePrimitives.jsx';
import { MAX_GALLERY_PHOTOS, displayProductName } from './marketingSceneModel.mjs';
import styles from './MarketingScene.module.css';

export default function MarketingSceneVariantA({
  ws,
  onOpenCatalog,
  onZoom,
  english,
}) {
  const { t, selectedProduct, currentResult: result, resultTheme } = ws;
  const galleryFull = Boolean(selectedProduct) && ws.gallery.images.length >= MAX_GALLERY_PHOTOS;
  // The stage names what it shows: the style and the product of its picture, whatever is chosen since.
  const stageProduct = result ? result.product : selectedProduct;
  const stage = useRef(null);
  const generate = () => {
    ws.handleGenerate();
    // On a phone the stage stands below the button.
    stage.current?.scrollIntoView({ block: 'nearest' });
  };
  const themeName = resultTheme ? (english ? resultTheme.name_en : resultTheme.name_ar) : '';

  return (
    <div className={styles.studio}>
      <section className={`${styles.panel} ${styles.sourcePanel}`} aria-label={t.sourceTitle}>
        <div className={styles.panelHead}>
          <div className={styles.panelHeadText}>
            <h2 className={styles.panelTitle}>{t.sourceTitle}</h2>
            <p className={styles.panelHint}>{t.sourceHint}</p>
          </div>
        </div>

        <div className={styles.panelBody}>
          <SourcePhotoBox
            sourceUrl={ws.activeSourceUrl}
            uploadedFile={ws.uploadedFile}
            uploadedPreviewUrl={ws.uploadedPreviewUrl}
            useUploadedSource={ws.useUploadedSource}
            selectedProduct={selectedProduct}
            galleryImages={ws.gallery.images}
            activeGalleryId={ws.gallerySource?.id ?? null}
            fileError={ws.fileError}
            disabled={ws.generating}
            onPickFile={ws.pickFile}
            onClearPhoto={ws.clearSourcePhoto}
            onSelectGalleryImage={ws.selectGalleryImage}
            onSelectUploadedSource={ws.selectUploadedSource}
            english={english}
            t={t}
          />

          <button
            type="button"
            className={`${styles.secondaryBtn} ${styles.fullWidthBtn}`}
            onClick={onOpenCatalog}
            disabled={ws.generating}
            data-testid="open-catalog-btn"
          >
            <ImageIcon size={16} aria-hidden="true" />
            <span>{selectedProduct ? t.changeFromCatalog : t.catalogButton}</span>
          </button>
        </div>
      </section>

      <section className={`${styles.panel} ${styles.stylesPanel}`} aria-label={t.stylesTitle}>
        <div className={styles.panelHead}>
          <div className={styles.panelHeadText}>
            <div className={styles.panelTitleRow}>
              <h2 className={styles.panelTitle}>{t.stylesTitle}</h2>
              {ws.themes.length > 0 ? (
                <span className={`${styles.pill} ${styles.pillNeutral} ${styles.num}`}>{ws.themes.length}</span>
              ) : null}
            </div>
            <p className={styles.panelHint}>{t.stylesHint}</p>
          </div>
        </div>
        <div className={styles.panelBody}>
          <StylesDeck
            themes={ws.themes}
            loading={ws.themesLoading}
            error={ws.themesError}
            selectedThemeId={ws.selectedThemeId}
            onSelect={ws.setSelectedThemeId}
            onRetry={ws.reloadThemes}
            english={english}
            t={t}
          />
        </div>
      </section>

      <div className={styles.controlsDock}>
        {/* Once a picture waits to be saved, saving it is the page's first action. */}
        <button
          type="button"
          className={`${ws.unkept && !ws.generating ? styles.secondaryBtn : styles.primaryBtn} ${styles.fullWidthBtn}`}
          onClick={generate}
          disabled={!ws.canGenerate}
          aria-busy={ws.generating || undefined}
          data-testid="generate-scene-btn"
        >
          {ws.generating
            ? <Loader2 size={16} className={styles.spinIcon} aria-hidden="true" />
            : <Sparkles size={16} aria-hidden="true" />}
          <span>
            {ws.generating ? t.generating : ws.throttleRemaining > 0 ? t.waitButton(ws.throttleRemaining) : result ? t.generateAnother : t.generate}
          </span>
        </button>

        <p className={ws.spent ? styles.dockWarning : styles.dockHint}>{ws.hint}</p>
        {galleryFull ? <p className={styles.dockWarning}>{t.galleryTableFullNote}</p> : null}
        {ws.spent ? null : <div className={styles.dockCost}>{ws.cost.map((line) => <p key={line}>{line}</p>)}</div>}
      </div>

      <section ref={stage} className={`${styles.panel} ${styles.stagePanel}`} aria-label={t.previewTitle}>
        <div className={styles.panelHead}>
          <div className={styles.panelHeadText}>
            <h2 className={styles.panelTitle}>{t.previewTitle}</h2>
            {stageProduct || themeName ? (
              <p className={styles.panelHint}>
                {themeName}
                {themeName && stageProduct ? ' · ' : null}
                {stageProduct ? <bdi>{displayProductName(stageProduct, english)}</bdi> : null}
              </p>
            ) : null}
          </div>
        </div>

        <SingleSceneStage
          sourceUrl={ws.activeSourceUrl}
          result={result}
          previewMode={ws.previewMode}
          onPreviewModeChange={ws.setPreviewMode}
          generating={ws.generating}
          startedAt={ws.startedAt}
          failure={ws.failure}
          canGenerate={ws.canGenerate}
          onRetry={generate}
          saving={ws.saving}
          publicationPending={ws.publicationPending}
          onSave={ws.handleSave}
          onDownload={ws.handleDownload}
          onDiscard={ws.handleDiscard}
          onZoom={onZoom}
          t={t}
        />
      </section>
    </div>
  );
}

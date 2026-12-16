// Variant A: Classic Balanced Studio (faithful adaptation of customer SceneEditorPage #255)
// - Top row: equal-height 2-card split (Controls card with source box + catalog button + generate dock
//   beside the single preview image stage).
// - Bottom band: full-width 7-style wrapping grid in the exact «توليداتي السابقة» slot.
import { ImageIcon, Loader2, Sparkles } from 'lucide-react';
import {
  SingleSceneStage,
  SourcePhotoBox,
  StylesDeck,
} from './MarketingScenePrimitives.jsx';
import { MAX_GALLERY_PHOTOS, themeVisualFor } from './marketingSceneModel.mjs';
import styles from './MarketingScene.module.css';

export default function MarketingSceneVariantA({
  ws,
  onOpenCatalog,
  onZoom,
  english,
}) {
  const { t, selectedTheme, selectedProduct } = ws;
  const themeVisual = selectedTheme ? themeVisualFor(selectedTheme.id) : null;
  const themeLabel = selectedTheme ? (english ? selectedTheme.name_en : selectedTheme.name_ar) : null;

  return (
    <>
      <div className={styles.variantAGrid}>
        <section className={styles.panel} aria-label={t.sourceTitle}>
          <div className={styles.panelHead}>
            <div className={styles.panelHeadText}>
              <div className={styles.panelTitleRow}>
                <h2 className={styles.panelTitle}>{t.sourceTitle}</h2>
                <span className={`${styles.pill} ${selectedProduct ? styles.pillGold : styles.pillNeutral}`}>
                  {selectedProduct
                    ? `${t.linkedProductPill}${ws.gallery.images.length ? ` · ${t.galleryCount(ws.gallery.images.length)}` : ''}`
                    : t.noProductPill}
                </span>
              </div>
              <p className={styles.panelHint}>{t.sourceHint}</p>
            </div>
          </div>

          <div className={styles.panelBody}>
            <SourcePhotoBox
              sourceUrl={ws.activeSourceUrl}
              uploadedFile={ws.uploadedFile}
              selectedProduct={selectedProduct}
              galleryImages={ws.gallery.images}
              activeGalleryId={ws.gallerySource?.id ?? null}
              fileError={ws.fileError}
              disabled={ws.generating}
              showMiniGallery
              onPickFile={ws.pickFile}
              onClearPhoto={ws.clearSourcePhoto}
              onUnlinkProduct={ws.unlinkProduct}
              onSelectGalleryImage={ws.selectGalleryImage}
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

          <div className={styles.controlsDock}>
            <div className={styles.selectedThemeSummary}>
              <span>{t.selectedStyleLabel}</span>
              {themeLabel ? (
                <span className={styles.selectedThemeChip}>
                  <span
                    className={styles.swatchDot}
                    style={{ background: themeVisual?.background }}
                    aria-hidden="true"
                  />
                  <span>{themeLabel}</span>
                </span>
              ) : (
                <span>{t.noStyleChosen}</span>
              )}
            </div>

            <button
              type="button"
              className={`${styles.primaryBtn} ${styles.fullWidthBtn}`}
              onClick={ws.handleGenerate}
              disabled={!ws.canGenerate}
              aria-busy={ws.generating || undefined}
              data-testid="generate-scene-btn"
            >
              {ws.generating ? (
                <>
                  <Loader2 size={16} className={styles.spinIcon} aria-hidden="true" />
                  <span>{t.generating}</span>
                </>
              ) : ws.throttleRemaining > 0 ? (
                <>
                  <Sparkles size={16} aria-hidden="true" />
                  <span>{t.waitButton(ws.throttleRemaining)}</span>
                </>
              ) : (
                <>
                  <Sparkles size={16} aria-hidden="true" />
                  <span>{t.generate}</span>
                </>
              )}
            </button>

            <p className={styles.dockHint}>
              {selectedProduct && ws.gallery.images.length >= MAX_GALLERY_PHOTOS
                ? t.galleryTableFullNote
                : ws.missingStepHint}
            </p>
          </div>
        </section>

        <section className={styles.panel} aria-label={t.previewTitle}>
          <div className={styles.panelHead}>
            <div className={styles.panelHeadText}>
              <h2 className={styles.panelTitle}>{t.previewTitle}</h2>
              <p className={styles.panelHint}>
                {ws.currentResult
                  ? (ws.currentResult.productId != null ? t.linkedProductPill : t.noProductPill)
                  : t.workspaceHint}
              </p>
            </div>
          </div>

          <SingleSceneStage
            sourceUrl={ws.activeSourceUrl}
            result={ws.currentResult}
            previewMode={ws.previewMode}
            onPreviewModeChange={ws.setPreviewMode}
            generating={ws.generating}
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

      <section className={styles.panel} aria-label={t.stylesTitle}>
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
            layout="grid"
            english={english}
            t={t}
          />
        </div>
      </section>
    </>
  );
}

// Variant B: Hero Stage-First Canvas + Action-Docked Editorial Styles Deck
// Structural disagreement with A:
//   - Top row gives ~68% width to the Hero single-image preview stage (which immediately displays
//     the chosen source photo ready on canvas) and keeps Source in a slim ~32% column with no
//     generate button crammed inside.
//   - Bottom band (in the «توليداتي السابقة» slot) pairs editorial style cards (with lighting/surface
//     cues) with the Generate button docked right inside the Styles header (zero travel from picking
//     a style to generating).
import { ImageIcon, Loader2, Sparkles } from 'lucide-react';
import {
  SingleSceneStage,
  SourcePhotoBox,
  StylesDeck,
} from './MarketingScenePrimitives.jsx';
import { MAX_GALLERY_PHOTOS, displayProductName, themeVisualFor } from './marketingSceneModel.mjs';
import styles from './MarketingScene.module.css';

export default function MarketingSceneVariantB({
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
      <div className={styles.variantBGrid}>
        <section className={styles.panel} aria-label={t.sourceTitle}>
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
              selectedProduct={selectedProduct}
              galleryImages={ws.gallery.images}
              activeGalleryId={ws.gallerySource?.id ?? null}
              fileError={ws.fileError}
              disabled={ws.generating}
              compact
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

            <div className={styles.sourceStatusBox}>
              <div className={styles.sourceStatusRow}>
                <span>{t.linkedProductLabel}</span>
                <span className={`${styles.pill} ${selectedProduct ? styles.pillGold : styles.pillNeutral}`}>
                  {selectedProduct ? t.linkedProductPill : t.noProductPill}
                </span>
              </div>
              {selectedProduct ? (
                <span>
                  <bdi>{displayProductName(selectedProduct, english)}</bdi>
                  {ws.gallery.images.length > 0 ? ` · ${t.galleryCount(ws.gallery.images.length)}` : ''}
                </span>
              ) : (
                <span>{t.noProductFooterNote}</span>
              )}
              {selectedProduct && ws.gallery.images.length >= MAX_GALLERY_PHOTOS ? (
                <span className={`${styles.pill} ${styles.pillWarning}`}>{t.galleryTableFullNote}</span>
              ) : null}
            </div>
          </div>
        </section>

        <section className={styles.panel} aria-label={t.previewTitle}>
          <SingleSceneStage
            sourceUrl={ws.activeSourceUrl}
            result={ws.currentResult}
            previewMode={ws.previewMode}
            onPreviewModeChange={ws.setPreviewMode}
            generating={ws.generating}
            saving={ws.saving}
            publicationPending={ws.publicationPending}
            showSourceBeforeResult
            hero
            flush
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
              {themeLabel ? (
                <span className={`${styles.pill} ${styles.pillGold}`}>
                  <span
                    className={styles.swatchDot}
                    style={{ background: themeVisual?.background }}
                    aria-hidden="true"
                  />
                  <span>{themeLabel}</span>
                </span>
              ) : null}
            </div>
            <p className={styles.panelHint}>{ws.missingStepHint}</p>
          </div>

          <div className={styles.variantBDeckActions}>
            <button
              type="button"
              className={styles.primaryBtn}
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
            layout="editorial"
            english={english}
            t={t}
          />
        </div>
      </section>
    </>
  );
}

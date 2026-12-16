// Variant C: Unified Split Studio Frame + Compact 7-Column Style Ribbon + Live Product Gallery Table
// Structural disagreement with A and B:
//   - Top workspace is ONE unified studio frame with a shared toolbar header («اختيار من الكتالوج»,
//     «إعادة تعيين», and «توليد المشهد») above a divided Source | Stage interior.
//   - Styles sit directly below as a compact single-row 7-column ribbon.
//   - When a product IS linked, a native staff DataTable below shows its current gallery photos
//     and 5-photo slot capacity so staff can switch source angles or spot a full gallery immediately.
//     When NO product is linked, no table or save action appears (download only).
import { Crown, ImageIcon, Loader2, RotateCcw, Sparkles } from 'lucide-react';
import {
  SingleSceneStage,
  SourcePhotoBox,
  StylesDeck,
} from './MarketingScenePrimitives.jsx';
import { MAX_GALLERY_PHOTOS, displayProductName } from './marketingSceneModel.mjs';
import styles from './MarketingScene.module.css';

export default function MarketingSceneVariantC({
  ws,
  onOpenCatalog,
  onZoom,
  english,
}) {
  const { t, selectedProduct, selectedTheme } = ws;
  const galleryCount = ws.gallery.images.length;
  const isGalleryFull = galleryCount >= MAX_GALLERY_PHOTOS;

  return (
    <>
      <section className={styles.panel} aria-label={t.workspaceTitle}>
        <div className={styles.panelHead}>
          <div className={styles.panelHeadText}>
            <div className={styles.panelTitleRow}>
              <h2 className={styles.panelTitle}>{t.workspaceTitle}</h2>
              <span className={`${styles.pill} ${selectedProduct ? styles.pillGold : styles.pillNeutral}`}>
                {selectedProduct
                  ? `${displayProductName(selectedProduct, english)}${galleryCount ? ` · ${t.galleryCount(galleryCount)}` : ''}`
                  : t.noProductPill}
              </span>
            </div>
            <p className={styles.panelHint}>{ws.missingStepHint}</p>
          </div>

          <div className={styles.variantCToolbarActions}>
            <button
              type="button"
              className={styles.secondaryBtn}
              onClick={onOpenCatalog}
              disabled={ws.generating}
              data-testid="open-catalog-btn"
            >
              <ImageIcon size={15} aria-hidden="true" />
              <span>{selectedProduct ? t.changeFromCatalog : t.catalogButton}</span>
            </button>

            {ws.hasSource || ws.currentResult ? (
              <button
                type="button"
                className={styles.secondaryBtn}
                onClick={ws.handleReset}
                disabled={ws.generating || ws.saving}
              >
                <RotateCcw size={15} aria-hidden="true" />
                <span>{t.reset}</span>
              </button>
            ) : null}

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
                  <Loader2 size={15} className={styles.spinIcon} aria-hidden="true" />
                  <span>{t.generating}</span>
                </>
              ) : ws.throttleRemaining > 0 ? (
                <>
                  <Sparkles size={15} aria-hidden="true" />
                  <span>{t.waitButton(ws.throttleRemaining)}</span>
                </>
              ) : (
                <>
                  <Sparkles size={15} aria-hidden="true" />
                  <span>{t.generate}</span>
                </>
              )}
            </button>
          </div>
        </div>

        <div className={styles.unifiedSplit}>
          <div className={styles.unifiedSourcePane}>
            <SourcePhotoBox
              sourceUrl={ws.activeSourceUrl}
              uploadedFile={ws.uploadedFile}
              selectedProduct={selectedProduct}
              galleryImages={ws.gallery.images}
              activeGalleryId={ws.gallerySource?.id ?? null}
              fileError={ws.fileError}
              disabled={ws.generating}
              onPickFile={ws.pickFile}
              onClearPhoto={ws.clearSourcePhoto}
              onUnlinkProduct={ws.unlinkProduct}
              onSelectGalleryImage={ws.selectGalleryImage}
              english={english}
              t={t}
            />

            <div className={styles.sourceStatusBox}>
              <div className={styles.sourceStatusRow}>
                <span>{t.selectedStyleLabel}</span>
                <span className={`${styles.pill} ${selectedTheme ? styles.pillGold : styles.pillNeutral}`}>
                  {selectedTheme ? (english ? selectedTheme.name_en : selectedTheme.name_ar) : t.noStyleChosen}
                </span>
              </div>
              {!selectedProduct ? (
                <span>{t.noProductFooterNote}</span>
              ) : isGalleryFull ? (
                <span className={`${styles.pill} ${styles.pillWarning}`}>{t.galleryTableFullNote}</span>
              ) : null}
            </div>
          </div>

          <div className={styles.unifiedStagePane}>
            <SingleSceneStage
              sourceUrl={ws.activeSourceUrl}
              result={ws.currentResult}
              previewMode={ws.previewMode}
              onPreviewModeChange={ws.setPreviewMode}
              generating={ws.generating}
              saving={ws.saving}
              publicationPending={ws.publicationPending}
              flush
              onSave={ws.handleSave}
              onDownload={ws.handleDownload}
              onDiscard={ws.handleDiscard}
              onZoom={onZoom}
              t={t}
            />
          </div>
        </div>
      </section>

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
            layout="ribbon"
            english={english}
            t={t}
          />
        </div>
      </section>

      {selectedProduct ? (
        <section className={styles.panel} aria-label={t.galleryTableTitle}>
          <div className={styles.panelHead}>
            <div className={styles.panelHeadText}>
              <div className={styles.panelTitleRow}>
                <h2 className={styles.panelTitle}>{t.galleryTableTitle}</h2>
                <span className={`${styles.pill} ${isGalleryFull ? styles.pillWarning : styles.pillInfo} ${styles.num}`}>
                  {t.galleryCount(galleryCount)}
                </span>
              </div>
              <p className={styles.panelHint}>
                {isGalleryFull ? t.galleryTableFullNote : t.galleryTableHint}
              </p>
            </div>
          </div>

          {ws.gallery.images.length === 0 ? (
            <div className={styles.panelBody}>
              <div className={styles.stateCard} role="status">
                <span>{ws.gallery.loading ? t.catalogLoading : t.galleryTableEmpty}</span>
              </div>
            </div>
          ) : (
            <div className={styles.tableWrap}>
              <table className={styles.dataTable}>
                <thead>
                  <tr>
                    <th>{t.colPhoto}</th>
                    <th>{t.colRole}</th>
                    <th>{t.colSource}</th>
                    <th>{t.colAction}</th>
                  </tr>
                </thead>
                <tbody>
                  {ws.gallery.images.map((image, idx) => {
                    const isActive = !ws.uploadedFile && ws.gallerySource?.id === image.id;
                    return (
                      <tr key={image.id}>
                        <td>
                          <img
                            src={image.url}
                            alt={image.isPrimary ? t.catalogPrimaryBadge : t.additionalPhoto(idx + 1)}
                            width={48}
                            height={48}
                            className={styles.tableThumb}
                          />
                        </td>
                        <td>
                          {image.isPrimary ? (
                            <span className={`${styles.pill} ${styles.pillGold}`}>
                              <Crown size={11} aria-hidden="true" />
                              <span>{t.catalogPrimaryBadge}</span>
                            </span>
                          ) : (
                            <span className={styles.num}>{t.additionalPhoto(idx + 1)}</span>
                          )}
                        </td>
                        <td>
                          <span className={`${styles.pill} ${image.source === 'marketing_scene' ? styles.pillInfo : styles.pillNeutral}`}>
                            {image.source === 'marketing_scene' ? t.sourceSceneLabel : t.sourceUploadedLabel}
                          </span>
                        </td>
                        <td>
                          {isActive ? (
                            <span className={`${styles.pill} ${styles.pillSuccess}`}>{t.activeSourcePill}</span>
                          ) : (
                            <button
                              type="button"
                              className={`${styles.secondaryBtn} ${styles.smallBtn}`}
                              onClick={() => ws.selectGalleryImage(image.id)}
                              disabled={ws.generating}
                            >
                              {t.useAsSource}
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      ) : null}
    </>
  );
}

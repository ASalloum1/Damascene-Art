// Shared staff «توليد المشهد التسويقي» workspace (#280) for Admin (/admin/marketing-scene)
// and Online Manager (/store/marketing-scene).
import { useCallback, useState } from 'react';
import { AlertCircle } from 'lucide-react';
import { useAuthPreferences } from '../authPreferencesContext.js';
import ImageLightbox from '../ImageLightbox.jsx';
import { CatalogPhotosDialog } from './MarketingScenePrimitives.jsx';
import MarketingSceneVariantA from './MarketingSceneVariantA.jsx';
import { useMarketingSceneWorkspace } from './useMarketingSceneWorkspace.js';
import styles from './MarketingScene.module.css';
import PageHead from '../staffShell/PageHead.jsx';

export default function MarketingSceneWorkspace({
  products = [],
  productsLoading = false,
  productsError = false,
  onRetryProducts,
  api,
  listProductImages,
  resolveImageUrl,
  notify,
}) {
  const { preferences } = useAuthPreferences();
  const english = preferences.language === 'en';

  const [catalogOpen, setCatalogOpen] = useState(false);
  const [lightbox, setLightbox] = useState(null);
  // Stable, so a parent re-render (a toast appearing or leaving) does not rerun the catalog
  // window's focus effect and move keyboard focus off the control the staff member is on.
  const closeCatalog = useCallback(() => setCatalogOpen(false), []);

  const ws = useMarketingSceneWorkspace({
    english,
    products,
    api,
    listProductImages,
    resolveImageUrl,
    notify,
  });

  const { t } = ws;

  if (ws.forbidden) {
    return (
      <div
        className={styles.workbench}
        lang={english ? 'en' : 'ar'}
        dir={english ? 'ltr' : 'rtl'}
      >
        <div className={styles.forbiddenCard} role="alert">
          <AlertCircle size={28} aria-hidden="true" />
          <h2>{t.forbiddenTitle}</h2>
          <p>{t.forbiddenSub}</p>
        </div>
      </div>
    );
  }

  return (
    // Leaving the page asks while a paid picture is on its way or would be lost.
    <div
      className={styles.workbench}
      data-edited={ws.generating || ws.unkept}
      data-edited-kind={ws.generating ? 'generating' : 'picture'}
      lang={english ? 'en' : 'ar'}
      dir={english ? 'ltr' : 'rtl'}
    >
      <PageHead help={t.pageSubtitle} />

      <MarketingSceneVariantA
        ws={ws}
        onOpenCatalog={() => setCatalogOpen(true)}
        onZoom={setLightbox}
        english={english}
      />

      <CatalogPhotosDialog
        open={catalogOpen}
        onClose={closeCatalog}
        products={products}
        productsLoading={productsLoading}
        productsError={productsError}
        onRetryProducts={onRetryProducts}
        selectedProductId={ws.selectedProductId}
        activeSourceUrl={ws.activeSourceUrl}
        resolveImageUrl={resolveImageUrl}
        onPickPhoto={ws.pickCatalogPhoto}
        english={english}
        t={t}
      />

      {lightbox ? (
        <ImageLightbox
          english={english}
          src={lightbox.src}
          alt={lightbox.title}
          title={lightbox.title}
          onClose={() => setLightbox(null)}
        />
      ) : null}
    </div>
  );
}

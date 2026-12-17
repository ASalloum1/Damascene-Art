// Shared staff «توليد المشهد التسويقي» workspace (#280) for Admin (/admin/marketing-scene)
// and Online Manager (/store/marketing-scene).
import { useCallback, useEffect, useState } from 'react';
import { AlertCircle, Sparkles } from 'lucide-react';
import { useAuthPreferences } from '../authPreferencesContext.js';
import { resolveEffectiveTheme } from '../dailyWorkbenchHelpers.mjs';
import ImageLightbox from '../ImageLightbox.jsx';
import { CatalogPhotosDialog } from './MarketingScenePrimitives.jsx';
import MarketingSceneVariantA from './MarketingSceneVariantA.jsx';
import { useMarketingSceneWorkspace } from './useMarketingSceneWorkspace.js';
import styles from './MarketingScene.module.css';

function usePrefersDark() {
  const [prefersDark, setPrefersDark] = useState(() => (
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-color-scheme: dark)').matches
      : false
  ));

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return undefined;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = (event) => setPrefersDark(event.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  return prefersDark;
}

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
  const prefersDark = usePrefersDark();
  const effectiveTheme = resolveEffectiveTheme(preferences.theme, prefersDark);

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
        data-theme={effectiveTheme}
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
    <div
      className={styles.workbench}
      data-theme={effectiveTheme}
      lang={english ? 'en' : 'ar'}
      dir={english ? 'ltr' : 'rtl'}
    >
      <header className={styles.pageHeader}>
        <div className={styles.pageHeadingGroup}>
          <div className={styles.headerGlyph} aria-hidden="true">
            <Sparkles size={26} />
          </div>
          <div className={styles.headerCopy}>
            <h1 className={styles.pageTitle}>{t.pageTitle}</h1>
            <p className={styles.pageSubtitle}>{t.pageSubtitle}</p>
          </div>
        </div>
      </header>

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
        effectiveTheme={effectiveTheme}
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

// Three variants of the staff «توليد المشهد التسويقي» page (#280), switchable via `?variant=`,
// on the existing Admin (/admin/marketing-scene) and Online Manager (/store/marketing-scene) routes.
import { useCallback, useEffect, useState } from 'react';
import { AlertCircle, Sparkles } from 'lucide-react';
import { useAuthPreferences } from '../authPreferencesContext.js';
import { resolveEffectiveTheme } from '../dailyWorkbenchHelpers.mjs';
import ImageLightbox from '../ImageLightbox.jsx';
import {
  CatalogPhotosDialog,
  PrototypeSwitcher,
} from './MarketingScenePrimitives.jsx';
import MarketingSceneVariantA from './MarketingSceneVariantA.jsx';
import MarketingSceneVariantB from './MarketingSceneVariantB.jsx';
import MarketingSceneVariantC from './MarketingSceneVariantC.jsx';
import { useMarketingSceneWorkspace } from './useMarketingSceneWorkspace.js';
import { displayProductName, normalizeVariant } from './marketingSceneModel.mjs';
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
  navigationOptions = {},
  onFilterChange,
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

  const variant = normalizeVariant(
    navigationOptions?.variant
      ?? (typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('variant') : null),
  );

  const [catalogOpen, setCatalogOpen] = useState(false);
  const [lightbox, setLightbox] = useState(null);

  const ws = useMarketingSceneWorkspace({
    english,
    products,
    api,
    listProductImages,
    resolveImageUrl,
    notify,
  });

  const handleVariantChange = useCallback((nextVariant) => {
    if (onFilterChange) {
      onFilterChange({ variant: nextVariant });
      return;
    }
    const url = new URL(window.location.href);
    url.searchParams.set('variant', nextVariant);
    window.history.replaceState(null, '', url.toString());
    window.dispatchEvent(new PopStateEvent('popstate'));
  }, [onFilterChange]);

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
      data-variant={variant}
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
        <div className={styles.headerMeta}>
          <span className={`${styles.headerPill} ${ws.selectedProduct ? styles.headerPillLinked : ''}`}>
            {ws.selectedProduct
              ? <bdi>{displayProductName(ws.selectedProduct, english)}</bdi>
              : t.noProductPill}
          </span>
        </div>
      </header>

      {variant === 'B' ? (
        <MarketingSceneVariantB
          ws={ws}
          onOpenCatalog={() => setCatalogOpen(true)}
          onZoom={setLightbox}
          english={english}
        />
      ) : variant === 'C' ? (
        <MarketingSceneVariantC
          ws={ws}
          onOpenCatalog={() => setCatalogOpen(true)}
          onZoom={setLightbox}
          english={english}
        />
      ) : (
        <MarketingSceneVariantA
          ws={ws}
          onOpenCatalog={() => setCatalogOpen(true)}
          onZoom={setLightbox}
          english={english}
        />
      )}

      <CatalogPhotosDialog
        open={catalogOpen}
        onClose={() => setCatalogOpen(false)}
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

      <PrototypeSwitcher
        current={variant}
        onChange={handleVariantChange}
        dialogOpen={catalogOpen || Boolean(lightbox)}
        english={english}
        t={t}
      />
    </div>
  );
}

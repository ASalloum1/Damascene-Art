import { useEffect, useMemo, useState } from 'react';
import { Crown, Maximize2, Sparkles } from 'lucide-react';
import { useAuthPreferences } from './authPreferencesContext.js';
import { GalleryLightbox } from './ProductGalleryGrid.jsx';
import styles from './ProductGalleryViewer.module.css';

export default function ProductGalleryViewer({ images = [], fallbackImage, productName }) {
  const { preferences } = useAuthPreferences();
  const english = preferences.language === 'en';
  const gallery = useMemo(() => {
    const source = Array.isArray(images) && images.length ? images : (fallbackImage ? [{ image_url: fallbackImage, is_primary: true }] : []);
    return source.map((image, index) => ({
      id: String(image.id ?? `image-${index}`),
      url: image.image_url || image.image_path || image.url || fallbackImage || '',
      label: `${english ? 'Photo' : 'الصورة'} ${index + 1}`,
      source: image.source ?? 'uploaded',
      isPrimary: Boolean(image.is_primary ?? image.isPrimary ?? index === 0),
    })).filter((image) => image.url);
  }, [english, fallbackImage, images]);
  const [selectedId, setSelectedId] = useState(() => gallery[0]?.id ?? null);
  const [lightboxId, setLightboxId] = useState(null);
  const selected = gallery.find((image) => image.id === selectedId) ?? gallery[0];

  useEffect(() => {
    if (!gallery.some((image) => image.id === selectedId)) setSelectedId(gallery[0]?.id ?? null);
    if (lightboxId && !gallery.some((image) => image.id === lightboxId)) setLightboxId(null);
  }, [gallery, lightboxId, selectedId]);

  if (!selected) return null;

  return (
    <section className={styles.gallery} lang={english ? 'en' : 'ar'} dir={english ? 'ltr' : 'rtl'} data-auth-theme={preferences.theme} aria-label={english ? 'Product photo gallery' : 'معرض صور المنتج'}>
      <button
        type="button"
        className={styles.mainButton}
        onClick={() => setLightboxId(selected.id)}
        aria-label={english ? 'Zoom product photo' : 'تكبير صورة المنتج'}
      >
        <img src={selected.url} alt={productName || selected.label} />
        {selected.isPrimary ? <span className={styles.primaryChip}><Crown size={11} aria-hidden="true" />{english ? 'Primary' : 'الأساسية'}</span> : null}
        {selected.source === 'marketing_scene' ? <span className={styles.sceneChip}><Sparkles size={11} aria-hidden="true" />{english ? 'Marketing Scene' : 'مشهد تسويقي'}</span> : null}
        <span className={styles.zoomHint}><Maximize2 size={12} aria-hidden="true" /><span>{english ? 'Zoom' : 'تكبير'}</span></span>
      </button>
      {gallery.length > 1 ? (
        <div className={styles.thumbnails} aria-label={english ? 'Product photo gallery' : 'معرض صور المنتج'}>
          {gallery.map((image, index) => (
            <button
              key={image.id}
              type="button"
              className={styles.thumbnail}
              aria-pressed={selected.id === image.id}
              aria-label={`${english ? 'Photo' : 'الصورة'} ${index + 1}`}
              title={`${english ? 'Photo' : 'الصورة'} ${index + 1}`}
              onClick={() => setSelectedId(image.id)}
            >
              <img src={image.url} alt="" />
              {image.isPrimary ? <span className={styles.thumbnailPrimary} aria-hidden="true"><Crown size={9} /></span> : null}
            </button>
          ))}
        </div>
      ) : null}
      {lightboxId ? (
        <GalleryLightbox
          images={gallery}
          imageId={lightboxId}
          onClose={() => setLightboxId(null)}
          onSelect={(id) => { setSelectedId(id); setLightboxId(id); }}
          english={english}
          title={productName || (english ? 'Product Photos' : 'صور المنتج')}
        />
      ) : null}
    </section>
  );
}

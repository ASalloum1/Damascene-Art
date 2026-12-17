// #282 / 17.2: review both confirmations on the real staff grid. All edits stay in memory.
import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import './styles/tokens.css';
import './styles/global.css';
import Modal from './components/ui/Modal.jsx';
import Button from './components/ui/Button.jsx';
import { AuthPreferencesProvider, AuthPreferenceControls } from '../../shared/AuthPreferences.jsx';
import { useAuthPreferences } from '../../shared/authPreferencesContext.js';
import ProductGalleryGrid from '../../shared/ProductGalleryGrid.jsx';
import { imagesFromProductGallery } from '../../shared/productGallery.mjs';
import styles from './GalleryPrototype.module.css';

const product = import.meta.env.GALLERY_PREVIEW;

export function GalleryPrototype() {
  const { preferences } = useAuthPreferences();
  const english = preferences.language === 'en';
  const [images, setImages] = useState(() => imagesFromProductGallery(product.images));
  const [open, setOpen] = useState(true);
  useEffect(() => {
    document.body.dataset.authTheme = preferences.theme;
    document.documentElement.lang = preferences.language;
    document.documentElement.dir = english ? 'ltr' : 'rtl';
  }, [preferences, english]);
  return (
    <>
      <header className={styles.header}>
        <AuthPreferenceControls />
        <Button onClick={() => setOpen(true)}>{english ? 'Product photos' : 'صور المنتج'}</Button>
      </header>
      <Modal isOpen={open} onClose={() => setOpen(false)} size="lg" variant="approved-restock"
        dir={english ? 'ltr' : 'rtl'} theme={preferences.theme} closeLabel={english ? 'Close' : 'إغلاق'}
        title={<>{english ? 'Edit Product & Photos' : 'تعديل المنتج وصوره'} · <bdi>{product.name}</bdi></>}>
        <ProductGalleryGrid images={images} onChange={setImages} productName={product.name}
          title={english ? 'Manage Product Photos' : 'إدارة صور المنتج'} />
      </Modal>
    </>
  );
}

if (import.meta.env.DEV && product) {
  createRoot(document.getElementById('root')).render(
    <AuthPreferencesProvider scope="staff"><GalleryPrototype /></AuthPreferencesProvider>,
  );
}

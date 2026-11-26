// Illustrative externally hosted photos, not actual merchant uploads.
import mosaicPhoto from '../assets/mosaic-box-prototype.png';
export const prototypePhoto = item => item.image || ((item.family === 'jasmine-incense' || item.id?.startsWith('ADD-'))
  ? 'https://www.atelier-mayer.com/cdn/shop/products/AM_4953.jpg?v=1666081085'
  : item.family === 'mosaic-box' ? mosaicPhoto : 'https://shivshaktiarts.in/cdn/shop/products/1_79b5b8b8-5561-40fa-9eb0-df49a9329d11.jpg?v=1638862084');
export const quantityLabel = (value, lang = 'ar') => {
  const num = new Intl.NumberFormat('en-US').format(value ?? 0);
  return lang === 'en' ? `${num} pcs` : `${num} قطعة`;
};


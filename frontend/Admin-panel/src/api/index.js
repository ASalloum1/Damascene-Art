// API surface for product images: the real Laravel client only. Gallery editors import
// `productImagesApi.js` directly; this barrel remains for the legacy `ProductImagesManager`.
export { upload, patch, deleteImage, reorder, setCover, list, setPrimary } from './productImagesApi.js';

// Spec §3.2 destructures `delete: deleteImage` from the impl. JavaScript
// doesn't allow `delete` as a binding, but it can be re-exported as one.
export { deleteImage as delete } from './productImagesApi.js';

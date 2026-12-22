import { API_CONFIG } from '../../config/api.config.js';
import { fetchImageFile, galleryImages } from '../../utils/imageUrl.js';
import { CONTACT_COPY, t } from './contactCopy.js';

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
export const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

/** Only the catalog can supply the image URL, never a contact query parameter. */
export async function loadProductPhoto(productId, signal) {
  try {
    const response = await fetch(API_CONFIG.BASE_URL + API_CONFIG.ENDPOINTS.productDetails, {
      method: 'POST',
      headers: API_CONFIG.DEFAULT_HEADERS,
      body: JSON.stringify({ product_id: Number(productId) }),
      signal,
    });
    if (!response.ok) return null;
    const { data } = await response.json();
    const [url] = galleryImages(data.product);
    if (!url || signal.aborted) return null;
    return checkImage(await fetchImageFile(url, signal, 'product')).file;
  } catch {
    // The attachment is optional. Leave the normal picker available.
    return null;
  }
}

/** The image the customer picked, or an error message when it cannot be sent. */
export function checkImage(file, english) {
  if (!file) return { file: null, error: '' };
  if (!IMAGE_TYPES.includes(file.type)) return { file: null, error: t(CONTACT_COPY.imageType, english) };
  if (file.size > MAX_IMAGE_BYTES) return { file: null, error: t(CONTACT_COPY.imageTooLarge, english) };
  return { file, error: '' };
}

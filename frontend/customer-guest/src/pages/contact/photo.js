import { CONTACT_COPY, t } from './contactCopy.js';

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
export const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

/** The image the customer picked, or an error message when it cannot be sent. */
export function checkImage(file, english) {
  if (!file) return { file: null, error: '' };
  if (!IMAGE_TYPES.includes(file.type)) return { file: null, error: t(CONTACT_COPY.imageType, english) };
  if (file.size > MAX_IMAGE_BYTES) return { file: null, error: t(CONTACT_COPY.imageTooLarge, english) };
  return { file, error: '' };
}

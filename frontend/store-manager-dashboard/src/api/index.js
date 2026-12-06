// API surface for product images: the real staff-session client. The in-memory mock is no
// longer selectable (#131 wires every gallery window to the backend routes).

import * as realApi from './productImagesApi.js';

export const upload = realApi.upload;
export const patch = realApi.patch;
export const deleteImage = realApi.deleteImage;
export const reorder = realApi.reorder;
export const setCover = realApi.setCover;

// Spec §3.2 destructures `delete: deleteImage` from the impl. JavaScript
// doesn't allow `delete` as a binding, but it can be re-exported as one.
export { deleteImage as delete };

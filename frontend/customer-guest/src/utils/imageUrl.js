// Resolve possibly-relative image URLs returned by the backend against the
// configured API base URL.
//
// The backend returns image paths as either absolute URLs (mock data uses
// Picsum, real backend may occasionally return a CDN URL) or as relative
// "/storage/..." paths. The frontend should never have to care which it
// got — call this helper at the render site and you get a usable src.
//
// Trailing slashes on BASE_URL are stripped so concatenation is safe; if
// the path is missing a leading slash we add one.

import { API_CONFIG } from '../config/api.config.js';

// Hoisted to module scope so we don't rebuild the regex on every call.
const ABSOLUTE_URL_RE = /^(https?:|data:|blob:)/;

function getAssetBase() {
  const rawBase = String(API_CONFIG.BASE_URL || '').replace(/\/+$/, '');
  if (!rawBase) return '';
  try {
    return new URL(rawBase).origin;
  } catch {
    return rawBase;
  }
}

function joinWithAssetBase(pathname, search = '') {
  const assetBase = getAssetBase();
  if (!assetBase) return `${pathname}${search}`;
  return `${assetBase}${pathname.startsWith('/') ? '' : '/'}${pathname}${search}`;
}

/**
 * Resolve a possibly-relative image URL against the API base URL.
 *
 * Behavior matrix (the 11 contract cases):
 *   1.  null                         → null
 *   2.  undefined                    → null
 *   3.  '' (empty string)            → null
 *   4.  'https://x.com/a.jpg'        → 'https://x.com/a.jpg'
 *   5.  'http://x.com/a.jpg'         → 'http://x.com/a.jpg'
 *   6.  'data:image/png;base64,...'  → returned as-is
 *   7.  'blob:http://...'            → returned as-is
 *   8.  '/storage/products/1.jpg'    → '<BASE_URL>/storage/products/1.jpg'
 *   9.  'storage/products/1.jpg'     → '<BASE_URL>/storage/products/1.jpg'
 *   10. BASE_URL with trailing '/'   → trailing slash stripped before join
 *   11. path without leading '/'     → leading '/' inserted
 *
 * @param {string|null|undefined} url
 * @returns {string|null}
 */
export function resolveImageUrl(url) {
  if (!url) return null;
  if (ABSOLUTE_URL_RE.test(url)) {
    if (!url.startsWith('http')) return url;

    try {
      const parsed = new URL(url);
      if (parsed.pathname.startsWith('/storage/')) {
        return joinWithAssetBase(parsed.pathname, parsed.search);
      }
      return url;
    } catch {
      return url;
    }
  }

  const normalizedPath =
    url.startsWith('/storage/') || url.startsWith('storage/')
      ? url
      : `/storage/${String(url).replace(/^\/+/, '')}`;

  return joinWithAssetBase(normalizedPath);
}

export function galleryImages(product) {
  const paths = Array.isArray(product.images) ? product.images : [];
  const images = paths.filter((path) => typeof path === 'string' && path.trim())
    .map((path) => resolveImageUrl(path.trim()));
  if (images.length) return [...new Set(images)];
  const legacy = typeof product.image === 'string' && product.image.trim();
  return legacy ? [resolveImageUrl(legacy)] : [];
}

/** Turn a resolved image URL into an ordinary, removable form attachment. */
export async function fetchImageFile(url, signal, fallbackName) {
  const response = await fetch(url, { signal, headers: { 'ngrok-skip-browser-warning': 'true' } });
  if (!response.ok || !response.headers.get('content-type')?.startsWith('image/')) return null;
  const blob = await response.blob();
  if (signal.aborted || !blob.size) return null;
  const path = new URL(url, 'http://x').pathname;
  const base = path.split('/').pop() || fallbackName;
  return new File([blob], base.includes('.') ? base : `${base}.jpg`, { type: blob.type });
}

export default resolveImageUrl;

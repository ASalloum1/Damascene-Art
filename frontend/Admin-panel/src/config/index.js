// Runtime config — read from Vite env at build time.
//
// VITE_API_BASE_URL is the origin (and optional path prefix) of the Laravel
// backend. Trailing slashes are stripped so callers can safely concatenate
// paths that begin with "/". When unset or blank it falls back to the local
// `php artisan serve` address, the same default the customer site uses.

export const DEFAULT_API_BASE_URL = 'http://127.0.0.1:8000';

export const staffSessionPreview = import.meta.env.VITE_STAFF_SESSION_PREVIEW !== 'false';
const raw = staffSessionPreview ? '' : (import.meta.env.VITE_API_BASE_URL || DEFAULT_API_BASE_URL);

export const apiBaseUrl = String(raw).replace(/\/+$/, '');

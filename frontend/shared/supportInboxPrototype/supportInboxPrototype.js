// PROTOTYPE ONLY (#230 support tab). Three layouts of the «دعم الزبائن» tab and three
// photo controls for its «محادثة دعم جديدة» form, in development builds only:
//   ?variant=A|B|C       the tab's layout
//   ?photo=A|B|C         the start form's photo control (each layout has a default)
//   ?photo-state=...     forces a photo state for review
// Without `?variant=` the Messages page renders exactly as before.

import { useEffect, useSyncExternalStore } from 'react';

export const LAYOUTS = [
  { key: 'A', photo: 'B', name: { ar: 'الكتابة في المساحة الكبيرة', en: 'Compose in the reading pane' } },
  { key: 'B', photo: 'C', name: { ar: 'صندوق مرتّب حسب الاستلام', en: 'Inbox grouped by claim' } },
  { key: 'C', photo: 'A', name: { ar: 'تفاصيل في عمود جانبي', en: 'Details side column' } },
];

export const PHOTO_CONTROLS = [
  { key: 'A', name: { ar: 'زر بجانب الرسالة', en: 'Button beside the message' } },
  { key: 'B', name: { ar: 'الصورة داخل صندوق الرسالة', en: 'Photo inside the message box' } },
  { key: 'C', name: { ar: 'حقل صورة بالسحب والإفلات', en: 'Drop-zone field' } },
];

export const FORCED_STATES = {
  live: ['تفاعلي', 'Interactive'],
  'with-photo': ['مع صورة تجريبية', 'With a sample photo'],
  'too-large': ['صورة أكبر من 5 ميغابايت', 'Photo over 5 MB'],
  sending: ['جارٍ البدء', 'Starting'],
};

const CHANGE_EVENT = 'support-inbox-prototype-change';

function subscribeToUrl(onChange) {
  window.addEventListener('popstate', onChange);
  window.addEventListener(CHANGE_EVENT, onChange);
  return () => {
    window.removeEventListener('popstate', onChange);
    window.removeEventListener(CHANGE_EVENT, onChange);
  };
}

const readSearch = () => window.location.search;
const readServerSearch = () => '';

/** Updates one search parameter without a navigation, so the host app keeps its route. */
export function setPrototypeParam(name, value) {
  const url = new URL(window.location.href);
  if (value) url.searchParams.set(name, value);
  else url.searchParams.delete(name);
  window.history.replaceState(window.history.state, '', url);
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

/** @returns {null | { layout: 'A'|'B'|'C', photo: 'A'|'B'|'C', state: keyof FORCED_STATES }} */
export function useSupportInboxPrototype() {
  const search = useSyncExternalStore(subscribeToUrl, readSearch, readServerSearch);
  if (!import.meta.env.DEV) return null;
  const params = new URLSearchParams(search);
  const layout = LAYOUTS.find((l) => l.key === (params.get('variant') ?? '').toUpperCase());
  if (!layout) return null;
  const photoParam = (params.get('photo') ?? '').toUpperCase();
  const photo = PHOTO_CONTROLS.some((p) => p.key === photoParam) ? photoParam : layout.photo;
  const state = params.get('photo-state') ?? 'live';
  return { layout: layout.key, photo, state: state in FORCED_STATES ? state : 'live' };
}

/** A stand-in photo drawn on a canvas, so the "with photo" state needs no committed file. */
function makeSamplePhoto() {
  return new Promise((resolve) => {
    const canvas = document.createElement('canvas');
    canvas.width = 1200;
    canvas.height = 900;
    const ctx = canvas.getContext('2d');
    const gradient = ctx.createLinearGradient(0, 0, 1200, 900);
    gradient.addColorStop(0, '#1a1f3a');
    gradient.addColorStop(1, '#c8a45a');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 1200, 900);
    ctx.fillStyle = 'rgba(255, 248, 240, 0.85)';
    ctx.font = '700 64px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('PROTOTYPE SAMPLE PHOTO', 600, 470);
    canvas.toBlob((blob) => {
      resolve(new File([blob], 'brass-tray-engraving-detail-before-repair.jpg', { type: 'image/jpeg' }));
    }, 'image/jpeg', 0.9);
  });
}

/** Applies `?photo-state=` to the start form's photo state. */
export function useForcedPhotoState(prototype, photo) {
  const state = prototype?.state ?? 'live';
  const { attach, showError, clear } = photo;
  useEffect(() => {
    let cancelled = false;
    if (state === 'with-photo' || state === 'sending') {
      makeSamplePhoto().then((file) => {
        if (!cancelled) attach(file);
      });
    } else if (state === 'too-large') {
      clear();
      showError({ kind: 'size', bytes: 7.4 * 1024 * 1024 });
    } else {
      clear();
    }
    return () => {
      cancelled = true;
    };
  }, [state, attach, showError, clear]);
}

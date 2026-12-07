// HistoryStrip — session-only thumbnail strip below the ResultPanel.
//
// Behavior (SCENE_GENERATION_BUILD_SPEC.md §11.2 lines 1192-1193, §11.3):
//   - After every successful generation, the previously-current result is
//     prepended to `history` (handled by the page).
//   - History is capped at 6 items; oldest are dropped (handled by the
//     page).
//   - Clicking a thumbnail restores that item as `currentResult` — no
//     re-fetch, the image_url is already present.
//   - Wiped on refresh / unmount (history is page-state only, never
//     persisted).
//
// This component is presentation-only: receives `items` and an
// `onRestore(item)` callback.
//
// Keyboard contract (roving tabindex):
//   - One thumbnail at a time has `tabindex=0`; others are `-1`.
//   - ArrowRight / ArrowLeft move focus to the next / previous thumbnail.
//     Direction is mirrored under `dir="rtl"` (the page sets `dir="rtl"`),
//     so visually-right always advances forward in the visual flow.
//   - Home focuses the first thumbnail; End focuses the last.
//   - Enter / Space activate the focused thumbnail (browser default).
//
// `aria-keyshortcuts` advertises the supported chord set on the row container.

import { useEffect, useRef, useState } from 'react';
import { resolveImageUrl } from '../../../utils/imageUrl.js';
import { sceneEditorCopy } from '../sceneEditorCopy.js';
import styles from '../SceneEditor.module.css';

function getIsRtl() {
  if (typeof document === 'undefined') return false;
  const dir =
    document.documentElement.getAttribute('dir') ||
    document.body?.getAttribute?.('dir') ||
    '';
  return dir === 'rtl';
}

export function HistoryStrip({ items = [], onRestore, t = sceneEditorCopy(false) }) {
  const [focusedIdx, setFocusedIdx] = useState(0);
  const buttonRefs = useRef([]);

  // Keep refs array bounded to the current items length whenever the list
  // changes; do not mutate during render to avoid cascading renders.
  useEffect(() => {
    buttonRefs.current = buttonRefs.current.slice(0, items.length);
  }, [items.length]);

  // If the list shrank past the roving tab stop, pull it back to the last
  // item. Done during render so no frame is painted without a tab stop.
  const lastIdx = Math.max(0, items.length - 1);
  if (focusedIdx > lastIdx) {
    setFocusedIdx(lastIdx);
  }

  if (!items.length) return null;

  const focusAt = (idx) => {
    const clamped = Math.max(0, Math.min(items.length - 1, idx));
    setFocusedIdx(clamped);
    const btn = buttonRefs.current[clamped];
    if (btn && typeof btn.focus === 'function') btn.focus();
  };

  const handleKeyDown = (e) => {
    if (
      e.key !== 'ArrowRight' &&
      e.key !== 'ArrowLeft' &&
      e.key !== 'Home' &&
      e.key !== 'End'
    ) {
      return;
    }
    e.preventDefault();
    const isRtl = getIsRtl();
    if (e.key === 'Home') {
      focusAt(0);
      return;
    }
    if (e.key === 'End') {
      focusAt(items.length - 1);
      return;
    }
    // Arrow keys: under RTL, ArrowLeft visually advances forward.
    const advanceForward =
      (e.key === 'ArrowRight' && !isRtl) || (e.key === 'ArrowLeft' && isRtl);
    if (advanceForward) {
      focusAt(focusedIdx + 1);
    } else {
      focusAt(focusedIdx - 1);
    }
  };

  return (
    <section className={styles.historyStrip} aria-label={t.historyRegion}>
      <h3 className={styles.historyTitle}>{t.historyTitle}</h3>
      <div
        className={styles.historyRow}
        role="toolbar"
        aria-label={t.historyTitle}
        aria-keyshortcuts="ArrowLeft ArrowRight Home End"
        onKeyDown={handleKeyDown}
      >
        {items.map((item, idx) => {
          const src = resolveImageUrl(item.image_url) || item.image_url;
          return (
            <button
              type="button"
              key={item.id ?? item.image_url}
              ref={(el) => {
                buttonRefs.current[idx] = el;
              }}
              className={styles.historyThumb}
              onClick={() => onRestore?.(item)}
              onFocus={() => setFocusedIdx(idx)}
              tabIndex={idx === focusedIdx ? 0 : -1}
              aria-label={t.restore}
            >
              <img
                src={src}
                alt=""
                className={styles.historyThumbImg}
                loading="lazy"
              />
            </button>
          );
        })}
      </div>
    </section>
  );
}

export default HistoryStrip;

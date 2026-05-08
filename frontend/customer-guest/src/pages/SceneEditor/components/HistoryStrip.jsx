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

import { resolveImageUrl } from '../../../utils/imageUrl.js';
import styles from '../SceneEditor.module.css';

export function HistoryStrip({ items = [], onRestore }) {
  if (!items.length) return null;
  return (
    <section className={styles.historyStrip} aria-label="السجل المؤقت">
      <h3 className={styles.historyTitle}>المحاولات السابقة</h3>
      <div className={styles.historyRow}>
        {items.map((item) => {
          const src = resolveImageUrl(item.image_url) || item.image_url;
          return (
            <button
              type="button"
              key={item.id ?? item.image_url}
              className={styles.historyThumb}
              onClick={() => onRestore?.(item)}
              aria-label="استعادة هذه النتيجة"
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

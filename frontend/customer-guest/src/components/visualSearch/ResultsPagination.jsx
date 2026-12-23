import { useMemo } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { DEFAULT_VISUAL_SEARCH_COPY } from './visualSearchCopy.js';
import styles from './ResultsPagination.module.css';

function buildPageStrip(page, totalPages) {
  if (totalPages <= 1) return [];
  if (totalPages <= 5) {
    return Array.from({ length: totalPages }, (_, i) => i + 1);
  }
  const pages = new Set([
    1,
    totalPages,
    page,
    page - 1,
    page + 1,
    page - 2,
    page + 2,
  ]);
  const filtered = [...pages]
    .filter((p) => p >= 1 && p <= totalPages)
    .sort((a, b) => a - b);
  const out = [];
  for (let i = 0; i < filtered.length; i++) {
    out.push(filtered[i]);
    if (i < filtered.length - 1 && filtered[i + 1] - filtered[i] > 1) {
      out.push('ellipsis');
    }
  }
  return out;
}

export function ResultsPagination({ page, totalPages, onPageChange, copy = DEFAULT_VISUAL_SEARCH_COPY }) {
  const strip = useMemo(() => buildPageStrip(page, totalPages), [page, totalPages]);

  if (totalPages <= 1) return null;

  // "Previous" points toward the reading start: right in Arabic, left in English.
  const PreviousIcon = copy.dir === 'rtl' ? ChevronRight : ChevronLeft;
  const NextIcon = copy.dir === 'rtl' ? ChevronLeft : ChevronRight;

  return (
    <nav className={styles.pagination} aria-label={copy.pagination}>
      <button
        type="button"
        className={styles.pageBtn}
        onClick={() => onPageChange(page - 1)}
        disabled={page <= 1}
        aria-label={copy.previousPage}
      >
        <PreviousIcon size={16} aria-hidden="true" />
      </button>

      {strip.map((p, i) =>
        p === 'ellipsis' ? (
          <span key={`ell-${i}`} className={styles.ellipsis} aria-hidden="true">
            …
          </span>
        ) : (
          <button
            type="button"
            key={p}
            className={
              p === page
                ? `${styles.pageBtn} ${styles.pageBtnActive} centred-digits`
                : `${styles.pageBtn} centred-digits`
            }
            onClick={() => onPageChange(p)}
            aria-current={p === page ? 'page' : undefined}
            aria-label={copy.pageLabel(p)}
          >
            {p}
          </button>
        )
      )}

      <button
        type="button"
        className={styles.pageBtn}
        onClick={() => onPageChange(page + 1)}
        disabled={page >= totalPages}
        aria-label={copy.nextPage}
      >
        <NextIcon size={16} aria-hidden="true" />
      </button>
    </nav>
  );
}

export default ResultsPagination;

// PROTOTYPE ONLY (#245, decision 8د). The board's six stage columns stay in one row when
// they do not fit: the row scrolls sideways instead of wrapping into two rows of three,
// which the owner turned down. While the row overflows, a stage strip above it names
// every stage with its count, marks the ones in view, jumps to any of them, and steps
// to the previous or next hidden column; the edge with more columns fades out. The row
// takes the keyboard's arrow keys once focused, and the trackpad's sideways swipe.
// Where all six columns fit, nothing here shows and the approved layout is unchanged.

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { formatNumber, shortStatusLabel, statusLabel } from './requestsModel.js';
import s from './BoardScroller.module.css';

const IN_VIEW = 0.6;
const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const isRtl = (element) => getComputedStyle(element).direction === 'rtl';

/** Which columns are in view, and whether the row overflows at all. */
function useColumnsInView(rowRef, keys) {
  const [inView, setInView] = useState(() => new Set());
  const [overflowing, setOverflowing] = useState(false);
  const keyList = keys.join(',');

  useLayoutEffect(() => {
    const row = rowRef.current;
    if (!row) return undefined;
    const measure = () => setOverflowing(row.scrollWidth > row.clientWidth + 1);
    measure();
    // The row's own box can keep its size while its columns grow (styles and fonts
    // arriving), so watch the columns too.
    const resize = new ResizeObserver(measure);
    resize.observe(row);
    for (const column of row.querySelectorAll(':scope > [data-status]')) resize.observe(column);
    return () => resize.disconnect();
  }, [rowRef, keyList]);

  useEffect(() => {
    const row = rowRef.current;
    if (!row) return undefined;
    const ratios = new Map();
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) ratios.set(entry.target.dataset.status, entry.intersectionRatio);
      setInView(new Set([...ratios].filter(([, ratio]) => ratio >= IN_VIEW).map(([key]) => key)));
    }, { root: row, threshold: [0, 0.25, IN_VIEW, 0.85, 1] });
    for (const column of row.querySelectorAll(':scope > [data-status]')) observer.observe(column);
    return () => observer.disconnect();
  }, [rowRef, keyList]);

  return { inView, overflowing };
}

/**
 * Scrolls the row so the column lines up with the row's start edge ('start') or end
 * edge ('end'). Measured from the boxes, so it works the same in RTL and LTR.
 */
function scrollColumn(row, key, edge) {
  const column = row.querySelector(`:scope > [data-status="${key}"]`);
  if (!column) return;
  const rowBox = row.getBoundingClientRect();
  const box = column.getBoundingClientRect();
  const rtl = isRtl(row);
  const toStart = rtl ? box.right - rowBox.right : box.left - rowBox.left;
  const toEnd = rtl ? box.left - rowBox.left : box.right - rowBox.right;
  row.scrollBy({ left: edge === 'end' ? toEnd : toStart, behavior: reducedMotion() ? 'auto' : 'smooth' });
}

/**
 * @param columns `[{ column, items }]` in board order
 * @param children the row's columns, each with `data-status`
 */
export default function BoardScroller({ columns, english, rowClassName, children }) {
  const rowRef = useRef(null);
  const stripRef = useRef(null);
  const keys = columns.map(({ column }) => column);
  const { inView, overflowing } = useColumnsInView(rowRef, keys);
  const first = keys.findIndex((key) => inView.has(key));
  const last = keys.findLastIndex((key) => inView.has(key));
  const moreBefore = overflowing && first > 0;
  const moreAfter = overflowing && last >= 0 && last < keys.length - 1;
  const Before = english ? ChevronLeft : ChevronRight;
  const After = english ? ChevronRight : ChevronLeft;
  const t = (ar, en) => (english ? en : ar);

  const jump = useCallback((key, edge = 'start') => {
    if (rowRef.current) scrollColumn(rowRef.current, key, edge);
  }, []);

  // Keep the first stage in view inside the strip when the strip itself scrolls (phones).
  useEffect(() => {
    const strip = stripRef.current;
    if (!strip || first < 0) return;
    const chip = strip.querySelector(`[data-stage="${keys[first]}"]`);
    if (!chip) return;
    const stripBox = strip.getBoundingClientRect();
    const box = chip.getBoundingClientRect();
    if (box.left < stripBox.left || box.right > stripBox.right) {
      strip.scrollBy({ left: box.left - stripBox.left - (stripBox.width - box.width) / 2, behavior: reducedMotion() ? 'auto' : 'smooth' });
    }
  }, [first, keys]);

  const shown = keys.filter((key) => inView.has(key));
  const summary = shown.length
    ? t(
      `ظاهر ${formatNumber(shown.length, false)} من ${formatNumber(keys.length, false)} مراحل`,
      `Showing ${shown.length} of ${keys.length} stages`,
    )
    : '';

  return (
    <div className={s.wrap} data-overflowing={overflowing ? '' : undefined}>
      {overflowing ? (
        <nav className={s.nav} aria-label={t('مراحل اللوحة', 'Board stages')}>
          <button
            type="button"
            className={s.step}
            disabled={!moreBefore}
            onClick={() => jump(keys[first - 1], 'start')}
            aria-label={moreBefore ? t(`المرحلة السابقة: ${statusLabel(keys[first - 1], false)}`, `Previous stage: ${statusLabel(keys[first - 1], true)}`) : t('المرحلة السابقة', 'Previous stage')}
          >
            <Before size={18} aria-hidden="true" />
          </button>
          <ol ref={stripRef} className={s.strip}>
            {columns.map(({ column, items }) => (
              <li key={column}>
                <button
                  type="button"
                  className={s.chip}
                  data-stage={column}
                  data-in-view={inView.has(column) ? '' : undefined}
                  aria-current={inView.has(column) ? 'true' : undefined}
                  title={statusLabel(column, english)}
                  onClick={() => jump(column, 'start')}
                >
                  <span className={s.chipDot} aria-hidden="true" />
                  <span className={s.chipName}>{shortStatusLabel(column, english)}</span>
                  <span className={s.chipCount}>{formatNumber(items.length, english)}</span>
                </button>
              </li>
            ))}
          </ol>
          <button
            type="button"
            className={s.step}
            disabled={!moreAfter}
            onClick={() => jump(keys[last + 1], 'end')}
            aria-label={moreAfter ? t(`المرحلة التالية: ${statusLabel(keys[last + 1], false)}`, `Next stage: ${statusLabel(keys[last + 1], true)}`) : t('المرحلة التالية', 'Next stage')}
          >
            <After size={18} aria-hidden="true" />
          </button>
          <p className={s.summary} aria-live="polite">{summary}</p>
        </nav>
      ) : null}
      <div className={s.frame} data-more-before={moreBefore ? '' : undefined} data-more-after={moreAfter ? '' : undefined}>
        <div
          ref={rowRef}
          className={rowClassName}
          // Focusable only while it scrolls, so the arrow keys move it sideways.
          tabIndex={overflowing ? 0 : undefined}
          role={overflowing ? 'region' : undefined}
          aria-label={overflowing ? t('أعمدة المراحل، مرّر أفقياً', 'Stage columns, scroll sideways') : undefined}
        >
          {children}
        </div>
        <span className={s.fadeBefore} aria-hidden="true" />
        <span className={s.fadeAfter} aria-hidden="true" />
      </div>
    </div>
  );
}

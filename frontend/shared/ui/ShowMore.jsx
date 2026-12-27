import { focusWasLost } from '../focusWasLost.js';
import Button from './Button.jsx';
import { toLatinNum } from './latin.mjs';
import s from './ShowMore.module.css';

/**
 * The rest of a list, a page at a time, under its rows. Each row carries `data-row` with its id.
 *
 * @param {ReturnType<import('../useRowPages.js').default>} pages
 * @param {number} [index] — which of its lists
 */
export default function ShowMore({ pages, index = 0, english }) {
  const tx = (ar, en) => (english ? en : ar);
  const { rows, page } = pages.lists[index];
  if (!page.next_cursor) return null;
  const left = toLatinNum(page.remaining);

  async function show() {
    const last = String(rows.at(-1).id);
    await pages.more(index);
    // With the last page the button goes: on to the first row that it brought.
    requestAnimationFrame(() => {
      if (!focusWasLost()) return;
      const shown = [...document.querySelectorAll('[data-row]')];
      shown[shown.findIndex((row) => row.dataset.row === last) + 1]?.querySelector('button:enabled')?.focus();
    });
  }

  return (
    <div className={s.more}>
      {pages.stuck === index ? <p role="alert">{tx('تعذّر تحميل المزيد. أعد المحاولة.', 'Could not load more. Try again.')}</p> : null}
      <Button variant="outline" loading={pages.turning === index} disabled={pages.busy} onClick={show}>{tx(`عرض المزيد (بقي ${left})`, `Show more (${left} left)`)}</Button>
    </div>
  );
}

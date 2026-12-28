import { useEffect, useRef } from 'react';
import { Tabs as Strip } from '@base-ui/react/tabs';
import { toLatinNum } from './latin.mjs';
import styles from './Tabs.module.css';

const EDGE = 40;

/** Where a strip that is too long has more names: 'left', 'right', both or neither. */
function hiddenSides(strip) {
  const hidden = strip.scrollWidth - strip.clientWidth;
  const fromStart = Math.abs(strip.scrollLeft);
  const sides = [fromStart > 1 && 'start', fromStart < hidden - 1 && 'end'];
  if (getComputedStyle(strip).direction === 'rtl') sides.reverse();
  return ['left', 'right'].filter((_, i) => sides[i]).join(' ');
}

/**
 * Tabs — the parts of one page. They stand in one quiet box and the open one is raised in it. Arrows go by the reading
 * direction and open the part they reach.
 *
 * @param {Array<{id, label, count?, countNoun?, countLabel?, icon?, alert?}>} tabs — `count` is the number of rows behind the
 *   tab, as searched and filtered, or «—» while it loads; a zero is not written. `alert` marks it as work that waits, and
 *   `countNoun` («بانتظار القرار») stands after it, where the number alone would read as all the rows; on a phone only in
 *   the open tab
 * @param {string} activeTab
 * @param {function} onChange — (id) => void
 * @param {boolean} [small] — in a panel, a window or a card, or for the parts of an open part
 * @param {string} [label] — the strip's accessible name
 * @param {function} [panelId] — (id) => DOM id of the part a tab shows; only the open tab names it
 * @param {function} [tabId] — (id) => DOM id of the tab, for the part's aria-labelledby
 * @param {React.ReactNode} [end] — what stands in the strip's row, up to the `PageActions` at its end
 */
export default function Tabs({ tabs = [], activeTab, onChange, small = false, label, panelId, tabId, end, className, children }) {
  const strip = useRef(null);
  // On a phone the strip scrolls: the open tab stands whole in sight, clear of the fading edge, however it was opened and
  // also when its number comes later.
  const numbers = tabs.map(({ count }) => count).join();
  useEffect(() => {
    const [box, tab] = [strip.current, strip.current?.querySelector('[aria-selected="true"]')].map((node) => node?.getBoundingClientRect());
    if (tab) strip.current.scrollLeft += Math.min(0, tab.left - box.left - EDGE) + Math.max(0, tab.right - box.right + EDGE);
  }, [activeTab, numbers]);
  useEffect(() => {
    const node = strip.current;
    const mark = () => { node.dataset.more = hiddenSides(node); };
    const sizes = new ResizeObserver(mark);
    sizes.observe(node);
    for (const tab of node.children) sizes.observe(tab);
    node.addEventListener('scroll', mark, { passive: true });
    return () => { sizes.disconnect(); node.removeEventListener('scroll', mark); };
  }, [tabs.length]);

  const list = (
    <div className={small ? `${styles.box} ${styles.small}` : styles.box}>
      <Strip.List ref={strip} className={styles.strip} aria-label={label} activateOnFocus>
        {tabs.map(({ id, label: name, count, countNoun, countLabel, icon: Icon, alert }) => (
          <Strip.Tab key={id} value={id} id={tabId?.(id)} className={styles.tab} aria-controls={id === activeTab ? panelId?.(id) : undefined}>
            {Icon ? <Icon size={16} strokeWidth={1.75} aria-hidden="true" /> : null}
            <span>{name}</span>
            {count !== undefined && count !== null && Number(count) !== 0
              ? <span className={alert ? `${styles.count} ${styles.alert}${countNoun ? '' : ' centred-digits'}` : styles.count} aria-label={countLabel}>{toLatinNum(count)}{countNoun ? <span className={styles.noun}> {countNoun}</span> : null}</span>
              : null}
          </Strip.Tab>
        ))}
      </Strip.List>
    </div>
  );
  return (
    <Strip.Root value={activeTab} onValueChange={(id) => onChange?.(id)} className={[styles.root, className].filter(Boolean).join(' ')}>
      {end ? <div className={styles.row}>{list}{end}</div> : list}
      {children}
    </Strip.Root>
  );
}

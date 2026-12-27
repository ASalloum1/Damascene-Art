import { useEffect, useRef } from 'react';
import { Tabs as Strip } from '@base-ui/react/tabs';
import { toLatinNum } from './latin.mjs';
import styles from './Tabs.module.css';

/**
 * Tabs — the parts of one page. An underlined word is the open part. Arrows go by the reading direction and open the
 * part they reach.
 *
 * @param {Array<{id, label, count?, icon?, badge?}>} tabs — `count` is a number (or «—» while it loads); `alert` marks
 *   it as work that waits
 * @param {string} activeTab
 * @param {function} onChange — (id) => void
 * @param {'pills'|'underline'} [variant='pills'] — the page's own strip, or a smaller second one inside a card
 * @param {string} [label] — the strip's accessible name
 * @param {function} [panelId] — (id) => DOM id of the part a tab shows; only the open tab names it
 * @param {function} [tabId] — (id) => DOM id of the tab, for the part's aria-labelledby
 * @param {React.ReactNode} [end] — a `PageActions` at the end of the page's own strip
 */
export default function Tabs({ tabs = [], activeTab, onChange, variant = 'pills', label, panelId, tabId, end, className, children }) {
  const strip = useRef(null);
  // On a phone the strip scrolls: the open tab stands whole in sight, however it was opened.
  useEffect(() => {
    const [box, tab] = [strip.current, strip.current?.querySelector('[aria-selected="true"]')].map((node) => node?.getBoundingClientRect());
    if (tab) strip.current.scrollLeft += Math.min(0, tab.left - box.left) + Math.max(0, tab.right - box.right);
  }, [activeTab]);

  const list = (
    <Strip.List ref={strip} className={variant === 'pills' ? styles.strip : styles.small} aria-label={label} activateOnFocus>
      {tabs.map(({ id, label: name, count, countLabel, icon: Icon, alert }) => (
        <Strip.Tab key={id} value={id} id={tabId?.(id)} className={styles.tab} aria-controls={id === activeTab ? panelId?.(id) : undefined}>
          {Icon ? <Icon size={16} strokeWidth={1.75} aria-hidden="true" /> : null}
          <span>{name}</span>
          {count !== undefined && count !== null
            ? <span className={alert ? `${styles.count} ${styles.alert} centred-digits` : styles.count} aria-label={countLabel}>{toLatinNum(count)}</span>
            : null}
        </Strip.Tab>
      ))}
    </Strip.List>
  );
  return (
    <Strip.Root value={activeTab} onValueChange={(id) => onChange?.(id)} className={[styles.root, className].filter(Boolean).join(' ')}>
      {end ? <div className={styles.row}>{list}{end}</div> : list}
      {children}
    </Strip.Root>
  );
}

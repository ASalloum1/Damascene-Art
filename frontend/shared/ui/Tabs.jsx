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
 */
export default function Tabs({ tabs = [], activeTab, onChange, variant = 'pills', label, panelId, tabId, className, children }) {
  return (
    <Strip.Root value={activeTab} onValueChange={(id) => onChange?.(id)} className={[styles.root, className].filter(Boolean).join(' ')}>
      <Strip.List className={variant === 'pills' ? styles.strip : styles.small} aria-label={label} activateOnFocus>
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
      {children}
    </Strip.Root>
  );
}

import look from '../../../../shared/tabLook.module.css';
import { useTabKeys } from '../../../../shared/useTabKeys.js';
import { toLatinNum } from '../../utils/formatters.js';
import styles from './Tabs.module.css';

/**
 * Tabs — horizontal tab navigation
 *
 * @param {Array<{id, label, count?}>} tabs
 * @param {string} activeTab — currently active tab id
 * @param {function} onChange — (id) => void
 * @param {'pills'|'underline'} [variant='pills'] — section tabs, or a second level under them
 * @param {string} [label] — the strip's accessible name
 * @param {function} [panelId] — (id) => DOM id of the panel that tab shows, when the page has one
 */
export default function Tabs({
  tabs = [],
  activeTab,
  onChange,
  variant = 'pills',
  label,
  panelId,
}) {
  const { listProps, tabProps } = useTabKeys({ active: activeTab, onSelect: onChange, panelId });
  const pills = variant === 'pills';
  return (
    <div
      {...listProps}
      className={[styles.container, styles[`variant-${variant}`]].join(' ')}
      aria-label={label}
      aria-orientation="horizontal"
    >
      {tabs.map((tab) => (
        <button
          key={tab.id}
          {...tabProps(tab.id)}
          className={[pills ? look.sectionTab : '', styles.tab].filter(Boolean).join(' ')}
        >
          <span className={styles.tabLabel}>{tab.label}</span>
          {tab.count !== undefined && tab.count !== null ? (
            <span className={`${look.count} ${styles.count}`}>{toLatinNum(tab.count)}</span>
          ) : null}
        </button>
      ))}
    </div>
  );
}

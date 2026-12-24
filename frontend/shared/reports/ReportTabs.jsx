import look from '../tabLook.module.css';
import { useTabKeys } from '../useTabKeys.js';
import styles from './parts.module.css';

const panelId = (id) => `report-panel-${id}`;

/**
 * The reports page's section tabs with the panel they show, for the three staff roles.
 *
 * @param {{ id: string, ar: string, en: string }[]} tabs
 * @param {string} active
 * @param {(id: string) => void} onSelect
 * @param {string} barClassName — the page's own tab bar
 */
export default function ReportTabs({ tabs, active, onSelect, english, barClassName, children }) {
  const { listProps, tabProps } = useTabKeys({ active, onSelect, panelId });
  return (
    <>
      <div {...listProps} className={barClassName} aria-label={english ? 'Report sections' : 'أقسام التقارير والإحصائيات'}>
        {tabs.map((tab) => (
          <button key={tab.id} {...tabProps(tab.id)} id={`report-tab-${tab.id}`} className={`${look.sectionTab} ${styles.sectionTab}`}>
            {english ? tab.en : tab.ar}
          </button>
        ))}
      </div>
      <div id={panelId(active)} role="tabpanel" aria-labelledby={`report-tab-${active}`} className={styles.sectionPanel}>
        {children}
      </div>
    </>
  );
}

import Tabs from '../ui/Tabs.jsx';
import styles from './parts.module.css';

const panelId = (id) => `report-panel-${id}`;

/**
 * The reports page's section tabs with the panel they show, for the three staff roles.
 *
 * @param {{ id: string, ar: string, en: string }[]} tabs
 * @param {string} active
 * @param {(id: string) => void} onSelect
 */
export default function ReportTabs({ tabs, active, onSelect, english, children }) {
  return (
    <>
      <Tabs
        tabs={tabs.map((tab) => ({ id: tab.id, label: english ? tab.en : tab.ar }))}
        activeTab={active}
        onChange={onSelect}
        panelId={panelId}
        tabId={(id) => `report-tab-${id}`}
        label={english ? 'Report sections' : 'أقسام التقارير والإحصائيات'}
      />
      <div id={panelId(active)} role="tabpanel" aria-labelledby={`report-tab-${active}`} className={styles.sectionPanel}>
        {children}
      </div>
    </>
  );
}

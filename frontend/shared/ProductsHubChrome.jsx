import { createContext, useContext, useState } from 'react';
import { createPortal } from 'react-dom';
import { ClipboardList, Package, Truck } from 'lucide-react';
import look from './tabLook.module.css';
import { useTabKeys } from './useTabKeys.js';
import styles from './ProductsHubChrome.module.css';

// Header and tabs approved in #86 (prototype commit 24c50983, ProductsManagementIntegrationPrototype).
const HeroActionsSlot = createContext(null);
const panelId = (tab) => `products-panel-${tab}`;
const TAB_ICONS = { catalog: Package, inventory: Package, warehouse: Package, transfers: Truck };

/** Renders the active tab's page actions inside the hub header. */
export function HubActions({ children }) {
  const slot = useContext(HeroActionsSlot);
  return slot ? createPortal(children, slot) : null;
}

export default function ProductsHubChrome({ english, subtitle, tabs, activeTab, onSelect, children }) {
  const [slot, setSlot] = useState(null);
  const { listProps, tabProps } = useTabKeys({ active: activeTab, onSelect, panelId });

  return (
    <div className={styles.hub} dir={english ? 'ltr' : 'rtl'}>
      <div className={styles.chrome} data-approved-theme="">
        <header className={styles.pageHeader}>
          <div className={styles.headerTitleBlock}>
            <div className={styles.headerIcon}><Package size={32} aria-hidden="true" /></div>
            <div>
              <h1 className={styles.pageTitle}>{english ? 'Products Management' : 'إدارة المنتجات'}</h1>
              <p className={styles.pageSubtitle}>{subtitle}</p>
            </div>
          </div>
          <div ref={setSlot} className={styles.headerActions} />
        </header>
        <div {...listProps} className={styles.workbench} aria-label={english ? 'Product sections' : 'أقسام إدارة المنتجات'}>
          {tabs.map((tab) => {
            const Icon = TAB_ICONS[tab.id] || ClipboardList;
            return (
              <button key={tab.id} {...tabProps(tab.id)} id={`products-tab-${tab.id}`} className={`${look.sectionTab} ${styles.tab}`}>
                <Icon size={18} aria-hidden="true" />
                {english ? tab.en : tab.ar}
              </button>
            );
          })}
        </div>
      </div>
      <div id={panelId(activeTab)} role="tabpanel" aria-labelledby={`products-tab-${activeTab}`} className={styles.panel}>
        <HeroActionsSlot.Provider value={slot}>{children}</HeroActionsSlot.Provider>
      </div>
    </div>
  );
}

import { createContext, useContext, useState } from 'react';
import { createPortal } from 'react-dom';
import Tabs from './ui/Tabs.jsx';
import PageHead from './staffShell/PageHead.jsx';
import styles from './ProductsHubChrome.module.css';

// The sections of the products page (#86), under the page's name and actions in the top bar.
const HeroActionsSlot = createContext(null);
const panelId = (tab) => `products-panel-${tab}`;

/** Renders the active tab's page actions in the top bar. */
export function HubActions({ children }) {
  const slot = useContext(HeroActionsSlot);
  return slot ? createPortal(children, slot) : null;
}

export default function ProductsHubChrome({ english, tabs, activeTab, onSelect, children }) {
  const [slot, setSlot] = useState(null);

  return (
    <div className={styles.hub} dir={english ? 'ltr' : 'rtl'}>
      <PageHead><div ref={setSlot} className={styles.headerActions} /></PageHead>
      <Tabs
        tabs={tabs.map((tab) => ({ id: tab.id, label: english ? tab.en : tab.ar }))}
        activeTab={activeTab}
        onChange={onSelect}
        panelId={panelId}
        tabId={(id) => `products-tab-${id}`}
        label={english ? 'Product sections' : 'أقسام إدارة المنتجات'}
      />
      <div id={panelId(activeTab)} role="tabpanel" aria-labelledby={`products-tab-${activeTab}`} className={styles.panel}>
        <HeroActionsSlot.Provider value={slot}>{children}</HeroActionsSlot.Provider>
      </div>
    </div>
  );
}

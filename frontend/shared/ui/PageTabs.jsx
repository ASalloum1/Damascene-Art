import { createContext, use, useState } from 'react';
import { createPortal } from 'react-dom';
import PageActions from './PageActions.jsx';
import Tabs from './Tabs.jsx';
import s from './PageTabs.module.css';

const ActionsSlot = createContext(null);

/** Puts the open part's own actions at the end of the tabs' row. */
export function TabActions({ children }) {
  const slot = use(ActionsSlot);
  return slot ? createPortal(children, slot) : null;
}

/**
 * A page of several parts: the row of its tabs, then the open part.
 *
 * @param {Array<{id, ar, en, count?, countText?, countLabel?, alert?}>} tabs — the last four as in ui/Tabs.jsx
 * @param {string} name — begins the ids of the tabs and of the part: `products-tab-catalog`, `products-panel-catalog`
 */
export default function PageTabs({ name, tabs, active, onSelect, english, label, children }) {
  const [slot, setSlot] = useState(null);
  const panelId = (id) => `${name}-panel-${id}`;
  const tabId = (id) => `${name}-tab-${id}`;
  return (
    <div className={s.page} dir={english ? 'ltr' : 'rtl'}>
      <Tabs
        tabs={tabs.map(({ ar, en, ...tab }) => ({ ...tab, label: english ? en : ar }))}
        activeTab={active}
        onChange={onSelect}
        panelId={panelId}
        tabId={tabId}
        label={label}
        end={<PageActions ref={setSlot} />}
      />
      <div id={panelId(active)} role="tabpanel" aria-labelledby={tabId(active)} className={s.panel}>
        <ActionsSlot value={slot}>{children}</ActionsSlot>
      </div>
    </div>
  );
}

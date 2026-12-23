import { handleArrowKeys } from './arrowKeys.js';

const handleKeyDown = (event) => handleArrowKeys(event, 'tab');

/**
 * Keyboard and ARIA of one tab strip: arrows by reading direction, Home, End, and a single Tab stop.
 *
 *   const { listProps, tabProps } = useTabKeys({ active, onSelect, panelId });
 *   <div {...listProps} aria-label="…">{tabs.map((tab) => <button key={tab.id} {...tabProps(tab.id)}>…</button>)}</div>
 *
 * @param {string} active — id of the selected tab, always one of the strip's tabs
 * @param {(id: string) => void} onSelect
 * @param {(id: string) => string} [panelId] — DOM id of the panel a tab shows. Only the selected tab
 *   names its panel, so pages may mount one panel at a time. Leave it out when no element has that id.
 */
export function useTabKeys({ active, onSelect, panelId }) {
  return {
    listProps: { role: 'tablist', onKeyDown: handleKeyDown },
    tabProps: (id) => {
      const selected = id === active;
      return {
        type: 'button',
        role: 'tab',
        'aria-selected': selected,
        'aria-controls': selected ? panelId?.(id) : undefined,
        tabIndex: selected ? 0 : -1,
        onClick: () => onSelect?.(id),
      };
    },
  };
}

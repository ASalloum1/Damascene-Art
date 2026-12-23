const STEPS = { ArrowLeft: -1, ArrowRight: 1 };

function handleKeyDown(event) {
  const tab = event.target.closest('[role="tab"]');
  if (!tab || event.ctrlKey || event.altKey || event.metaKey || event.shiftKey) return;
  const list = event.currentTarget;
  const tabs = [...list.querySelectorAll('[role="tab"]:not(:disabled)')];
  // An arrow goes the way it points: in Arabic the next tab is on the left.
  const step = STEPS[event.key] * (getComputedStyle(list).direction === 'rtl' ? -1 : 1);
  let next;
  if (step) next = tabs[(tabs.indexOf(tab) + step + tabs.length) % tabs.length];
  else if (event.key === 'Home') next = tabs[0];
  else if (event.key === 'End') next = tabs.at(-1);
  else return;
  event.preventDefault();
  next.focus();
  next.click();
}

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

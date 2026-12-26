import { useRef } from 'react';
import { ChevronDown, MoreVertical } from 'lucide-react';
import { Menu } from '@base-ui/react/menu';
import c from './controls.module.css';
import styles from './ActionMenu.module.css';

/**
 * ActionMenu — the ⋮ of one row, or a button with a word for the lesser actions of a page. The library keeps the arrows,
 * Home, End, Escape and the letters.
 *
 * @param {Array<{label, icon, onClick, danger?, disabled?}>} actions
 * @param {string} [label] — the name of the ⋮
 * @param {string} [text] — written on the button instead of the ⋮
 */
export default function ActionMenu({ actions = [], label = 'خيارات', text, disabled }) {
  const trigger = useRef(null);
  return (
    <Menu.Root modal={false}>
      {text ? (
        <Menu.Trigger ref={trigger} className={c.outline} disabled={disabled}>{text}<ChevronDown size={16} strokeWidth={1.75} aria-hidden="true" /></Menu.Trigger>
      ) : (
        <Menu.Trigger ref={trigger} className={c.icon} disabled={disabled} aria-label={label}><MoreVertical size={18} strokeWidth={1.75} aria-hidden="true" /></Menu.Trigger>
      )}
      <Menu.Portal>
        <Menu.Positioner className={styles.positioner} align="end" sideOffset={4}>
          <Menu.Popup className={styles.menu}>
            {actions.map(({ label: name, icon: Icon, onClick, danger, disabled }, index) => (
              <Menu.Item key={index} className={styles.item} data-danger={danger || undefined} disabled={disabled}
                onClick={() => {
                  // The item goes away. A dialog it opens gives the focus back to the row's button.
                  trigger.current?.focus({ preventScroll: true });
                  onClick?.();
                }}>
                {Icon ? <Icon size={16} strokeWidth={1.75} aria-hidden="true" /> : null}
                <span>{name}</span>
              </Menu.Item>
            ))}
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}

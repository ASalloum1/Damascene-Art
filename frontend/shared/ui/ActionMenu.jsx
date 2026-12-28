import { Fragment, useRef } from 'react';
import { ChevronDown, MoreVertical } from 'lucide-react';
import { Menu } from '@base-ui/react/menu';
import c from './controls.module.css';
import styles from './ActionMenu.module.css';

/**
 * ActionMenu — the ⋮ of one row, or a button with a word for the lesser actions of a page. The library keeps the arrows,
 * Home, End, Escape and the letters.
 *
 * In every table of both panels (#404) what can be done with a record stands here, in words: its edit first, and last, in
 * red, what deletes or stops it. The row itself opens the record. Beside the ⋮ a row shows only a Switch, for what is
 * turned on and off all day, and a Button with words for the next step of a piece of work, never a pencil or a bin of its own.
 *
 * @param {Array<{label, hint?, icon?, onClick, danger?, disabled?}>} actions — `hint` is a second, quieter line
 * @param {string} [label] — the name of the ⋮, with the record it belongs to, or a fuller name for the button with a word
 * @param {string} [text] — written on the button instead of the ⋮
 * @param {string} [title] — over the choices, when they answer one question
 * @param {'outline'|'ghost'} [look='outline'], {'sm'} [size] — of the button with a word
 */
export default function ActionMenu({ actions = [], label, text, title, look = 'outline', size, disabled }) {
  const trigger = useRef(null);
  const List = title ? Menu.Group : Fragment;
  return (
    <Menu.Root modal={false}>
      {text ? (
        <Menu.Trigger ref={trigger} className={size ? `${c[look]} ${c[size]}` : c[look]} disabled={disabled} aria-label={label}>{text}<ChevronDown size={16} strokeWidth={1.75} aria-hidden="true" /></Menu.Trigger>
      ) : (
        <Menu.Trigger ref={trigger} className={c.icon} disabled={disabled} aria-label={label ?? 'خيارات'}><MoreVertical size={18} strokeWidth={1.75} aria-hidden="true" /></Menu.Trigger>
      )}
      <Menu.Portal>
        <Menu.Positioner className={styles.positioner} align="end" sideOffset={4}>
          <Menu.Popup className={styles.menu}>
            <List>
              {title ? <Menu.GroupLabel className={styles.title}>{title}</Menu.GroupLabel> : null}
              {actions.map(({ label: name, hint, icon: Icon, onClick, danger, disabled }, index) => (
                <Menu.Item key={index} className={styles.item} data-danger={danger || undefined} disabled={disabled}
                  onClick={() => {
                    // The item goes away. A dialog it opens gives the focus back to the row's button.
                    trigger.current?.focus({ preventScroll: true });
                    onClick?.();
                  }}>
                  {Icon ? <Icon size={16} strokeWidth={1.75} aria-hidden="true" /> : null}
                  <span>{name}{hint ? <small>{hint}</small> : null}</span>
                </Menu.Item>
              ))}
            </List>
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}

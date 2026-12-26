import { ChevronDown } from 'lucide-react';
import { Popover } from '@base-ui/react/popover';
import styles from './Peek.module.css';

/**
 * Peek — a figure that opens into its parts: one total in the row, the places behind it.
 *
 * @param {React.ReactNode} children — the figure
 * @param {string} name — what the button does, for the reader
 * @param {Array<{key, label: React.ReactNode, value: React.ReactNode}>} parts
 */
export default function Peek({ children, name, parts }) {
  return (
    <Popover.Root>
      <Popover.Trigger className={styles.trigger} aria-label={name}>{children}<ChevronDown size={14} aria-hidden="true" /></Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner className={styles.positioner} sideOffset={4} align="end" collisionPadding={12}>
          <Popover.Popup className={styles.panel} aria-label={name}>
            <dl>{parts.map(({ key, label, value }) => <div key={key}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}

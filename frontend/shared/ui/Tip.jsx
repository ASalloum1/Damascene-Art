import { Tooltip } from '@base-ui/react/tooltip';
import styles from './Tip.module.css';

/** The name of a button that is only a picture, shown under the pointer and on focus. The button keeps its own aria-label. */
export default function Tip({ text, children }) {
  return (
    <Tooltip.Provider delay={350}>
      <Tooltip.Root>
        <Tooltip.Trigger render={children} />
        <Tooltip.Portal>
          <Tooltip.Positioner className={styles.positioner} sideOffset={6}>
            <Tooltip.Popup className={styles.tip}>{text}</Tooltip.Popup>
          </Tooltip.Positioner>
        </Tooltip.Portal>
      </Tooltip.Root>
    </Tooltip.Provider>
  );
}

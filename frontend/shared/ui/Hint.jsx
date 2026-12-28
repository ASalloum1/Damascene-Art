import { useRef } from 'react';
import { Info } from 'lucide-react';
import { Popover } from '@base-ui/react/popover';
import { useAuthPreferences } from '../authPreferencesContext.js';
import styles from './Hint.module.css';

/** An explanation that waits until somebody asks: a small «i» beside a name, and the sentence in a popup. */
export default function Hint({ children, label }) {
  const english = useAuthPreferences().preferences.language === 'en';
  // Somebody who points at it and then presses it asks for the sentence: the press does not take it away again.
  const pointed = useRef(false);
  const change = (open, details) => {
    if (open) pointed.current = details.reason === 'trigger-hover';
    else if (pointed.current && details.reason === 'trigger-press') details.cancel();
  };
  return (
    <Popover.Root onOpenChange={change}>
      <Popover.Trigger className={styles.trigger} aria-label={label ?? (english ? 'About this page' : 'شرح هذه الصفحة')} openOnHover delay={250}>
        <Info size={18} strokeWidth={1.75} aria-hidden="true" />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner className={styles.positioner} sideOffset={6} align="start">
          <Popover.Popup className={styles.popup}>{children}</Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}

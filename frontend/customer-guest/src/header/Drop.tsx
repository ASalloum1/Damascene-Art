import { useState, type ReactNode } from 'react';
import { useLocation } from 'react-router';
import { useDropDown } from '../lib/dropdown';

/**
 * A button with a list under it. It opens with a press or the keyboard, never by passing over it. Another list, a press
 * elsewhere, Escape and every way to another page close it. `label`: the name of a button that shows no word.
 * `here`: the page that is open is in this list.
 */
export function Drop({ button, label, here, className = '', children }: { button: ReactNode; label?: string; here?: boolean; className?: string; children: ReactNode }) {
  const { key } = useLocation();
  const { box, open, setOpen } = useDropDown<HTMLDivElement>();
  const [at, setAt] = useState(key);
  if (at !== key) { setAt(key); setOpen(false); }
  return (
    <div className={`hr-drop ${className}`} ref={box}>
      <button type="button" aria-expanded={open} aria-label={label} aria-current={here || undefined} onClick={() => setOpen((was) => !was)}>{button}</button>
      {open && <div className="hr-list">{children}</div>}
    </div>
  );
}

import { useEffect, useLayoutEffect, useRef } from 'react';
import { InputField } from './InputField.jsx';
import styles from './GrowingNote.module.css';

function fitNote(box) {
  if (!box) return;
  box.style.height = 'auto';
  const border = box.offsetHeight - box.clientHeight;
  box.style.height = `${box.scrollHeight + border}px`;
  box.style.overflowY = box.scrollHeight > box.clientHeight ? 'auto' : 'hidden';
}

/**
 * A note box that starts one line high and grows a line at a time with its text (owner,
 * 12 Dec 2026), as #252's scene prompt does; the stylesheet caps it at 8 lines, past
 * which it scrolls. Keyed on the value, so a note restored by «السابق» sizes too.
 */
export function GrowingNote(props) {
  const ref = useRef(null);
  useLayoutEffect(() => fitNote(ref.current), [props.value]);
  useEffect(() => {
    const fit = () => fitNote(ref.current);
    // A line's height changes when the web font arrives; fit again then.
    document.fonts?.ready.then(fit);
    // A phone turned on its side breaks the lines elsewhere.
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, []);
  return (
    <div className={styles.growingNote}>
      <InputField {...props} ref={ref} textarea rows={1} />
    </div>
  );
}

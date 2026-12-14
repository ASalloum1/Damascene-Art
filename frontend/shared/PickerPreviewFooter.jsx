// #162 only. Keep the comparison controls inside the modal's focus trap.
import { useEffect, useRef } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { preview, selectVariant, variants } from './usePickerVariant.js';
import styles from './PickerPreviewFooter.module.css';

function VariantBar({ parameter, variant, english, busy }) {
  const bar = useRef(null);
  const index = variants.indexOf(variant);
  const previous = variants.at(index - 1);
  const next = variants[(index + 1) % variants.length];

  useEffect(() => {
    if (busy) return;
    const dialog = bar.current.closest('[role="dialog"]');
    function cycle(event) {
      if (event.defaultPrevented || event.isComposing || event.altKey || event.ctrlKey || event.metaKey
        || event.target.isContentEditable || event.target.closest('input, textarea, select')) return;
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
      event.preventDefault();
      const key = event.key === 'ArrowLeft' ? previous : next;
      if (!bar.current.contains(event.target)) bar.current.querySelector(`[data-key="${key}"]`).focus();
      selectVariant(parameter, key);
    }
    dialog.addEventListener('keydown', cycle);
    return () => dialog.removeEventListener('keydown', cycle);
  }, [busy, parameter, previous, next]);

  return (
    <div ref={bar} className={styles.bar} dir="ltr" role="group" aria-label={english ? 'Compare designs' : 'مقارنة التصاميم'}>
      <button type="button" disabled={busy} onClick={() => selectVariant(parameter, previous)}
        aria-label={english ? 'Previous design' : 'التصميم السابق'}>
        <ChevronLeft size={16} aria-hidden="true" />
      </button>
      {variants.map((key) => (
        <button key={key} data-key={key} type="button" translate="no" disabled={busy} aria-pressed={variant === key}
          onClick={() => selectVariant(parameter, key)}>
          {key.toUpperCase()}
        </button>
      ))}
      <button type="button" disabled={busy} onClick={() => selectVariant(parameter, next)}
        aria-label={english ? 'Next design' : 'التصميم التالي'}>
        <ChevronRight size={16} aria-hidden="true" />
      </button>
    </div>
  );
}

export default function PickerPreviewFooter({ children, ...props }) {
  if (!preview) return children;
  return (
    <div className={styles.footer}>
      {children}
      <VariantBar {...props} />
    </div>
  );
}

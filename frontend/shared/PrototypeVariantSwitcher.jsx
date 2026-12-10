// PROTOTYPE (#96): switches the design variants of one element through
// `?variant=`. Rendered in development builds only; the implementation session
// removes it together with the variants the owner did not pick.
import { useCallback, useEffect } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import './PrototypeVariantSwitcher.css';

const SHOW_SWITCHER = import.meta.env.DEV;

function arrowKeysBelongToPage(target) {
  if (!(target instanceof Element)) return false;
  if (target.closest('input, textarea, select, [contenteditable=""], [contenteditable="true"], [role="menu"], [role="listbox"], [role="tablist"], [role="radiogroup"]')) return true;
  return Boolean(document.querySelector('[role="dialog"], [role="alertdialog"], dialog[open]'));
}

/**
 * @param {{ variants: Array<{ key: string, name: string }>, current: string, onChange: (key: string) => void }} props
 */
export default function PrototypeVariantSwitcher({ variants, current, onChange }) {
  const index = Math.max(0, variants.findIndex((variant) => variant.key === current));
  const step = useCallback((delta) => {
    onChange(variants[(index + delta + variants.length) % variants.length].key);
  }, [index, onChange, variants]);

  useEffect(() => {
    if (!SHOW_SWITCHER) return undefined;
    function onKeyDown(event) {
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
      if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      if (arrowKeysBelongToPage(event.target)) return;
      event.preventDefault();
      step(event.key === 'ArrowRight' ? 1 : -1);
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [step]);

  if (!SHOW_SWITCHER) return null;
  const active = variants[index];

  return (
    <>
      <div className="prototype-switcher__spacer" aria-hidden="true" />
      <div className="prototype-switcher" dir="ltr" role="group" aria-label="Prototype variant switcher" data-prototype-switcher>
        <button type="button" className="prototype-switcher__arrow" aria-label="Prototype: previous variant" onClick={() => step(-1)}>
          <ChevronLeft size={16} aria-hidden="true" />
        </button>
        <span className="prototype-switcher__label" aria-live="polite">
          <strong>{active.key}</strong>
          <span>{active.name}</span>
        </span>
        <button type="button" className="prototype-switcher__arrow" aria-label="Prototype: next variant" onClick={() => step(1)}>
          <ChevronRight size={16} aria-hidden="true" />
        </button>
      </div>
    </>
  );
}

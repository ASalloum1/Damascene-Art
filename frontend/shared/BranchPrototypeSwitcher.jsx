import { useEffect } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import styles from './BranchMapPrototype.module.css';

export default function BranchPrototypeSwitcher({ variant, onChange, en, label }) {
  useEffect(() => {
    function move(event) {
      if (event.altKey || event.ctrlKey || event.metaKey || event.target.closest('input,textarea,select,[contenteditable],.maplibregl-map,[role=dialog]')) return;
      if (['ArrowLeft', 'ArrowRight'].includes(event.key)) onChange();
    }
    window.addEventListener('keydown', move);
    return () => window.removeEventListener('keydown', move);
  }, [onChange]);
  if (!import.meta.env.DEV) return null;
  return <div className={styles.switcher} dir="ltr">
    <button type="button" onClick={onChange} aria-label={en ? 'Previous variant' : 'التصميم السابق'}><ChevronLeft size={18}/></button>
    <strong>{variant}</strong> <bdi>{label}</bdi>
    <button type="button" onClick={onChange} aria-label={en ? 'Next variant' : 'التصميم التالي'}><ChevronRight size={18}/></button>
  </div>;
}

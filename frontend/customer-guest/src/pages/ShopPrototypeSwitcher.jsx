import { useCallback, useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import styles from './ShopPrototypeSwitcher.module.css';

export default function ShopPrototypeSwitcher({ variant, names, english, onChange }) {
  const [collapsed, setCollapsed] = useState(() => window.matchMedia('(max-width: 768px)').matches);
  const step = useCallback((delta) => {
    const keys = Object.keys(names);
    onChange(keys[(keys.indexOf(variant) + delta + keys.length) % keys.length]);
  }, [variant, names, onChange]);
  useEffect(() => {
    function cycle(event) {
      if (event.defaultPrevented || event.altKey || event.metaKey || event.ctrlKey ||
          event.target.closest('input, textarea, select, [contenteditable], [role="dialog"], [data-shop-navigation]')) return;
      if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        event.preventDefault();
        step(event.key === 'ArrowLeft' ? -1 : 1);
      }
    }
    window.addEventListener('keydown', cycle);
    return () => window.removeEventListener('keydown', cycle);
  }, [step]);

  if (!import.meta.env.DEV) return null;
  return (
    <div className={styles.switcher} dir="ltr" data-collapsed={collapsed} role="group" aria-label={english ? 'Prototype' : 'النموذج'}>
      {!collapsed && <button type="button" onClick={() => step(-1)} aria-label={english ? 'Previous layout' : 'التصميم السابق'}>
        <ChevronLeft size={16} aria-hidden="true" />
      </button>}
      <button type="button" className={styles.label} onClick={() => setCollapsed(!collapsed)}
        aria-expanded={!collapsed} title={english ? 'Toggle layout switcher' : 'طي أو فتح شريط التصاميم'}>
        <span aria-live="polite">{variant}{!collapsed && <> · <bdi>{names[variant]}</bdi></>}</span>
      </button>
      {!collapsed && <button type="button" onClick={() => step(1)} aria-label={english ? 'Next layout' : 'التصميم التالي'}>
        <ChevronRight size={16} aria-hidden="true" />
      </button>}
    </div>
  );
}

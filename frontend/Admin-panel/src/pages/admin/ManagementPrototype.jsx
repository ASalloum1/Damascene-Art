import { useEffect } from 'react';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import Button from '../../components/ui/Button.jsx';
import SearchInput from '../../components/ui/SearchInput.jsx';
import wb from '../../../../shared/DailyWorkbench.module.css';
import styles from './ManagementPrototype.module.css';

export function PrototypeSwitcher({ variant, cycle, en }) {
  useEffect(() => {
    function keydown(event) {
      if (event.defaultPrevented || event.ctrlKey || event.altKey || event.metaKey ||
        event.target.closest('input, textarea, select, [contenteditable], [role="menu"]') ||
        document.querySelector('[aria-modal="true"]')) return;
      if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        event.preventDefault();
        cycle(event.key === 'ArrowLeft' ? -1 : 1);
      }
    }
    document.addEventListener('keydown', keydown);
    return () => document.removeEventListener('keydown', keydown);
  }, [cycle]);
  const names = en ? { a: 'Current design', b: 'Comparison', c: 'List and details' }
    : { a: 'تحسين التصميم الحالي', b: 'جدول المقارنة', c: 'القائمة والتفاصيل' };
  return (
    <nav className={styles.switcher} dir="ltr" aria-label={en ? 'Design options' : 'خيارات التصميم'}>
      <button aria-label={en ? 'Previous' : 'السابق'} onClick={() => cycle(-1)}><ArrowLeft size={16} /></button>
      <span aria-live="polite">{variant.toUpperCase()} · <bdi>{names[variant]}</bdi></span>
      <button aria-label={en ? 'Next' : 'التالي'} onClick={() => cycle(1)}><ArrowRight size={16} /></button>
    </nav>
  );
}

export function ManagementHeader({ icon: Icon, title, subtitle, action, onAdd, disabled, addIcon }) {
  return (
    <div className={wb.pageHeader}>
      <div className={wb.pageHeadingGroup}>
        <div className={wb.headerGlyph}><Icon size={32} aria-hidden="true" /></div>
        <div>
          <h1 className={wb.pageTitle}>{title}</h1>
          <p className={wb.pageSubtitle}>{subtitle}</p>
        </div>
      </div>
      <Button className={wb.primaryBtn} icon={addIcon} onClick={onAdd} disabled={disabled}>{action}</Button>
    </div>
  );
}

export function DirectoryHead({ lang, title, search, placeholder, onSearch, children }) {
  return (
    <div className={wb.panelHead}>
      <h2 className={wb.panelTitle}>{title}</h2>
      <div className={styles.search}>
        <SearchInput lang={lang} value={search} onChange={onSearch} placeholder={placeholder} />
      </div>
      {children}
    </div>
  );
}

export function FilterChips({ label, options, value, onChange }) {
  return (
    <div role="group" aria-label={label} className={wb.filterChips}>
      {options.map(option => (
        <button key={option.value} type="button" aria-pressed={option.value === value}
          className={[wb.chip, option.value === value ? wb.chipActive : ''].join(' ')}
          onClick={() => onChange(option.value)}>
          {option.label}
          <span className={wb.chipCount}>{option.count}</span>
        </button>
      ))}
    </div>
  );
}

export function RecordLink({ active, onSelect, children }) {
  return (
    <button className={styles.record} type="button" aria-current={active ? 'true' : undefined}
      aria-controls="record-details" onClick={() => {
        onSelect();
        if (window.matchMedia('(max-width: 1050px)').matches) {
          document.getElementById('record-details')?.focus();
        }
      }}>
      {children}
    </button>
  );
}

export function RecordDetails({ title, badge, entries, children }) {
  return (
    <section className={wb.panel} id="record-details" tabIndex={-1}>
      <div className={wb.panelHead}>
        <h2 className={wb.panelTitle}>{title}</h2>
        {badge}
      </div>
      <dl className={styles.facts}>
        {entries.map(([key, value]) => (
          <div className={wb.railRow} key={key}>
            <dt>{key}</dt>
            <dd>{value || '—'}</dd>
          </div>
        ))}
      </dl>
      <div className={styles.actions}>{children}</div>
    </section>
  );
}

import Button from '../../components/ui/Button.jsx';
import SearchInput from '../../components/ui/SearchInput.jsx';
import wb from '../../../../shared/DailyWorkbench.module.css';
import styles from './ManagementPrototype.module.css';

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

export function RecordDetails({ title, badge, entries, extra, children }) {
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
      {extra && <div className={styles.extra}>{extra}</div>}
      <div className={styles.actions}>{children}</div>
    </section>
  );
}

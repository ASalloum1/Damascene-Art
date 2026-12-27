import SearchInput from '../../components/ui/SearchInput.jsx';
import wb from '../../../../shared/DailyWorkbench.module.css';
import styles from './ManagementPrototype.module.css';

/** The page's first row: search, filters, and its button at the end. */
export function DirectoryTools({ lang, search, placeholder, onSearch, children }) {
  return (
    <div className={styles.tools}>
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

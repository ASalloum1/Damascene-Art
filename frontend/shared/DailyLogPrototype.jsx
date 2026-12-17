// Prototype: review one activity at a time, by time, by item or in paired tables.
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { ChevronDown, ChevronLeft, ChevronRight, ClipboardList, FileChartColumn, Search, X } from 'lucide-react';
import { formatBusinessDate, formatMoney, formatNum, resolveEffectiveTheme, toCents } from './dailyWorkbenchHelpers.mjs';
import { statusLabel } from './specialRequests/requestsModel.js';
import { siteTimestampParts } from './reports/siteTimestamp.js';
import { storeDisplayName } from './storeDisplayName.mjs';
import w from './DailyWorkbench.module.css';
import s from './DailyLogPrototype.module.css';

const sections = {
  sales: ['البيع والمرتجعات', 'Sales and returns'],
  expenses: ['المصاريف اليومية', 'Daily expenses'],
  requests: ['الطلبات المخصصة والجملة', 'Custom and wholesale requests'],
  transfers: ['النقل بين المتاجر', 'Store transfers'],
  intake: ['توريد المخزون', 'Stock intake'],
};
const kinds = {
  pos_sale: ['بيع حضوري', 'In-store sale'],
  online_sale: ['بيع أونلاين', 'Online sale'],
  online_return: ['مرتجع أونلاين', 'Online return'],
  pos_return: ['مرتجع حضوري', 'In-store return'],
  transfer_out: ['تحويل صادر', 'Transfer out'],
  transfer_in: ['تحويل وارد', 'Transfer in'],
  stock_intake: ['توريد مخزون', 'Stock intake'],
  wholesale: ['طلب جملة', 'Wholesale request'],
  custom: ['طلب مخصص', 'Custom order'],
  supplies: ['مستلزمات', 'Supplies'],
  transport: ['نقل', 'Transport'],
  staff: ['موظفين', 'Staff'],
  misc: ['متفرقات', 'Other'],
};
const variants = {
  A: ['حسب الوقت', 'By time'],
  B: ['حسب الصنف', 'By item'],
  C: ['مقارنة', 'Compare'],
};
const pairs = {
  sales: [['المبيعات', 'Sales'], ['المرتجعات', 'Returns']],
  transfers: [['الوارد', 'Incoming'], ['الصادر', 'Outgoing']],
  requests: [['الطلبات المخصصة', 'Custom orders'], ['طلبات الجملة', 'Wholesale requests']],
};
const dark = window.matchMedia('(prefers-color-scheme: dark)');
function watchTheme(listener) {
  dark.addEventListener('change', listener);
  return () => dark.removeEventListener('change', listener);
}

function locationName(store, en) {
  const kind = { 'online-store': 'online', 'central-warehouse': 'warehouse' }[store?.system_key];
  return storeDisplayName({ ...store, kind }, en);
}


function groupActivities(data, locations, en) {
  const groups = { sales: [], expenses: [], requests: [], transfers: [], intake: [] };
  if (!data) return groups;
  const stock = data.movements.filter(row => ['transfer_out', 'transfer_in', 'stock_intake'].includes(row.type));
  for (const row of [...data.entries, ...stock]) {
    const parts = siteTimestampParts(row.occurred_at, data.timezone);
    const type = row.type;
    const key = row.category || type;
    const section = type === 'expense' ? 'expenses'
      : type === 'custom' || type === 'wholesale' ? 'requests'
        : type.startsWith('transfer_') ? 'transfers' : type === 'stock_intake' ? 'intake' : 'sales';
    const names = row.lines?.map(line => line.name).filter(Boolean) || [];
    const detail = names.join(en ? ', ' : '، ') || row.product_name || row.description || '—';
    const quantity = row.quantity_delta ?? row.lines?.reduce((sum, line) => sum + Number(line.quantity), 0);
    const site = data.store ? locationName(data.store, en) : locations.get(String(row.store_id));
    groups[section].push({
      ...row, detail, quantity, names,
      id: row.id || type + '-' + row.reference,
      second: type.endsWith('_return') || type === 'transfer_out' || type === 'wholesale',
      time: parts ? `${parts.hour}:${parts.minute}` : '—',
      location: site || (en ? 'Management' : 'الإدارة'),
      otherSite: locationName(row.counterparty, en),
      kind: kinds[key]?.[+en] || key,
    });
  }
  for (const group of Object.values(groups)) {
    group.sort((a, b) => Date.parse(b.occurred_at) - Date.parse(a.occurred_at));
  }
  return groups;
}

function Money({ cents }) {
  return <bdi dir="ltr" className={w.num}>{formatMoney(cents / 100, 'en')}</bdi>;
}

function Total({ rows, section, en }) {
  if (section === 'requests') return <bdi>{formatNum(rows.length)}</bdi>;
  if (section === 'intake' || section === 'transfers') {
    const units = rows.reduce((sum, row) => sum + Math.abs(row.quantity), 0);
    return <><bdi>{formatNum(units)}</bdi> {en ? 'units' : 'قطعة'}</>;
  }
  return <Money cents={rows.reduce((sum, row) => sum + toCents(row.amount), 0)} />;
}

function Switcher({ active, en, change }) {
  const keys = Object.keys(variants);
  function cycle(step) {
    change({ variant: keys[(keys.indexOf(active) + step + keys.length) % keys.length] });
  }
  useEffect(() => {
    function onKey(event) {
      if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey
        || event.target.isContentEditable || event.target.closest('input, textarea, select, dialog')) return;
      if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        event.preventDefault();
        cycle(event.key === 'ArrowLeft' ? -1 : 1);
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });
  return (
    <nav className={s.switcher} dir="ltr" aria-label={en ? 'Prototype' : 'خيارات التصميم'}>
      <button type="button" onClick={() => cycle(-1)} aria-label={en ? 'Previous design' : 'التصميم السابق'}><ChevronLeft size={18} /></button>
      <span aria-live="polite">{active} · <bdi>{variants[active][+en]}</bdi></span>
      <button type="button" onClick={() => cycle(1)} aria-label={en ? 'Next design' : 'التصميم التالي'}><ChevronRight size={18} /></button>
    </nav>
  );
}

function SearchBox({ en, query, setQuery }) {
  const label = en ? 'Search by name or reference' : 'بحث بالاسم أو المرجع';
  return (
    <label className={s.search}>
      <Search size={16} aria-hidden="true" />
      <input className={w.input} name="search" dir="auto" type="search" autoComplete="off"
        aria-label={label} placeholder={label + '…'} value={query} onChange={event => setQuery(event.target.value)} />
    </label>
  );
}

function Empty({ en, children }) {
  return <p className={s.empty} role="status">{children || (en ? 'No matching movements.' : 'لا توجد حركات مطابقة للبحث.')}</p>;
}

function ActivityTable({ rows, en, admin, section, compact, open, label }) {
  const special = section === 'requests';
  const stock = ['transfers', 'intake'].includes(section);
  const detailTitle = section === 'expenses' ? (en ? 'Description' : 'البيان') : (en ? 'Item' : 'الصنف');
  if (!rows.length) return <Empty en={en}>{en ? 'No entries here.' : 'لا توجد سجلات هنا.'}</Empty>;
  return (
    <div className={w.tableWrap}>
      <table className={`${w.dataTable} ${s.table}`} aria-label={label}>
        <thead><tr>
          <th scope="col">{en ? 'Time' : 'الوقت'}</th>
          <th scope="col">{detailTitle}</th>
          {!compact && <th scope="col">{en ? 'Type' : 'النوع'}</th>}
          {admin && !compact && !special && <th scope="col">{en ? 'Location' : 'الموقع'}</th>}
          <th scope="col">{special ? (en ? 'Status' : 'الحالة') : stock ? (en ? 'Units' : 'الكمية') : (en ? 'Amount' : 'المبلغ')}</th>
          <th scope="col">{en ? 'Reference' : 'المرجع'}</th>
        </tr></thead>
        <tbody>
          {rows.map(row => (
            <tr key={row.id}>
              <td><time dateTime={row.occurred_at} dir="ltr">{row.time}</time></td>
              <td>
                <strong><bdi>{row.detail}</bdi></strong>
                {compact && <small>{row.kind}</small>}
                {!stock && row.quantity > 0 && <small><bdi>{formatNum(row.quantity)}</bdi> {en ? 'units' : 'قطعة'}</small>}
                {row.otherSite && <small>{row.second ? (en ? 'To' : 'إلى') : (en ? 'From' : 'من')} <bdi>{row.otherSite}</bdi></small>}
              </td>
              {!compact && <td>{row.kind}</td>}
              {admin && !compact && !special && <td><bdi>{row.location}</bdi></td>}
              <td>{special ? statusLabel(row.status, en) : (
                <strong className={row.second || section === 'expenses' ? w.amountOut : w.amountIn}>
                  {stock ? <bdi dir="ltr">{formatNum(Math.abs(row.quantity))}</bdi> : <Money cents={toCents(row.amount)} />}
                </strong>
              )}</td>
              <td>
                <button type="button" className={s.ref} onClick={() => open(row)} aria-haspopup="dialog">
                  <bdi dir="ltr">{row.reference}</bdi>
                </button>
                {admin && compact && !special && <small><bdi>{row.location}</bdi></small>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Summary({ rows, en, section }) {
  const labels = pairs[section];
  if (!labels) return <strong>{en ? 'Total' : 'المجموع'} <Total rows={rows} section={section} en={en} /></strong>;
  return (
    <div className={s.pair}>
      {labels.map((label, index) => (
        <span key={label[1]}>{label[+en]} <Total rows={rows.filter(row => row.second === Boolean(index))} section={section} en={en} /></span>
      ))}
    </div>
  );
}

function ByTime({ search, ...table }) {
  return (
    <section className={w.panel}>
      <header className={w.panelHead}>
        <div>
          <h2 className={w.panelTitle}>{table.label}</h2>
          <Summary {...table} />
        </div>
        {search}
      </header>
      <ActivityTable {...table} />
    </section>
  );
}

function ByProduct({ rows, en, section, search, ...table }) {
  const [picked, setPicked] = useState(null);
  const groups = new Map();
  const byKind = ['expenses', 'requests'].includes(section);
  for (const row of rows) {
    const keys = byKind ? [row.kind] : row.names.length ? row.names : [row.detail];
    for (const key of new Set(keys)) {
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(row);
    }
  }
  const key = groups.has(picked) ? picked : groups.keys().next().value;
  const items = groups.get(key);
  return (
    <div className={s.products}>
      <section className={w.panel}>
        <header className={w.panelHead}>
          <h2 className={w.panelTitle}>{byKind ? (en ? 'Types' : 'الأنواع') : (en ? 'Products' : 'الأصناف')} ({formatNum(groups.size)})</h2>
          {search}
        </header>
        <div className={s.list}>
          {Array.from(groups, ([id, group]) => (
            <button type="button" key={id} aria-pressed={id === key} onClick={() => setPicked(id)}>
              <bdi>{id}</bdi><span className={w.panelHint}>{formatNum(group.length)}</span>
            </button>
          ))}
        </div>
      </section>
      {items ? (
        <section className={w.panel} aria-live="polite">
          <header className={w.panelHead}>
            <h2 className={w.panelTitle}><bdi>{key}</bdi></h2>
            <span className={w.panelHint}>{table.label} · {formatNum(items.length)}</span>
          </header>
          <ActivityTable {...table} en={en} rows={items} section={section} />
        </section>
      ) : <Empty en={en} />}
    </div>
  );
}

function ByDirection({ rows, en, section, search, ...table }) {
  const labels = pairs[section];
  if (!labels) return <ByTime {...table} rows={rows} en={en} section={section} search={search} />;
  return (
    <>
      <div className={s.compare}>{search}</div>
      <div className={s.columns}>
        {labels.map((label, index) => {
          const items = rows.filter(row => row.second === Boolean(index));
          return (
            <section className={w.panel} key={label[1]}>
              <header className={w.panelHead}>
                <h2 className={w.panelTitle}>{label[+en]}</h2>
                <strong><Total rows={items} section={section} en={en} /></strong>
              </header>
              <ActivityTable {...table} compact section={section} rows={items} en={en} label={label[+en]} />
            </section>
          );
        })}
      </div>
    </>
  );
}

function LogDialog({ row, rows, date, site, en, section, dismiss }) {
  const ref = useRef(null);
  useEffect(() => {
    const dialog = ref.current;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  const details = row ? [
    [en ? 'Time' : 'الوقت', row.time],
    [en ? 'Type' : 'النوع', row.kind],
    [en ? 'Description' : 'البيان', row.description || (!row.lines?.length && row.detail)],
    ...(row.lines || []).map(line => [line.name || '—', formatNum(line.quantity)]),
    [en ? 'Units' : 'الكمية', row.quantity_delta && formatNum(Math.abs(row.quantity_delta))],
    [row.second ? (en ? 'To' : 'إلى') : (en ? 'From' : 'من'), row.otherSite],
    [en ? 'Amount' : 'المبلغ', row.amount != null && <Money cents={toCents(row.amount)} />],
    [en ? 'Status' : 'الحالة', row.status && statusLabel(row.status, en)],
    [en ? 'Recorded by' : 'المنفّذ', row.actor],
    [en ? 'Order' : 'الطلب', row.order_number],
    [en ? 'Reference' : 'المرجع', row.reference],
  ].filter(([, value]) => value) : null;
  return (
    <dialog ref={ref} className={`${w.modal} ${s.dialog}`} aria-labelledby="daily-dialog" onCancel={dismiss}>
      <header className={w.modalHead}>
        <div>
          <h2 className={w.modalTitle} id="daily-dialog">{row ? (en ? 'Entry details' : 'تفاصيل الحركة') : sections[section][+en]}</h2>
          <p className={w.modalSub}><bdi>{row?.location || site}</bdi> · <bdi dir="ltr">{formatBusinessDate(date)}</bdi></p>
        </div>
        <button type="button" className={w.modalClose} onClick={dismiss} aria-label={en ? 'Close' : 'إغلاق'}><X size={18} /></button>
      </header>
      <div className={w.modalBody}>
        {details ? (
          <dl className={s.details}>
            {details.map(([title, value], i) => <div key={i}><dt><bdi>{title}</bdi></dt><dd><bdi>{value}</bdi></dd></div>)}
          </dl>
        ) : (
          <>
            <Summary rows={rows} en={en} section={section} />
            <dl className={s.details}>
              {Array.from(new Set(rows.map(item => item.kind)), kind => {
                const group = rows.filter(item => item.kind === kind);
                return <div key={kind}><dt>{kind}</dt><dd><Total rows={group} section={section} en={en} /></dd></div>;
              })}
            </dl>
          </>
        )}
      </div>
    </dialog>
  );
}

const views = { A: ByTime, B: ByProduct, C: ByDirection };

export default function DailyLogPrototype({ preferences, variant, category, date, storeId, stores, data, error, retry, change }) {
  const en = preferences.language === 'en';
  const prefersDark = useSyncExternalStore(watchTheme, () => dark.matches);
  const active = Object.hasOwn(views, variant) ? variant : 'A';
  const View = views[active];
  const [query, setQuery] = useState('');
  const [dialog, setDialog] = useState(null);
  const locations = useMemo(() => new Map(stores?.map(store => [String(store.id), locationName(store, en)])), [stores, en]);
  const site = stores ? locations.get(storeId) || (en ? 'All locations' : 'كل المواقع') : locationName(data?.store, en);
  const groups = useMemo(() => groupActivities(data, locations, en), [data, locations, en]);
  const warehouse = stores?.some(store => String(store.id) === storeId && store.system_key === 'central-warehouse');
  const available = Object.keys(sections).filter(key => {
    if (warehouse) return key === 'transfers' || key === 'intake';
    return key !== 'requests' || (stores && !storeId);
  });
  const section = available.includes(category) ? category : available[0];
  const rows = groups[section];
  const term = query.trim().toLowerCase();
  const matches = term ? rows.filter(row => [row.detail, row.description, row.reference, row.order_number, row.kind, row.otherSite]
    .some(value => value?.toLowerCase().includes(term))) : rows;
  const summary = en ? 'Section summary' : 'ملخّص القسم';
  function select(filters) {
    setQuery('');
    change(filters);
  }
  return (
    <section className={`${w.workbench} ${s.page}`} lang={en ? 'en' : 'ar'} dir={en ? 'ltr' : 'rtl'}
      data-theme={resolveEffectiveTheme(preferences.theme, prefersDark)} aria-labelledby="daily-log-heading">
      <header className={w.pageHeader}>
        <div className={w.pageHeadingGroup}>
          <div className={w.headerGlyph}><ClipboardList size={26} aria-hidden="true" /></div>
          <div>
            <h1 className={w.pageTitle} id="daily-log-heading">{en ? 'Daily log' : 'السجل اليومي'}</h1>
            <p className={w.pageSubtitle}><bdi>{site}</bdi></p>
          </div>
        </div>
        <div className={s.controls}>
          {stores && (
            <label>{en ? 'Location' : 'الموقع'}
              <span className={w.selectWrap}>
                <select className={w.selectInput} name="store_id" value={storeId} onChange={event => select({ store_id: event.target.value })}>
                  <option value="">{en ? 'All locations' : 'كل المواقع'}</option>
                  {stores.map(store => <option key={store.id} value={store.id}>{locationName(store, en)}</option>)}
                </select>
                <ChevronDown size={16} className={w.selectChevron} aria-hidden="true" />
              </span>
            </label>
          )}
          <label>{en ? 'Date' : 'التاريخ'}
            <input name="date" type="date" dir="ltr" className={w.input} value={date} onChange={event => select({ date: event.target.value })} />
          </label>
          <button type="button" className={w.primaryBtn} disabled={!data || !rows.length} onClick={() => setDialog('summary')} aria-haspopup="dialog">
            <FileChartColumn size={16} aria-hidden="true" />{summary}
          </button>
        </div>
      </header>
      <div className={s.filters} role="group" aria-label={en ? 'Daily log section' : 'قسم السجل اليومي'}>
        {available.map(key => (
          <button type="button" className={`${w.chip} ${section === key ? w.chipActive : ''}`}
            key={key} aria-pressed={section === key} onClick={() => select({ section: key })}>
            {sections[key][+en]}
          </button>
        ))}
      </div>
      {error ? (
        <div className={w.toastError} role="alert">
          {en ? 'Could not load the daily log.' : 'تعذّر تحميل السجل اليومي.'}
          <button type="button" className={w.secondaryBtn} onClick={retry}>{en ? 'Try again' : 'إعادة المحاولة'}</button>
        </div>
      ) : !data ? <Empty en={en}>{en ? 'Loading the log…' : 'جارٍ تحميل السجل…'}</Empty>
        : !rows.length ? <Empty en={en}>{en ? 'No entries in this section on this day.' : 'لا توجد سجلات بهذا القسم في اليوم المحدّد.'}</Empty>
          : <View key={section} rows={matches} en={en} open={setDialog} admin={Boolean(stores && !storeId)}
              section={section} label={sections[section][+en]}
              search={<SearchBox en={en} query={query} setQuery={setQuery} />} />}
      {dialog && <LogDialog row={dialog === 'summary' ? null : dialog} rows={rows} site={site}
        date={date} section={section} en={en} dismiss={() => setDialog(null)} />}
      {import.meta.env.DEV && <Switcher active={active} en={en} change={change} />}
    </section>
  );
}

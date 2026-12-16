// Prototype: compare time, product and direction on the existing daily-log routes with ?variant=A|B|C.
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import {
  ArrowDownToLine, ArrowUpFromLine, ChevronDown, ChevronLeft, ChevronRight,
  ClipboardList, FileChartColumn, Search, X,
} from 'lucide-react';
import { formatBusinessDate, formatNum, resolveEffectiveTheme } from './dailyWorkbenchHelpers.mjs';
import { siteTimestampParts } from './reports/siteTimestamp.js';
import { storeDisplayName } from './storeDisplayName.mjs';
import w from './DailyWorkbench.module.css';
import s from './DailyLogPrototype.module.css';

const kinds = {
  pos_sale: ['بيع حضوري', 'In-store sale'],
  transfer_out: ['صرف تحويل', 'Transfer out'],
  transfer_in: ['استلام تحويل', 'Transfer in'],
  stock_intake: ['توريد مخزون', 'Stock intake'],
  return_restock: ['إرجاع صالح للبيع', 'Sellable return'],
  online_order: ['تخصيص طلب أونلاين', 'Online allocation'],
};
const variants = {
  A: ['حسب الوقت', 'By time'],
  B: ['حسب الصنف', 'By product'],
  C: ['الوارد والصادر', 'In and out'],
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

function totals(rows) {
  let incoming = 0;
  let outgoing = 0;
  let sales = 0;
  for (const { quantity_delta: delta, type } of rows) {
    incoming += Math.max(0, delta);
    outgoing += Math.max(0, -delta);
    if (type === 'pos_sale') sales += Math.abs(delta);
  }
  return { incoming, outgoing, sales, net: incoming - outgoing };
}

function NumberValue({ value, signed }) {
  return <bdi dir="ltr" className={w.num}>{signed && value > 0 ? '+' : ''}{formatNum(value)}</bdi>;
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
  const label = en ? 'Product or reference' : 'الصنف أو المرجع';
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

function MovementTable({ rows, en, admin, layout, open, label }) {
  const byProduct = layout === 'product';
  const compact = layout === 'split';
  if (!rows.length) return <Empty en={en}>{en ? 'No movements here.' : 'لا توجد حركات هنا.'}</Empty>;
  return (
    <div className={w.tableWrap}>
      <table className={`${w.dataTable} ${s.table}`} aria-label={label}>
        <thead><tr>
          <th scope="col">{en ? 'Time' : 'الوقت'}</th>
          {!byProduct && <th scope="col">{en ? 'Product' : 'الصنف'}</th>}
          {!compact && <th scope="col">{en ? 'Movement' : 'الحركة'}</th>}
          {admin && !compact && <th scope="col">{en ? 'Location' : 'الموقع'}</th>}
          <th scope="col">{en ? 'Change' : 'التغيّر'}</th>
          <th scope="col">{en ? 'Reference' : 'المرجع'}</th>
        </tr></thead>
        <tbody>
          {rows.map(row => (
            <tr key={row.id}>
              <td><time dateTime={row.occurred_at} dir="ltr">{row.time}</time></td>
              {!byProduct && <td><strong><bdi>{row.product_name || '—'}</bdi></strong>
                {compact && <small>{row.kind}</small>}
              </td>}
              {!compact && <td>{row.kind}</td>}
              {admin && !compact && <td><bdi>{row.location}</bdi></td>}
              <td><strong className={row.quantity_delta > 0 ? w.amountIn : w.amountOut}>
                <NumberValue value={row.quantity_delta} signed />
              </strong></td>
              <td>
                <button type="button" className={s.ref} onClick={() => open(row)} aria-haspopup="dialog">
                  <bdi dir="ltr">{row.reference || (en ? 'Details' : 'التفاصيل')}</bdi>
                </button>
                {admin && compact && <small><bdi>{row.location}</bdi></small>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function ByTime({ rows, en, search, ...table }) {
  const [filter, setFilter] = useState('all');
  const { incoming, outgoing, sales } = totals(rows);
  const groups = [
    ['all', en ? 'All movements' : 'كل الحركات', rows.length, rows],
    ['in', en ? 'Units in' : 'قطع واردة', incoming, rows.filter(row => row.quantity_delta > 0)],
    ['out', en ? 'Units out' : 'قطع صادرة', outgoing, rows.filter(row => row.quantity_delta < 0)],
    ['pos', en ? 'POS units' : 'مبيعات حضورية', sales, rows.filter(row => row.type === 'pos_sale')],
  ];
  const selected = groups.find(([id]) => id === filter);
  const title = en ? 'Latest movements' : 'أحدث الحركات';
  return (
    <section className={w.panel}>
      <header className={w.panelHead}>
        <h2 className={w.panelTitle}>{title}</h2>
        {search}
      </header>
      <div className={s.filters}>
        {groups.map(([id, name, count]) => (
          <button type="button" key={id} aria-pressed={id === filter} onClick={() => setFilter(id)}
            className={`${w.chip} ${id === filter ? w.chipActive : ''}`}>
            {name} <NumberValue value={count} />
          </button>
        ))}
      </div>
      <MovementTable {...table} rows={selected[3]} label={title} en={en} />
    </section>
  );
}

function ByProduct({ rows, en, search, ...table }) {
  const [picked, setPicked] = useState(null);
  const groups = new Map();
  for (const row of rows) {
    const key = row.product_id ?? row.product_name ?? row.id;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(row);
  }
  const key = groups.has(picked) ? picked : groups.keys().next().value;
  const items = groups.get(key);
  const summary = totals(items || []);
  const name = items?.[0].product_name || '—';
  return (
    <div className={s.products}>
      <section className={w.panel}>
        <header className={w.panelHead}>
          <h2 className={w.panelTitle}>{en ? 'Products' : 'الأصناف'} (<NumberValue value={groups.size} />)</h2>
          {search}
        </header>
        <div className={s.list}>
          {Array.from(groups, ([id, group]) => (
            <button type="button" key={id} aria-pressed={id === key} onClick={() => setPicked(id)}>
              <bdi>{group[0].product_name || '—'}</bdi>
              <span className={w.panelHint}>{en ? 'Movements' : 'الحركات'} <NumberValue value={group.length} /></span>
            </button>
          ))}
        </div>
      </section>
      {items ? (
        <section className={w.panel} aria-live="polite">
          <header className={w.panelHead}>
            <div>
              <h2 className={w.panelTitle}><bdi>{name}</bdi></h2>
              <p className={w.panelHint}>{en ? 'Net change in units' : 'صافي التغيّر بالقطع'} <NumberValue value={summary.net} signed /></p>
            </div>
            <div className={s.pair}>
              <span className={w.amountIn}>{en ? 'In' : 'وارد'} <NumberValue value={summary.incoming} /></span>
              <span className={w.amountOut}>{en ? 'Out' : 'صادر'} <NumberValue value={summary.outgoing} /></span>
            </div>
          </header>
          <MovementTable {...table} layout="product" rows={items} label={name} en={en} />
        </section>
      ) : <Empty en={en} />}
    </div>
  );
}

function ByDirection({ rows, en, search, ...table }) {
  const { incoming, outgoing, net } = totals(rows);
  return (
    <>
      <div className={s.compare}>
        {search}
        <strong>{en ? 'Net change in units' : 'صافي التغيّر بالقطع'} <NumberValue value={net} signed /></strong>
      </div>
      <div className={s.columns}>
        {[
          [en ? 'Incoming' : 'الوارد', ArrowDownToLine, incoming, w.amountIn, rows.filter(row => row.quantity_delta > 0)],
          [en ? 'Outgoing' : 'الصادر', ArrowUpFromLine, outgoing, w.amountOut, rows.filter(row => row.quantity_delta < 0)],
        ].map(([title, Icon, count, tone, items]) => (
          <section className={w.panel} key={title}>
            <header className={w.panelHead}>
              <div className={w.panelTitleRow}>
                <Icon size={18} className={tone} aria-hidden="true" />
                <h2 className={w.panelTitle}>{title}</h2>
              </div>
              <strong className={tone}><NumberValue value={count} /> {en ? 'units' : 'قطعة'}</strong>
            </header>
            <MovementTable {...table} layout="split" rows={items} label={title} en={en} />
          </section>
        ))}
      </div>
    </>
  );
}

function LogDialog({ row, rows, date, site, en, dismiss }) {
  const ref = useRef(null);
  useEffect(() => {
    const dialog = ref.current;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  const summary = totals(rows);
  const details = row ? [
    [en ? 'Product' : 'الصنف', row.product_name],
    [en ? 'Movement' : 'الحركة', row.kind],
    [en ? 'Time' : 'الوقت', row.time],
    [en ? 'Change in units' : 'التغيّر بالقطع', <NumberValue value={row.quantity_delta} signed />],
    [en ? 'Recorded by' : 'المنفّذ', row.actor],
    [en ? 'Reference' : 'المرجع', row.reference],
  ] : null;
  return (
    <dialog ref={ref} className={`${w.modal} ${s.dialog}`} aria-labelledby="daily-dialog" onCancel={dismiss}>
      <header className={w.modalHead}>
        <div>
          <h2 className={w.modalTitle} id="daily-dialog">{row ? (en ? 'Movement details' : 'تفاصيل الحركة') : (en ? 'Day summary' : 'ملخّص اليوم')}</h2>
          <p className={w.modalSub}><bdi>{row?.location || site}</bdi> · <bdi dir="ltr">{formatBusinessDate(date)}</bdi></p>
        </div>
        <button type="button" className={w.modalClose} onClick={dismiss} aria-label={en ? 'Close' : 'إغلاق'}><X size={18} /></button>
      </header>
      <div className={w.modalBody}>
        {details ? (
          <dl className={s.details}>
            {details.map(([title, value]) => <div key={title}><dt>{title}</dt><dd><bdi>{value || '—'}</bdi></dd></div>)}
          </dl>
        ) : (
          <>
            <table className={`${w.dataTable} ${s.table}`}>
              <thead><tr>{(en ? ['Movement', 'Count', 'In', 'Out'] : ['نوع الحركة', 'الحركات', 'وارد', 'صادر']).map(item => <th key={item} scope="col">{item}</th>)}</tr></thead>
              <tbody>
                {Array.from(new Set(rows.map(item => item.kind)), kind => {
                  const group = rows.filter(item => item.kind === kind);
                  const amounts = totals(group);
                  return <tr key={kind}><td>{kind}</td><td>{formatNum(group.length)}</td><td>{formatNum(amounts.incoming)}</td><td>{formatNum(amounts.outgoing)}</td></tr>;
                })}
              </tbody>
              <tfoot><tr><td>{en ? 'Total' : 'المجموع'}</td><td>{formatNum(rows.length)}</td><td>{formatNum(summary.incoming)}</td><td>{formatNum(summary.outgoing)}</td></tr></tfoot>
            </table>
            <strong>{en ? 'Net change in units' : 'صافي التغيّر بالقطع'} <NumberValue value={summary.net} signed /></strong>
          </>
        )}
      </div>
    </dialog>
  );
}

const views = { A: ByTime, B: ByProduct, C: ByDirection };

export default function DailyLogPrototype({ preferences, variant, date, storeId, stores, data, error, retry, change }) {
  const en = preferences.language === 'en';
  const prefersDark = useSyncExternalStore(watchTheme, () => dark.matches);
  const active = Object.hasOwn(views, variant) ? variant : 'A';
  const View = views[active];
  const [query, setQuery] = useState('');
  const [dialog, setDialog] = useState(null);
  const locations = useMemo(() => new Map(stores?.map(store => [String(store.id), locationName(store, en)])), [stores, en]);
  const site = stores ? locations.get(storeId) || (en ? 'All locations' : 'كل المواقع') : locationName(data?.store, en);
  const rows = useMemo(() => (data?.movements ?? []).map(row => {
    const parts = siteTimestampParts(row.occurred_at, data.timezone);
    return {
      ...row,
      time: parts ? `${parts.hour}:${parts.minute}` : '—',
      location: data.store ? site : locations.get(String(row.store_id)) || row.store_name || '—',
      kind: kinds[row.type]?.[+en] || row.type,
    };
  }), [data, locations, site, en]);
  const term = query.trim().toLowerCase();
  const matches = term ? rows.filter(row => [row.product_name, row.reference].some(value => value?.toLowerCase().includes(term))) : rows;
  const summary = en ? 'Day summary' : 'ملخّص اليوم';
  return (
    <section className={`${w.workbench} ${s.page}`} lang={en ? 'en' : 'ar'} dir={en ? 'ltr' : 'rtl'}
      data-theme={resolveEffectiveTheme(preferences.theme, prefersDark)} aria-labelledby="daily-log-heading">
      <header className={w.pageHeader}>
        <div className={w.pageHeadingGroup}>
          <div className={w.headerGlyph}><ClipboardList size={26} aria-hidden="true" /></div>
          <div>
            <h1 className={w.pageTitle} id="daily-log-heading">{en ? 'Daily stock log' : 'السجل اليومي'}</h1>
            <p className={w.pageSubtitle}>{en ? 'Stock movements' : 'حركات المخزون'} {site && <> · <bdi>{site}</bdi></>}</p>
          </div>
        </div>
        <div className={s.controls}>
          {stores && (
            <label>{en ? 'Location' : 'الموقع'}
              <span className={w.selectWrap}>
                <select className={w.selectInput} name="store_id" value={storeId} onChange={event => change({ store_id: event.target.value })}>
                  <option value="">{en ? 'All locations' : 'كل المواقع'}</option>
                  {stores.map(store => <option key={store.id} value={store.id}>{locationName(store, en)}</option>)}
                </select>
                <ChevronDown size={16} className={w.selectChevron} aria-hidden="true" />
              </span>
            </label>
          )}
          <label>{en ? 'Date' : 'التاريخ'}
            <input name="date" type="date" dir="ltr" className={w.input} value={date} onChange={event => change({ date: event.target.value })} />
          </label>
          <button type="button" className={w.primaryBtn} disabled={!data} onClick={() => setDialog('summary')} aria-haspopup="dialog">
            <FileChartColumn size={16} aria-hidden="true" />{summary}
          </button>
        </div>
      </header>
      {error ? (
        <div className={w.toastError} role="alert">
          {en ? 'Could not load the daily log.' : 'تعذّر تحميل السجل اليومي.'}
          <button type="button" className={w.secondaryBtn} onClick={retry}>{en ? 'Try again' : 'إعادة المحاولة'}</button>
        </div>
      ) : !data ? <Empty en={en}>{en ? 'Loading the log…' : 'جارٍ تحميل السجل…'}</Empty>
        : !rows.length ? <Empty en={en}>{en ? 'No stock movements on this date. Choose another day.' : 'لا توجد حركات مخزون بهذا التاريخ. اختر يوماً آخر.'}</Empty>
          : <View rows={matches} en={en} open={setDialog} admin={Boolean(stores)}
              search={<SearchBox en={en} query={query} setQuery={setQuery} />} />}
      {dialog && <LogDialog row={dialog === 'summary' ? null : dialog} rows={rows} site={site}
        date={date} en={en} dismiss={() => setDialog(null)} />}
      {import.meta.env.DEV && <Switcher active={active} en={en} change={change} />}
    </section>
  );
}

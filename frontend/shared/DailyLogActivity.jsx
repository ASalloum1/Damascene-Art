// Daily log A, ordered by time within the selected section.
import { useEffect, useId, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { ChevronDown, ClipboardList, FileChartColumn, Image as ImageIcon, Search } from 'lucide-react';
import StaffDialogClose from './StaffDialogClose.jsx';
import CourierPayment from './CourierPayment.jsx';
import { apiErrorMessage } from './apiErrorMessages.mjs';
import { countWords } from './countWords.mjs';
import { expenseDescription } from './expenseDescription.mjs';
import { productSummary } from './productSummary.mjs';
import { formatBusinessDate, formatMoney, formatNum, resolveEffectiveTheme, toCents } from './dailyWorkbenchHelpers.mjs';
import { statusLabel } from './specialRequests/requestsModel.js';
import ImageLightbox from './ImageLightbox.jsx';
import LoadFailure from './LoadFailure.jsx';
import { timeText } from './staffDateTime.mjs';
import { storeDisplayName } from './storeDisplayName.mjs';
import look from './tabLook.module.css';
import w from './DailyWorkbench.module.css';
import s from './DailyLogActivity.module.css';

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
  refused_parcel: ['طرد مرفوض', 'Refused parcel'],
  transfer_out: ['تحويل صادر', 'Transfer out'],
  transfer_in: ['تحويل وارد', 'Transfer in'],
  stock_intake: ['توريد مخزون', 'Stock intake'],
  wholesale: ['طلب جملة', 'Wholesale request'],
  custom: ['طلب مخصص', 'Custom order'],
  restoration: ['طلب ترميم', 'Restoration request'],
  supplies: ['مستلزمات', 'Supplies'],
  transport: ['نقل', 'Transport'],
  staff: ['موظفين', 'Staff'],
  misc: ['متفرقات', 'Other'],
};
const parcelConditions = {
  intact: ['سليمة', 'Intact'],
  damaged: ['تالفة', 'Damaged'],
  missing: ['ناقصة', 'Missing'],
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
    const type = row.type;
    // A restoration is a custom order, counted with them, under its own name (#415).
    const key = row.restoration ? 'restoration' : row.category || type;
    const section = type === 'expense' ? 'expenses'
      : type === 'custom' || type === 'wholesale' ? 'requests'
        : type.startsWith('transfer_') ? 'transfers' : type === 'stock_intake' ? 'intake' : 'sales';
    const names = row.lines?.map(line => line.name).filter(Boolean) || [];
    // Keep detail searchable by every name, even when the table shows only the first.
    const items = type === 'refused_parcel' ? [...new Set(names)] : names;
    const description = type === 'expense' ? expenseDescription(row, en) : row.description;
    const detail = items.join(en ? ', ' : '، ') || row.product_name || description || '—';
    const quantity = row.quantity_delta ?? row.lines?.reduce((sum, line) => sum + Number(line.quantity), 0);
    const site = data.store ? locationName(data.store, en) : locations.get(String(row.store_id));
    groups[section].push({
      ...row, description, detail, productSummary: productSummary(items, en), quantity,
      second: type.endsWith('_return') || type === 'transfer_out' || type === 'wholesale',
      time: timeText(row.occurred_at, en, data.timezone),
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
  return <bdi dir="ltr" className={w.num}>{formatMoney(cents / 100)}</bdi>;
}

function UnitCount({ count, en }) {
  return <bdi>{countWords('piece', count, en ? 'en' : 'ar')}</bdi>;
}

function Total({ rows, section, en }) {
  if (section === 'requests') return <bdi>{formatNum(rows.length)}</bdi>;
  if (section === 'intake' || section === 'transfers') {
    const units = rows.reduce((sum, row) => sum + Math.abs(row.quantity), 0);
    return <UnitCount count={units} en={en} />;
  }
  return <Money cents={rows.reduce((sum, row) => sum + toCents(row.amount), 0)} />;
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

function ActivityTable({ rows, en, admin, section, open, label }) {
  const t = (arabic, english) => en ? english : arabic;
  const special = section === 'requests';
  const stock = ['transfers', 'intake'].includes(section);
  const detailTitle = section === 'expenses' ? (en ? 'Description' : 'البيان') : (en ? 'Item' : 'المنتج');
  if (!rows.length) return <Empty en={en} />;
  return (
    <div className={w.tableWrap}>
      <table className={`${w.dataTable} ${s.table}`} aria-label={label}>
        <thead><tr>
          <th scope="col">{en ? 'Time' : 'الوقت'}</th>
          <th scope="col">{detailTitle}</th>
          <th scope="col">{en ? 'Type' : 'النوع'}</th>
          {admin && !special && <th scope="col">{en ? 'Location' : 'الموقع'}</th>}
          <th scope="col">{special ? (en ? 'Status' : 'الحالة') : stock ? (en ? 'Units' : 'الكمية') : (en ? 'Amount' : 'المبلغ')}</th>
          <th scope="col">{en ? 'Reference' : 'المرجع'}</th>
        </tr></thead>
        <tbody>
          {rows.map(row => (
            <tr key={row.id}>
              <td><time dateTime={row.occurred_at}><bdi>{row.time}</bdi></time></td>
              <td>
                <strong>
                  <bdi>{row.productSummary?.first ?? row.detail}</bdi>
                  {row.productSummary && (
                    <> <bdi><bdi dir="ltr">{row.productSummary.count}</bdi> {row.productSummary.label}</bdi></>
                  )}
                </strong>
                {!stock && row.quantity > 0 && <small><UnitCount count={row.quantity} en={en} /></small>}
                {row.otherSite && <small>{row.second ? (en ? 'To' : 'إلى') : (en ? 'From' : 'من')} <bdi>{row.otherSite}</bdi></small>}
              </td>
              <td><bdi>{row.kind}</bdi></td>
              {admin && !special && <td><bdi>{row.location}</bdi></td>}
              <td>
                {special ? (
                  <bdi>{statusLabel(row.status, en)}</bdi>
                ) : row.type === 'refused_parcel' ? (
                  row.courier_paid == null ? '—' : (
                    <span className={s.courierPayment}><CourierPayment amount={row.courier_paid} t={t} /></span>
                  )
                ) : (
                  <strong className={row.second || section === 'expenses' ? w.amountOut : w.amountIn}>
                    {stock ? <bdi dir="ltr">{formatNum(Math.abs(row.quantity))}</bdi> : <Money cents={toCents(row.amount)} />}
                  </strong>
                )}
              </td>
              <td>
                <button type="button" className={s.ref} onClick={() => open(row)} aria-haspopup="dialog">
                  <bdi dir="ltr">{row.reference}</bdi>
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function summarizedRows(rows) {
  return rows.filter(row => row.type !== 'refused_parcel');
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
          <Summary {...table} rows={summarizedRows(table.rows)} />
        </div>
        {search}
      </header>
      <ActivityTable {...table} />
    </section>
  );
}

// In a list of lines (`column`), the photo button takes a fixed slot at the start edge, kept
// empty for a line without photos, so the buttons share one column and the names one edge.
// The label sets its own direction: a <bdi> around it cannot find one, since the name is isolated.
function ProductLabel({ item, name, en, onPreview, column }) {
  const nameId = useId();
  const condition = item.condition && <> · {parcelConditions[item.condition]?.[+en]}</>;
  const photos = item.image_urls?.length > 0;
  if (!photos && !column) return <><bdi>{name}</bdi>{condition}</>;

  function open(event) {
    event.currentTarget.focus();
    onPreview(name, item.image_urls);
  }
  const tooltip = en ? 'View product photos' : 'عرض صور المنتج';
  return (
    <span className={s.productLabel} dir={en ? 'ltr' : 'rtl'}>
      {photos ? (
        <button type="button" className={`${w.secondaryBtn} ${s.photoIcon}`}
          aria-haspopup="dialog" aria-label={tooltip} aria-describedby={nameId} title={tooltip} onClick={open}>
          <ImageIcon size={16} aria-hidden="true" />
        </button>
      ) : <span className={s.photoSlot} />}
      <span className={s.productName}><bdi id={nameId}>{name}</bdi>{condition}</span>
    </span>
  );
}

function LogDialog({ row, rows, date, site, en, section, dismiss, onCorrectCourier }) {
  const ref = useRef(null);
  const [preview, setPreview] = useState(null);
  useEffect(() => {
    const dialog = ref.current;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  function close() {
    // Close while the dialog is still mounted so focus returns to its opener.
    ref.current.close();
    dismiss();
  }
  function showPhotos(name, urls) {
    setPreview({ name, gallery: urls.map(url => ({ url, alt: name })), index: 0, target: ref.current });
  }
  // Lines reserve the photo slot only when one of them has photos; otherwise nothing moves.
  const photoColumn = Boolean(row?.lines?.some(line => line.image_urls?.length));
  function productLabel(item, name, column = false) {
    return <ProductLabel item={item} name={name} en={en} onPreview={showPhotos} column={column} />;
  }
  const details = row ? [
    [en ? 'Time' : 'الوقت', row.time],
    [en ? 'Type' : 'النوع', row.kind],
    [en ? 'Description' : 'البيان', row.description || (!row.lines?.length && productLabel(row, row.detail)), row.description ? 'auto' : undefined],
    ...(row.lines || []).map(line => [
      productLabel(line, line.name || '—', photoColumn),
      formatNum(line.quantity),
    ]),
    [en ? 'Units' : 'الكمية', row.quantity_delta && formatNum(Math.abs(row.quantity_delta))],
    [row.second ? (en ? 'To' : 'إلى') : (en ? 'From' : 'من'), row.otherSite],
    [en ? 'Amount' : 'المبلغ', row.amount != null && <Money cents={toCents(row.amount)} />],
    [en ? 'Status' : 'الحالة', row.status && statusLabel(row.status, en)],
    [en ? 'Recorded by' : 'المنفّذ', row.actor],
    [en ? 'Order' : 'الطلب', row.order_number, 'ltr'],
    [en ? 'Invoice' : 'الفاتورة', row.invoice_number, 'ltr'],
    [en ? 'Reference' : 'المرجع', row.reference, 'ltr'],
  ].filter(([, value]) => value) : null;
  return (
    <dialog ref={ref} className={`${w.modal} ${s.dialog}`} data-staff-popup="" aria-labelledby="daily-dialog" onCancel={close}>
      <header className={w.modalHead} data-staff-dialog-header="accent">
        <div>
          <h2 className={w.modalTitle} id="daily-dialog">{row ? (en ? 'Entry details' : 'تفاصيل الحركة') : sections[section][+en]}</h2>
          <p className={w.modalSub}><bdi>{row?.location || site}</bdi> · <bdi dir="ltr">{formatBusinessDate(date)}</bdi></p>
        </div>
        <StaffDialogClose label={en ? 'Close' : 'إغلاق'} onClose={close} />
      </header>
      <div className={w.modalBody}>
        {details ? (
          <dl className={s.details}>
            {details.map(([title, value, dir], i) => (
              <div key={i}>
                {/* A product line keeps the dialog's direction, so its photo slot stays at the start edge. */}
                <dt>{typeof title === 'string' ? <bdi>{title}</bdi> : title}</dt>
                <dd dir={dir === 'auto' ? 'auto' : undefined}>{dir === 'auto' ? value : <bdi dir={dir}>{value}</bdi>}</dd>
              </div>
            ))}
          </dl>
        ) : (
          <>
            <Summary rows={rows} en={en} section={section} />
            <dl className={s.details}>
              {Array.from(new Set(rows.map(item => item.kind)), kind => {
                const group = rows.filter(item => item.kind === kind);
                return <div key={kind}><dt><bdi>{kind}</bdi></dt><dd><Total rows={group} section={section} en={en} /></dd></div>;
              })}
            </dl>
          </>
        )}
      </div>
      {onCorrectCourier && row?.type === 'refused_parcel' && row.courier_paid != null && (
        <footer className={w.modalFooter} data-staff-dialog-footer="">
          <button type="button" className={w.primaryBtn} aria-haspopup="dialog" onClick={() => {
            close();
            onCorrectCourier(row);
          }}>
            {en ? 'Correct courier payment' : 'تصحيح مبلغ المندوب'}
          </button>
        </footer>
      )}
      {preview && (
        <ImageLightbox title={<bdi>{preview.name}</bdi>} english={en} portalTarget={preview.target}
          gallery={preview.gallery} activeIndex={preview.index}
          onIndexChange={index => setPreview({ ...preview, index })} onClose={() => setPreview(null)} />
      )}
    </dialog>
  );
}

function availableSections(stores, storeId) {
  const warehouse = stores?.some(store => String(store.id) === storeId && store.system_key === 'central-warehouse');
  return Object.keys(sections).filter(key => {
    if (warehouse) return key === 'transfers' || key === 'intake';
    return key !== 'requests' || (stores && !storeId);
  });
}

export default function DailyLogActivity({ preferences, category, date, storeId, stores, data, error, retry, change, CourierDialog }) {
  const en = preferences.language === 'en';
  const prefersDark = useSyncExternalStore(watchTheme, () => dark.matches);
  const [query, setQuery] = useState('');
  const [dialog, setDialog] = useState(null);
  const locations = useMemo(() => new Map(stores?.map(store => [String(store.id), locationName(store, en)])), [stores, en]);
  const site = stores ? locations.get(storeId) || (en ? 'All locations' : 'كل المواقع') : locationName(data?.store, en);
  const groups = useMemo(() => groupActivities(data, locations, en), [data, locations, en]);
  const available = availableSections(stores, storeId);
  const waitingForLocation = storeId && stores?.length === 0;
  const section = available.includes(category) ? category : available[0];
  // A notification or history navigation can change the scope without clicking a filter.
  const scope = JSON.stringify([date, storeId, section]);
  const [previousScope, setPreviousScope] = useState(scope);
  if (previousScope !== scope) {
    setPreviousScope(scope);
    setQuery('');
    setDialog(null);
  }
  useEffect(() => {
    if (data && category && section !== category) change({ section });
  }, [category, change, data, section]);
  const rows = groups[section];
  const term = query.trim().toLowerCase();
  const matches = term ? rows.filter(row => [row.detail, row.description, row.reference, row.order_number, row.invoice_number, row.kind, row.otherSite]
    .some(value => value?.toLowerCase().includes(term))) : rows;
  const summary = en ? 'Section summary' : 'ملخّص القسم';
  function select(filters) {
    const allowed = availableSections(stores, filters.store_id ?? storeId);
    const next = filters.section ?? section;
    change({ ...filters, section: allowed.includes(next) ? next : allowed[0] });
  }
  return (
    <section className={`daily-log-page ${w.workbench} ${s.page}`} lang={en ? 'en' : 'ar'} dir={en ? 'ltr' : 'rtl'}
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
          <button type="button" className={w.primaryBtn} disabled={!data || !summarizedRows(rows).length} onClick={() => setDialog('summary')} aria-haspopup="dialog">
            <FileChartColumn size={16} aria-hidden="true" />{summary}
          </button>
        </div>
      </header>
      <div className={s.filters} role="group" aria-label={en ? 'Daily log section' : 'قسم السجل اليومي'}>
        {!waitingForLocation && available.map(key => (
          <button type="button" className={`${look.chip} ${w.chip}`}
            key={key} aria-pressed={section === key} onClick={() => select({ section: key })}>
            {sections[key][+en]}
          </button>
        ))}
      </div>
      {error ? (
        <LoadFailure
          title={en ? 'Could not load the daily log' : 'تعذّر تحميل السجل اليومي'}
          cause={apiErrorMessage(error, { lang: en ? 'en' : 'ar' })}
          onRetry={retry}
        />
      ) : !data ? <Empty en={en}>{en ? 'Loading the log…' : 'جارٍ تحميل السجل…'}</Empty>
        : !rows.length ? <Empty en={en}>{en ? 'No entries in this section on this day.' : 'لا توجد سجلات بهذا القسم في اليوم المحدّد.'}</Empty>
          : <ByTime key={section} rows={matches} en={en} open={setDialog} admin={Boolean(stores && !storeId)}
              section={section} label={sections[section][+en]}
              search={<SearchBox en={en} query={query} setQuery={setQuery} />} />}
      {CourierDialog && dialog?.parcel ? (
        <CourierDialog parcel={dialog.parcel} onClose={() => setDialog(null)} onSaved={() => {
          setDialog(null);
          retry();
        }} />
      ) : dialog && (
        <LogDialog row={dialog === 'summary' ? null : dialog} rows={summarizedRows(rows)} site={site}
          date={date} section={section} en={en} dismiss={() => setDialog(null)}
          onCorrectCourier={CourierDialog && (parcel => setDialog({ parcel }))} />
      )}
    </section>
  );
}

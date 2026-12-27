// The daily log: what happened on one day, one section at a time and the newest first (#348, design A).
import { useEffect, useMemo, useState } from 'react';
import { CalendarDays, FileChartColumn } from 'lucide-react';
import { apiErrorMessage } from './apiErrorMessages.mjs';
import { countWords } from './countWords.mjs';
import EntriesTable from './dailyLog/EntriesTable.jsx';
import EntryPanel from './dailyLog/EntryPanel.jsx';
import { Sides } from './dailyLog/Figures.jsx';
import { locationName, rowsBySection, searchRows, SECTIONS, sectionsOf, sectionTotals, totalsOf } from './dailyLog/logModel.mjs';
import SectionSummary from './dailyLog/SectionSummary.jsx';
import s from './dailyLog/dailyLog.module.css';
import LoadFailure from './LoadFailure.jsx';
import { tr } from './reports/reportFormat.js';
import PageHead from './staffShell/PageHead.jsx';
import Button from './ui/Button.jsx';
import c from './ui/controls.module.css';
import DateField from './ui/DateField.jsx';
import { siteToday } from './ui/dayText.mjs';
import PageActions from './ui/PageActions.jsx';
import EmptyList from './ui/EmptyList.jsx';
import EmptyState from './ui/EmptyState.jsx';
import SearchInput from './ui/SearchInput.jsx';
import Tabs from './ui/Tabs.jsx';
import t from './ui/table.module.css';

export default function DailyLogActivity({ preferences, category, date, storeId, stores, data, error, retry, change, drawCode, onOpenOrder, CourierDialog }) {
  const english = preferences.language === 'en';
  const say = tr(english);
  const [query, setQuery] = useState('');
  const [openId, setOpenId] = useState(null);
  const [dialog, setDialog] = useState(null);

  const locations = useMemo(() => new Map(stores?.map((store) => [String(store.id), locationName(store, english)])), [stores, english]);
  const sections = useMemo(() => rowsBySection(data, locations, english), [data, locations, english]);
  const available = sectionsOf(stores, storeId);
  const section = available.includes(category) ? category : available[0];
  const place = stores ? locations.get(storeId) || say('كل المواقع', 'All locations') : locationName(data?.store, english);

  // A notification or the browser's own Back can change the day without a press on this page.
  const scope = JSON.stringify([date, storeId, section]);
  const [shownScope, setShownScope] = useState(scope);
  if (shownScope !== scope) {
    setShownScope(scope);
    setQuery('');
    setOpenId(null);
    setDialog(null);
  }
  useEffect(() => {
    if (data && category && section !== category) change({ section });
  }, [category, change, data, section]);

  const rows = sections[section];
  const searching = query.trim() !== '';
  const found = useMemo(() => searchRows(rows, query), [rows, query]);
  const open = openId && rows.find((row) => row.id === openId);
  const label = SECTIONS[section][+english];

  function select(filters) {
    const allowed = sectionsOf(stores, filters.store_id ?? storeId);
    const next = filters.section ?? section;
    change({ ...filters, section: allowed.includes(next) ? next : allowed[0] });
  }

  let content;
  if (error) {
    content = <LoadFailure title={say('تعذّر تحميل السجل اليومي', 'Could not load the daily log')} cause={apiErrorMessage(error, { lang: english ? 'en' : 'ar' })} onRetry={retry} />;
  } else if (!data) {
    content = <Note>{say('جارٍ تحميل السجل…', 'Loading the log…')}</Note>;
  } else if (!rows.length) {
    const narrowed = Boolean(stores && storeId);
    content = (
      <div role="status">
        <EmptyState icon={CalendarDays}
          title={narrowed ? say(<>لا حركات في هذا القسم في <bdi>{place}</bdi> هذا اليوم</>, <>No entries in this section at <bdi>{place}</bdi> on this day</>) : say('لا حركات في هذا القسم هذا اليوم', 'No entries in this section on this day')}
          actionLabel={narrowed ? say('كل المواقع', 'All locations') : undefined} onAction={() => select({ store_id: '' })} />
      </div>
    );
  } else {
    content = (
      <>
        {found.length ? (
          <EntriesTable section={section} rows={found} english={english} withPlace={Boolean(stores && !storeId)} openId={openId} onOpen={setOpenId} label={label} />
        ) : <EmptyList icon={CalendarDays} english={english} filtered noMatch={say('لا توجد حركات مطابقة', 'No entries match')} onClear={() => setQuery('')} />}
        <div className={s.foot}>
          <span data-count={searching ? undefined : ''}>{searching ? say(`نتائج البحث: ${found.length} من ${rows.length}`, `Found: ${found.length} of ${rows.length}`) : countWords('movement', rows.length, english ? 'en' : 'ar')}</span>
          <div className={s.sums}>
            <Sides section={section} english={english} values={searching ? totalsOf(section, found) : sectionTotals(section, rows, data.totals)} />
            <Button variant="outline" size="sm" icon={FileChartColumn} disabled={!rows.some((row) => row.counted)} aria-haspopup="dialog" onClick={() => setDialog('summary')}>
              {say('ملخّص القسم', 'Section summary')}
            </Button>
          </div>
        </div>
      </>
    );
  }

  return (
    <section className={`daily-log-page ${s.page}`} lang={english ? 'en' : 'ar'} dir={english ? 'ltr' : 'rtl'} aria-label={say('السجل اليومي', 'Daily log')}>
      <PageHead help={say('كل ما جرى في يوم واحد، حركة حركة. مجاميع الفترات في «التقارير والإحصائيات».', 'Everything that happened on one day, entry by entry. Totals for a period are in Reports & Statistics.')} />

      <Tabs
        // A warehouse from a link shows its own sections once its name is known.
        tabs={storeId && stores?.length === 0 ? [] : available.map((key) => ({ id: key, label: SECTIONS[key][+english], count: sections[key].length || null }))}
        activeTab={section}
        onChange={(key) => select({ section: key })}
        label={say('قسم السجل اليومي', 'Daily log section')}
        panelId={() => 'daily-log-panel'}
        tabId={(key) => `daily-log-tab-${key}`}
        end={(
          <div className={s.tools}>
            {rows.length ? (
              <div className={s.search}>
                <SearchInput name="search" lang={english ? 'en' : 'ar'} value={query} onChange={setQuery}
                  label={say('بحث بالاسم أو المرجع', 'Search by name or reference')} placeholder={say('الاسم أو المرجع…', 'Name or reference…')} />
              </div>
            ) : null}
            <PageActions>
              {stores ? (
                <select className={`${c.field} ${s.store}`} name="store_id" aria-label={say('الموقع', 'Location')} value={storeId} onChange={(event) => select({ store_id: event.target.value })}>
                  <option value="">{say('كل المواقع', 'All locations')}</option>
                  {stores.map((store) => <option key={store.id} value={store.id}>{locationName(store, english)}</option>)}
                </select>
              ) : null}
              <DateField name="date" label={say('التاريخ', 'Date')} value={date} max={siteToday()} onChange={(day) => select({ date: day })} />
            </PageActions>
          </div>
        )}
      />

      <div role="tabpanel" id="daily-log-panel" aria-labelledby={`daily-log-tab-${section}`} className={error ? undefined : t.card}>{content}</div>

      {open ? (
        <EntryPanel row={open} rows={found.includes(open) ? found : rows} date={date} english={english} drawCode={drawCode}
          storeName={stores ? stores.find((store) => store.id === open.store_id)?.name : data.store.name}
          onSelect={setOpenId} onOpenOrder={onOpenOrder} onClose={() => setOpenId(null)}
          onCorrectCourier={CourierDialog && ((parcel) => { setOpenId(null); setDialog(parcel); })} />
      ) : null}
      {dialog === 'summary' ? (
        <SectionSummary section={section} rows={rows} totals={data.totals} place={place} date={date} searching={searching} english={english} onClose={() => setDialog(null)} />
      ) : dialog && CourierDialog ? (
        <CourierDialog parcel={dialog} onClose={() => setDialog(null)} onSaved={() => { setDialog(null); retry(); }} />
      ) : null}
    </section>
  );
}

function Note({ children }) {
  return <p className={s.note} role="status">{children}</p>;
}

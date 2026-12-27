// One branch beside the list of stores (#404): how its month goes, its day, who runs it, and where it is.
import { useState } from 'react';
import { ChartNoAxesColumn, CircleAlert, Landmark, Mail, Package, Pencil, Phone, Power } from 'lucide-react';
import { daysOff } from '../../../../../shared/branchRows.mjs';
import { countWords } from '../../../../../shared/countWords.mjs';
import { centsText } from '../../../../../shared/home/homeModel.mjs';
import Change from '../../../../../shared/reports/Change.jsx';
import { earlierName, moneyOf } from '../../../../../shared/reports/overviewModel.mjs';
import { weekdayText } from '../../../../../shared/staffDateTime.mjs';
import useNeighbours from '../../../../../shared/useNeighbours.js';
import Badge from '../../../../../shared/ui/Badge.jsx';
import Button from '../../../../../shared/ui/Button.jsx';
import c from '../../../../../shared/ui/controls.module.css';
import Modal from '../../../../../shared/ui/Modal.jsx';
import RecordNav from '../../../../../shared/ui/RecordNav.jsx';
import Switch from '../../../../../shared/ui/Switch.jsx';
import { MonthSales, onlineSwitchName } from './branchParts.jsx';
import s from './Branches.module.css';

/** «10:00» and «22:30» as the staff read the hour: «10:00 ص», «10:30 م». */
function clockText(time, english) {
  const [hour, minute = '00'] = String(time).split(':');
  const half = Number(hour) >= 12 ? (english ? 'PM' : 'م') : (english ? 'AM' : 'ص');
  return `${String(Number(hour) % 12 || 12).padStart(2, '0')}:${minute} ${half}`;
}

// 4 January 2026 was a Sunday, the first number of the week.
const weekday = (number, english) => weekdayText(`2026-01-${String(4 + number).padStart(2, '0')}`, english);

/**
 * @param {Array} rows — the branches as the list shows them; ‹ and › step through them
 * @param {object|undefined} manager — the manager's account, for a disabled one and a phone
 * @param {boolean} suspended — a window of the page stands above it
 * @param {function} onSelect — takes a store's id
 * @param {function} onVisit — `(page, options)`, opens another page about this branch
 */
export default function BranchPanel({ row, rows, before, manager, english, suspended, locked, busyKey, onSelect, onClose, onEdit, onPower, onToggleOnline, onVisit }) {
  const tx = (ar, en) => (english ? en : ar);
  const { store, month, day, source } = row;
  const list = rows.map((item) => ({ id: item.store.id }));
  const place = useNeighbours(list, store.id);
  const [opened] = useState(() => ({ id: store.id, by: document.activeElement }));
  const giveBack = () => (opened.id === store.id && opened.by !== document.body && opened.by?.isConnected ? opened.by : document.querySelector(`[data-branch="${store.id}"]`) ?? true);
  const active = store.status === 'active';
  const waiting = store.orders_to_prepare_count ?? 0;
  const off = daysOff(store.visit);
  const money = (amount) => <bdi dir="ltr">{amount}</bdi>;
  const fact = (name, value) => <div><dt>{name}</dt><dd>{value}</dd></div>;

  return (
    <Modal
      isOpen variant="sheet" testId="branch-panel" suspended={suspended} onClose={onClose} finalFocus={giveBack}
      lang={english ? 'en' : 'ar'} dir={english ? 'ltr' : 'rtl'} closeLabel={tx('إغلاق', 'Close')}
      title={<bdi>{store.name}</bdi>}
      subtitle={store.visit?.name_en && store.visit.name_en !== store.name ? <bdi>{store.visit.name_en}</bdi> : null}
      headerEnd={rows.length > 1 ? <RecordNav place={place} total={rows.length} onSelect={({ id }) => onSelect(id)} previous={tx('المتجر السابق', 'Previous store')} next={tx('المتجر التالي', 'Next store')} /> : null}
      footer={(
        <div className={s.foot}>
          <Button icon={Pencil} variant="outline" disabled={locked} onClick={() => onEdit(store)}>{tx('تعديل البيانات', 'Edit details')}</Button>
          <button type="button" className={active ? c.dangerQuiet : c.ghost} disabled={locked} onClick={() => onPower(store)}>
            <Power size={18} strokeWidth={1.75} aria-hidden="true" />{active ? tx('تعطيل المتجر', 'Disable store') : tx('تفعيل المتجر', 'Enable store')}
          </button>
        </div>
      )}
    >
      <article className={s.panel} key={store.id}>
        <section aria-label={tx('هذا الشهر', 'This month')}>
          <h3>{tx('مبيعات الشهر', 'Sales this month')}</h3>
          <p className={s.net}><MonthSales row={row} tx={tx} /><Change change={month?.change} english={english} empty={null} /></p>
          {month && before ? <p className={s.quiet}>{earlierName(before, english)}: {money(moneyOf(month.before_net_amount))}</p> : null}
          {row.sold === null ? <p className={s.quiet} role="status">{tx('تعذّر تحميل مبيعات هذا الشهر.', 'The sales of this month could not be loaded.')}</p> : null}
          {month ? (
            <dl className={s.facts}>
              {fact(tx('عمليات البيع', 'Sales'), month.sales_count)}
              {fact(tx('متوسط العملية', 'Average sale'), money(moneyOf(month.average_amount)))}
              {fact(tx('المردود', 'Refunded'), money(moneyOf(month.refunds_amount)))}
            </dl>
          ) : null}
        </section>

        <section aria-label={tx('اليوم', 'Today')}>
          <h3>{tx('اليوم', 'Today')}</h3>
          {waiting ? <p className={s.waits}><CircleAlert size={16} strokeWidth={1.75} aria-hidden="true" />{tx(`${countWords('order', waiting, 'ar')} أونلاين بانتظار أن يجهّز الفرع القطع.`, `${waiting} online ${waiting === 1 ? 'order waits' : 'orders wait'} for the branch to prepare the pieces.`)}</p> : null}
          {day ? (
            <dl className={s.facts}>
              {fact(tx('صافي المبيعات', 'Net sales'), money(centsText(day.sales)))}
              {fact(tx('في الخزينة', 'In the till'), money(centsText(day.till)))}
              {fact(tx('له عند الأونلاين', 'Owed by Online'), money(centsText(day.due)))}
            </dl>
          ) : <p className={s.quiet}>{active ? tx('تعذّر تحميل حركة اليوم.', "Today's figures could not be loaded.") : tx('المتجر معطّل، فلا حركة له اليوم.', 'The store is disabled, so it has no figures today.')}</p>}
        </section>

        {source ? (
          <section aria-label={tx('البيع أونلاين', 'Online sales')}>
            <Switch checked={source.enabled} busy={busyKey === `source-${store.id}`} disabled={locked || Boolean(busyKey)} name={onlineSwitchName(store, english)} onChange={() => onToggleOnline(source)}
              label={source.enabled ? tx('يبيع أونلاين', 'Sells online') : tx('لا يبيع أونلاين: كل منتجاته مخفية هناك', 'Does not sell online: all its products are hidden there')} />
          </section>
        ) : null}

        <section aria-label={tx('من يديره', 'Who runs it')}>
          <h3>{tx('من يديره', 'Who runs it')}</h3>
          {store.manager ? (
            <>
              <p className={s.person}><strong><bdi>{store.manager.name}</bdi></strong>{manager?.status === 'disabled' ? <Badge variant="danger" text={tx('حسابه معطّل', 'Account disabled')} /> : null}</p>
              <p className={s.contacts}>
                {store.manager.email ? <a href={`mailto:${store.manager.email}`}><Mail size={16} strokeWidth={1.75} aria-hidden="true" /><bdi dir="ltr">{store.manager.email}</bdi></a> : null}
                {manager?.phone ? <a href={`tel:${manager.phone}`}><Phone size={16} strokeWidth={1.75} aria-hidden="true" /><bdi dir="ltr">{manager.phone}</bdi></a> : null}
              </p>
            </>
          ) : <p className={s.waits}><CircleAlert size={16} strokeWidth={1.75} aria-hidden="true" />{tx('لا مدير لهذا المتجر. اختر مديراً من «تعديل البيانات».', 'This store has no manager. Choose one in “Edit details”.')}</p>}
        </section>

        <section aria-label={tx('المكان والدوام', 'Place and hours')}>
          <h3>{tx('المكان والدوام', 'Place and hours')}</h3>
          <dl className={s.lines}>
            {fact(tx('العنوان', 'Address'), store.address ? <bdi>{(english && store.visit?.address_en) || store.address}</bdi> : '—')}
            {fact(tx('الهاتف', 'Phone'), [store.phone, store.landline].filter(Boolean).length
              ? [store.phone, store.landline].filter(Boolean).map((number) => <a key={number} href={`tel:${number}`}><bdi dir="ltr">{number}</bdi></a>) : '—')}
            {store.visit?.opens && store.visit?.closes ? fact(tx('الدوام', 'Hours'), tx(`من ${clockText(store.visit.opens, false)} إلى ${clockText(store.visit.closes, false)}`, `${clockText(store.visit.opens, true)} to ${clockText(store.visit.closes, true)}`)) : null}
            {off.length ? fact(tx('العطلة', 'Days off'), off.map((number) => weekday(number, english)).join(english ? ', ' : '، ')) : null}
            {store.has_location ? null : fact(tx('الموقع على الخريطة', 'Place on the map'), <span className={s.missing}>{tx('بلا موقع، فلا يظهر الفرع على خريطة الفروع', 'None, so the branch is missing from the branches map')}</span>)}
          </dl>
        </section>

        <nav className={s.links} aria-label={tx('صفحات هذا الفرع', 'Pages about this branch')}>
          <Button size="sm" variant="outline" icon={ChartNoAxesColumn} onClick={() => onVisit('reports', { from: 'month' })}>{tx('تقرير مبيعاته', 'Its sales report')}</Button>
          <Button size="sm" variant="outline" icon={Landmark} onClick={() => onVisit('reports', { tab: 'treasury' })}>{tx('كشف خزينته', 'Its till')}</Button>
          <Button size="sm" variant="outline" icon={Package} onClick={() => onVisit('products', { tab: 'warehouse', location: store.id })}>{tx('مخزونه', 'Its stock')}</Button>
        </nav>
      </article>
    </Modal>
  );
}

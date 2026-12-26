import Modal from '../ui/Modal.jsx';
import RecordNav from '../ui/RecordNav.jsx';
import useNeighbours from '../useNeighbours.js';
import Change from './Change.jsx';
import { pointHeading } from './DaysTable.jsx';
import { moneyOf, outMoneyOf, pointEnd, pointName, reportRows } from './overviewModel.mjs';
import { tr } from './reportFormat.js';
import SaleRows from './SaleRows.jsx';
import s from './SalesReport.module.css';

/** One day of the report, or one week, beside the page: its net, the day it stands beside, and every sale of it. */
export default function DaySheet({ report, point, role, english, timeZone, withStore, onOpen, onSelect, onClose }) {
  const t = tr(english);
  const { overview: { step, points, before }, period } = report;
  // The same order as the table behind: the latest first, and only days on which something happened.
  const days = points.filter((item) => item.key && (item.sales_count || Number(item.refunds_amount) || item === point)).toReversed().map((item) => ({ ...item, id: item.key }));
  const place = useNeighbours(days, point.key);
  const rows = reportRows(report, { from: point.key, to: pointEnd(step, point.key, period.to) });
  const heading = pointHeading(step, point.key, period.to, english);
  const money = (amount) => <bdi dir="ltr">{amount}</bdi>;
  return (
    <Modal
      isOpen variant="sheet" testId="report-day" onClose={onClose} lang={english ? 'en' : 'ar'} dir={english ? 'ltr' : 'rtl'} closeLabel={t('إغلاق', 'Close')} title={heading}
      finalFocus={() => document.querySelector(`[data-day="${point.key}"]`) ?? true}
      headerEnd={days.length > 1 ? <RecordNav place={place} total={days.length} onSelect={onSelect} previous={t('الأحدث', 'Later')} next={t('الأقدم', 'Earlier')} /> : null}
    >
      <div className={s.sheet} key={point.key}>
        <div className={s.lead}>
          <h3>{t('صافي المبيعات', 'Net sales')}</h3>
          <p className={s.net}>{money(moneyOf(point.net_amount))}<Change change={point.change} english={english} empty={null} /></p>
          {before && point.before_key ? <p className={s.sentence}>{pointName(step, point.before_key, before.to, english)}: {money(moneyOf(point.before_net_amount))}</p> : null}
        </div>
        {Number(point.refunds_amount) ? (
          <dl className={s.pair}>
            <div><dt>{t('قيمة البيع', 'Sale value')}</dt><dd>{money(moneyOf(point.sales_amount))}</dd></div>
            <div><dt>{t('المردود', 'Refunded')}</dt><dd className={s.out}>{money(outMoneyOf(point.refunds_amount))}</dd></div>
          </dl>
        ) : null}
        <SaleRows rows={rows} role={role} english={english} timeZone={timeZone} withStore={withStore} withDate={step === 'week'} sticky={false} onOpen={onOpen} label={heading} />
      </div>
    </Modal>
  );
}

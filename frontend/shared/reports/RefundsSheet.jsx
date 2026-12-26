import Modal from '../ui/Modal.jsx';
import { moneyOf, outMoneyOf } from './overviewModel.mjs';
import { tr } from './reportFormat.js';
import SaleRows from './SaleRows.jsx';
import s from './SalesReport.module.css';

/** What was given back in the period, one by one. A branch sees apart what it paid for the online store. */
export default function RefundsSheet({ report, rows, role, label, english, timeZone, withStore, onClose }) {
  const t = tr(english);
  const owed = report.sales_by_channel.online;
  const branch = owed.sales_amount === null;
  return (
    <Modal isOpen variant="sheet" testId="report-refunds" onClose={onClose} lang={english ? 'en' : 'ar'} dir={english ? 'ltr' : 'rtl'} closeLabel={t('إغلاق', 'Close')} title={t('المبالغ المردودة', 'Refunds')} subtitle={label}>
      <div className={s.sheet}>
        <dl className={s.pair}>
          <div><dt>{branch ? t('ردّ بيع الفرع', 'In-store sale refunds') : t('من المبيعات', 'Taken from the sales')}</dt><dd className={s.out}><bdi dir="ltr">{outMoneyOf(report.overview.refunds_amount)}</bdi></dd></div>
          {branch ? <div><dt>{t('عن الأونلاين، لا يُخصم', 'For online, not deducted')}</dt><dd><bdi dir="ltr">{moneyOf(owed.refunds_amount)}</bdi></dd></div> : null}
        </dl>
        {rows.length
          ? <SaleRows rows={rows} role={role} english={english} timeZone={timeZone} withStore={withStore} withDate sticky={false} label={t('المبالغ المردودة', 'Refunds')} />
          : <p className={s.muted}>{t('لا مبالغ مردودة في هذه الفترة.', 'No refunds in this period.')}</p>}
      </div>
    </Modal>
  );
}

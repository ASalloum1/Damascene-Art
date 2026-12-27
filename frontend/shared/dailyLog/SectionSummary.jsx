import { tr } from '../reports/reportFormat.js';
import { fullDateText } from '../staffDateTime.mjs';
import Modal from '../ui/Modal.jsx';
import { Figure, Sides } from './Figures.jsx';
import { isReturn, KINDS, kindTotals, SECTIONS, sectionTotals } from './logModel.mjs';
import s from './dailyLog.module.css';

/** The whole section by kind, whatever is typed in the search (#348). */
export default function SectionSummary({ section, rows, totals, place, date, searching, english, onClose }) {
  return (
    <Modal isOpen size="sm" onClose={onClose} lang={english ? 'en' : 'ar'} dir={english ? 'ltr' : 'rtl'} closeLabel={tr(english)('إغلاق', 'Close')}
      title={SECTIONS[section][+english]} subtitle={<><bdi>{place}</bdi> · <bdi dir="ltr">{fullDateText(date)}</bdi></>}>
      <Sides section={section} values={sectionTotals(section, rows, totals)} english={english} />
      <dl className={s.facts}>
        {kindTotals(section, rows, totals).map(([kind, value]) => (
          <div key={kind}><dt>{KINDS[kind]?.[+english] ?? kind}</dt><dd><Figure section={section} value={value} returned={isReturn(kind)} english={english} /></dd></div>
        ))}
      </dl>
      {searching ? <p className={s.scope}>{tr(english)('يشمل كل حركات اليوم، وليس نتائج البحث فقط.', 'Covers the whole day, not only what the search found.')}</p> : null}
    </Modal>
  );
}

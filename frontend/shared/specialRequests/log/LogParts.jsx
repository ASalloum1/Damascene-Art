// The log's shared pieces (design 3, approved in #257), ported verbatim from round 3's
// shared/specialRequestsPrototype/LogParts.jsx (e8811a1b^) in #245 round 5: the
// week-or-month choice, the empty period, and a row's labels. The prototype's frame (its
// stand-in store) is left out; RequestsLog.jsx loads the server's log instead, and the
// period changes go through `onPeriod(key)`.

import { History } from 'lucide-react';
import { handleRadioKeys } from '../../radioGroupKeys.js';
import { whatLine } from '../RequestParts.jsx';
import { statusLabel } from '../requestsModel.js';
import s from './LogParts.module.css';


/** «أسبوع» / «شهر». Switching keeps the date in view. */
export function UnitSwitch({ period, english, onPeriod }) {
  return (
    <div className={s.unitSwitch} role="radiogroup" aria-label={english ? 'Period length' : 'طول الفترة'} onKeyDown={handleRadioKeys}>
      {[['week', english ? 'Week' : 'أسبوع'], ['month', english ? 'Month' : 'شهر']].map(([unit, label]) => (
        <button
          key={unit}
          type="button"
          role="radio"
          aria-checked={period.unit === unit}
          tabIndex={period.unit === unit ? 0 : -1}
          onClick={() => (period.unit === unit ? null : onPeriod(period.switch_key))}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

/** A period without activity: says so, and offers the period before it. */
export function EmptyPeriod({ period, periods, english, onPeriod }) {
  const atFirst = !period.previous || !periods.some((entry) => entry.key === period.previous);
  return (
    <div className={s.emptyPeriod}>
      <History size={26} aria-hidden="true" />
      <h3>{english ? 'Nothing happened to a request in this period' : 'لا حركة على الطلبات في هذه الفترة'}</h3>
      <p>
        {english
          ? 'A request appears in each period where something happened to it: accepted, an amount received at delivery, rejected, closed or cancelled.'
          : 'يظهر الطلب في كل فترة حدث له فيها شيء: قبوله، أو قبض مبلغه عند التسليم، أو رفضه، أو إغلاقه، أو إلغاؤه.'}
      </p>
      {!atFirst ? (
        <button type="button" className={s.textBtn} onClick={() => onPeriod(period.previous)}>
          {english ? 'Show the period before' : 'عرض الفترة السابقة'}
        </button>
      ) : null}
    </div>
  );
}

/** Where an accepted request is now: «قيد التجهيز», «تم الشحن» or «تم التسليم». */
export const nowLabel = (request, english) => (request.decision.kind === 'accepted' ? statusLabel(request.status, english) : null);

export const who = (request) => request.organization?.name ?? request.customer.name;
export { whatLine };

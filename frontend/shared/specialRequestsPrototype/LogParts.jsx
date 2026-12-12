// PROTOTYPE ONLY (#244, round 3). The log's shared pieces (design 3, approved in #257):
// the frame (data states, the request page opened from the log, its dialogs), the
// week-or-month choice, the empty period, and a row's labels.

import { useEffect, useMemo, useState } from 'react';
import { History } from 'lucide-react';
import { ListState, listStatus, scopeClass, useRequestActions, whatLine } from './RequestParts.jsx';
import RequestDialog from './RequestDialogs.jsx';
import { RequestPage } from './RequestsVariantC.jsx';
import { statusLabel } from './requestsModel.js';
import {
  parsePeriodKey, periodLog, periodsUpToNow, shiftPeriod, switchUnit,
} from './requestsLog.js';
import {
  decisionVariantOf, openRequestParam, setLogPeriod, setRequestsState, useRequestsStore,
} from './useRequestsPrototype.js';
import s from './LogParts.module.css';


/**
 * The log frame. `children` renders the chosen period: `(log) => node`, where `log` has
 * the period's rows and figures, every period up to now, the controls' state and
 * `openRequest(request)`.
 */
export function LogFrame({ prototype, english, notify, children }) {
  const store = useRequestsStore({ failSaves: prototype.state === 'save-error' });
  const actions = useRequestActions({ store, notify, english });
  const [dialog, setDialog] = useState(null);
  const { list, markRead } = store;
  const state = listStatus(prototype.state, list);
  const t = (ar, en) => (english ? en : ar);

  const period = useMemo(() => parsePeriodKey(prototype.logPeriod, list), [prototype.logPeriod, list]);
  const periods = useMemo(() => periodsUpToNow(list, period.unit), [list, period.unit]);
  const log = useMemo(() => periodLog(list, period), [list, period]);
  const active = list.find((r) => r.key === prototype.requestKey) ?? null;
  const dialogRequest = dialog ? list.find((r) => r.key === dialog.key) : null;

  useEffect(() => {
    if (active) markRead(active.key);
  }, [active, markRead]);

  const dialogs = (
    <RequestDialog kind={dialog?.kind} request={dialogRequest} english={english} actions={actions} onClose={() => setDialog(null)} />
  );

  if (state !== 'ready') {
    return (
      <div className={s.statePanel}>
        <ListState status={state} english={english} onRetry={() => setRequestsState('ok')} rows={5} />
      </div>
    );
  }

  if (active) {
    return (
      <>
        <RequestPage
          request={active}
          english={english}
          actions={actions}
          onDialog={(kind, request) => setDialog({ kind, key: request.key })}
          decisionVariant={decisionVariantOf(prototype)}
          forcePhotoError={prototype.state === 'photo-error'}
          onBack={() => openRequestParam(null)}
          backLabel={t('العودة إلى السجلّ', 'Back to the log')}
        />
        {dialogs}
      </>
    );
  }

  return children({
    ...log,
    periods,
    requests: list,
    english,
    variant: Number(prototype.variant.slice(1)) || 1,
    setPeriod: (next) => setLogPeriod(next.key),
    openRequest: (request) => openRequestParam(request.key),
  });
}

/** «أسبوع» / «شهر». Switching keeps the date in view (see switchUnit). */
export function UnitSwitch({ period, english }) {
  return (
    <div className={s.unitSwitch} role="radiogroup" aria-label={english ? 'Period length' : 'طول الفترة'}>
      {[['week', english ? 'Week' : 'أسبوع'], ['month', english ? 'Month' : 'شهر']].map(([unit, label]) => (
        <button
          key={unit}
          type="button"
          role="radio"
          aria-checked={period.unit === unit}
          onClick={() => (period.unit === unit ? null : setLogPeriod(switchUnit(period, unit).key))}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

/** A period without activity: says so, and offers the period before it. */
export function EmptyPeriod({ period, periods, english }) {
  const atFirst = period.key === periods.at(-1).key;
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
        <button type="button" className={s.textBtn} onClick={() => setLogPeriod(shiftPeriod(period, -1).key)}>
          {english ? 'Show the period before' : 'عرض الفترة السابقة'}
        </button>
      ) : null}
    </div>
  );
}

/** Where an accepted request is now: «قيد التجهيز», «تم الشحن» or «تم التسليم». */
export const nowLabel = (request, english) => (request.decision.kind === 'accepted' ? statusLabel(request.status, english) : null);

export const who = (request) => request.organization?.name ?? request.customer.name;
export { whatLine, scopeClass };

// The admin's custom and wholesale requests (spec #245): the shared board and log over the
// admin API. `?request=<id>` opens one request (a notification link carries it); `?view=log`
// shows the log, `&period=` one of its weeks or months.
// «أرسل السعر للزبون» posts the price in the request's support conversation (#262); «تم التسليم»
// sends the amount received (#263). «الرسائل» opens the request's site conversation in
// Messages, or the start form for one.
import { useCallback, useMemo } from 'react';
import { useToast } from '../../components/ui/Toast.jsx';
import {
  acceptSpecialRequest, advanceSpecialRequest, cancelSpecialRequest, closeSpecialRequest, fetchSpecialRequests,
  fetchSpecialRequestsLog, quoteSpecialRequest, rejectSpecialRequest, setSpecialRequestRead,
} from '../../api/adminApi.js';
import SpecialRequestsPage from '../../../../shared/specialRequests/SpecialRequestsPage.jsx';
import Round4StaffBar from '../../../../shared/specialRequestsPrototype/Round4StaffBar.jsx';

const API = { list: fetchSpecialRequests, setRead: setSpecialRequestRead, log: fetchSpecialRequestsLog };
const STAGE_HANDLERS = {
  quote: (request, price, message) => quoteSpecialRequest(request.id, price, message),
  accept: (request, price) => acceptSpecialRequest(request.id, price),
  reject: (request, reason) => rejectSpecialRequest(request.id, reason),
  close: (request, note) => closeSpecialRequest(request.id, note),
  advance: (request, next, amount) => advanceSpecialRequest(request.id, next, next === 'completed' ? { amount } : {}),
  cancel: (request, reason) => cancelSpecialRequest(request.id, reason),
};

const positiveId = (value) => {
  const id = Number(value);
  return Number.isInteger(id) && id > 0 ? id : null;
};

const PERIOD_KEY = /^(\d{4}-\d{2}|w\d{4}-\d{2}-\d{2})$/;

export default function SpecialRequests({ onNavigate, navigationOptions }) {
  const { showToast } = useToast();
  const selectedId = positiveId(navigationOptions?.request);
  const view = navigationOptions?.view === 'log' ? 'log' : 'board';
  const period = PERIOD_KEY.test(navigationOptions?.period ?? '') ? navigationOptions.period : null;

  const navigate = useCallback(({ view: nextView, period: nextPeriod, request }) => {
    onNavigate('special-requests', {
      ...(nextView === 'log' ? { view: 'log' } : {}),
      ...(nextView === 'log' && nextPeriod ? { period: nextPeriod } : {}),
      ...(request ? { request } : {}),
    });
  }, [onNavigate]);

  const handlers = useMemo(() => ({
    ...STAGE_HANDLERS,
    openConversation: (request) => onNavigate('messages', { tab: 'support', conversationId: request.support_conversation.id }),
    startConversation: (request) => onNavigate('messages', {
      tab: 'support',
      startOrder: request.id,
      startCustomer: request.customer?.user_id,
      startOrderType: request.type,
    }),
  }), [onNavigate]);

  return (
    <>
      {import.meta.env.DEV ? <Round4StaffBar list={fetchSpecialRequests} onOpen={(id) => navigate({ view: 'board', request: id })} /> : null}
      <SpecialRequestsPage
        api={API}
        view={view}
        periodKey={period}
        selectedId={selectedId}
        onNavigate={navigate}
        notify={showToast}
        handlers={handlers}
      />
    </>
  );
}

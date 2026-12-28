// The admin's custom, wholesale and restoration requests (#245, #404): the shared board and log over the
// admin API. `?request=<id>` opens one request beside them (a notification link carries it); `?view=log`
// shows the log, `&period=` one of its weeks or months. `&q=`, `&type=` and `&turn=` keep the
// board's search, its type and the column a phone shows, also while a request or the log is open.
// «أرسل السعر للعميل» posts the price in the request's support conversation (#262); «تم التسليم»
// sends the amount received (#263). «الرسائل» opens the request's site conversation in
// Messages, or the start form for one.
import { useCallback, useMemo } from 'react';
import { useToast } from '../../components/ui/Toast.jsx';
import {
  acceptSpecialRequest, advanceSpecialRequest, cancelSpecialRequest, closeSpecialRequest, fetchSpecialRequests,
  fetchSpecialRequestsLog, quoteSpecialRequest, rejectSpecialRequest, setSpecialRequestRead,
} from '../../api/adminApi.js';
import SpecialRequestsPage from '../../../../shared/specialRequests/SpecialRequestsPage.jsx';
import { LANES, requestKind } from '../../../../shared/specialRequests/requestsModel.js';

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

export default function SpecialRequests({ onNavigate, navigationOptions, onFilterChange }) {
  const { showToast } = useToast();
  const selectedId = positiveId(navigationOptions?.request);
  const view = navigationOptions?.view === 'log' ? 'log' : 'board';
  const period = PERIOD_KEY.test(navigationOptions?.period ?? '') ? navigationOptions.period : null;

  const search = navigationOptions?.q ?? '';
  const type = ['custom', 'wholesale'].includes(navigationOptions?.type) ? navigationOptions.type : 'all';
  const turn = LANES.includes(navigationOptions?.turn) ? navigationOptions.turn : LANES[0];
  const filters = useMemo(() => ({ search, type, turn }), [search, type, turn]);
  // A default leaves the address: «كل الطلبات», the first column, the board.
  const change = useCallback(({ search: q, ...next }, options) => onFilterChange({
    ...next,
    ...(q === undefined ? {} : { q: q || null }),
    ...(next.type === 'all' ? { type: null } : {}),
    ...(next.turn === LANES[0] ? { turn: null } : {}),
    ...(next.view === 'board' ? { view: null } : {}),
  }, options), [onFilterChange]);

  const handlers = useMemo(() => ({
    ...STAGE_HANDLERS,
    openConversation: (request) => onNavigate('messages', { tab: 'support', conversationId: request.support_conversation.id }),
    startConversation: (request) => onNavigate('messages', {
      tab: 'support',
      startOrder: request.id,
      startCustomer: request.customer?.user_id,
      startOrderType: requestKind(request),
    }),
  }), [onNavigate]);

  return (
    <SpecialRequestsPage
      api={API}
      view={view}
      periodKey={period}
      selectedId={selectedId}
      filters={filters}
      onChange={change}
      notify={showToast}
      handlers={handlers}
    />
  );
}

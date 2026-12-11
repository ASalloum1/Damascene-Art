// The admin's custom and wholesale requests (spec #245): the shared board over the admin API.
// `?request=<id>` opens one request; a notification link carries it.
// `HANDLERS` saves the stage changes, the decision, the execution steps and cancel (#260).
// SEAM(#263): «تم التسليم» sends the agreed price as the collected amount until the board's
// amount dialog lands (prefilled with the agreed price, editable); the server requires one.
// SEAM(#262): the site messages pass `openConversation` / `startConversation`.
import { useCallback } from 'react';
import { useToast } from '../../components/ui/Toast.jsx';
import {
  acceptSpecialRequest, advanceSpecialRequest, cancelSpecialRequest, closeSpecialRequest, fetchSpecialRequests,
  rejectSpecialRequest, setSpecialRequestRead, setSpecialRequestStatus,
} from '../../api/adminApi.js';
import SpecialRequestsPage from '../../../../shared/specialRequests/SpecialRequestsPage.jsx';

const API = { list: fetchSpecialRequests, setRead: setSpecialRequestRead };
const HANDLERS = {
  setStatus: (request, status) => setSpecialRequestStatus(request.id, status),
  accept: (request, price) => acceptSpecialRequest(request.id, price),
  reject: (request, reason) => rejectSpecialRequest(request.id, reason),
  close: (request, note) => closeSpecialRequest(request.id, note),
  // SEAM(#263) stand-in: no amount field yet, so delivery records the agreed price.
  advance: (request, next) => advanceSpecialRequest(
    request.id,
    next,
    next === 'completed' ? { amount: request.agreed_price } : {},
  ),
  cancel: (request, reason) => cancelSpecialRequest(request.id, reason),
};

const positiveId = (value) => {
  const id = Number(value);
  return Number.isInteger(id) && id > 0 ? id : null;
};

export default function SpecialRequests({ onNavigate, navigationOptions }) {
  const { showToast } = useToast();
  const selectedId = positiveId(navigationOptions?.request);
  const onOpen = useCallback((id) => {
    onNavigate('special-requests', id ? { request: id } : {});
  }, [onNavigate]);

  return (
    <SpecialRequestsPage
      api={API}
      selectedId={selectedId}
      onOpen={onOpen}
      notify={showToast}
      handlers={HANDLERS}
    />
  );
}

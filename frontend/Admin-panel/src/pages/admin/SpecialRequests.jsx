// The admin's custom and wholesale requests (spec #245): the shared board over the admin API.
// `?request=<id>` opens one request; a notification link carries it.
// SEAM(#260): stage changes, accept, reject and the execution steps pass `handlers`.
// «الرسائل» opens the request's site conversation in Messages, or the start form for one (#262).
import { useCallback, useMemo } from 'react';
import { useToast } from '../../components/ui/Toast.jsx';
import { fetchSpecialRequests, setSpecialRequestRead } from '../../api/adminApi.js';
import SpecialRequestsPage from '../../../../shared/specialRequests/SpecialRequestsPage.jsx';

const API = { list: fetchSpecialRequests, setRead: setSpecialRequestRead };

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
  const handlers = useMemo(() => ({
    openConversation: (request) => onNavigate('messages', { tab: 'support', conversationId: request.support_conversation.id }),
    startConversation: (request) => onNavigate('messages', {
      tab: 'support',
      startOrder: request.id,
      startCustomer: request.customer?.user_id,
      startOrderType: request.type,
    }),
  }), [onNavigate]);

  return (
    <SpecialRequestsPage
      api={API}
      selectedId={selectedId}
      onOpen={onOpen}
      notify={showToast}
      handlers={handlers}
    />
  );
}

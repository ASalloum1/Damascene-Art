// The admin's custom and wholesale requests (spec #245): the shared board over the admin API.
// `?request=<id>` opens one request; a notification link carries it.
// SEAM(#260): stage changes, accept, reject and the execution steps pass `handlers`.
// SEAM(#262): the site messages pass `openConversation` / `startConversation`.
import { useCallback } from 'react';
import { useToast } from '../../components/ui/Toast.jsx';
import { fetchSpecialRequests, setSpecialRequestRead } from '../../api/adminApi.js';
import SpecialRequestsPage from '../../../../shared/specialRequests/SpecialRequestsPage.jsx';

const API = { list: fetchSpecialRequests, setRead: setSpecialRequestRead };
const NO_HANDLERS = {};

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
      handlers={NO_HANDLERS}
    />
  );
}

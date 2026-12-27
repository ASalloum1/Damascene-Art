import { useConnectionStatus, useEcho } from '@laravel/echo-react';
import InternalMessagesWorkspace from '../../../shared/InternalMessagesWorkspace.jsx';
import { useToast } from '../components/ui/toastContext.js';
import { useAuth } from '../context/AuthContext.jsx';
import { ensureStaffEcho } from '../utils/staffEcho.js';

/** The page that shows the online manager what a customer's conversation is about, or null when there is none. */
function recordPage({ type, id, reference }) {
  if (type === 'order') return ['online-orders', { tab: 'orders', order: id }];
  if (type === 'return_request') return ['online-orders', { tab: 'returns', find: reference }];
  if (type === 'product_review') return ['reviews', { review: `product-${id}` }];
  if (type === 'store_rating') return ['reviews', { source: 'customer', review: `customer-${id}` }];
  return null;
}

export default function MessagesPage({ navigationOptions, onNavigate, onFilterChange }) {
  const { showToast } = useToast();
  const { user } = useAuth();
  const role = user?.role || 'store-manager';
  const broadcastChannelKey = user?.broadcastChannelKey ?? null;
  const echoReady = ensureStaffEcho(
    user?.id && broadcastChannelKey ? `${role}:${user.id}:${broadcastChannelKey}` : null,
  );
  return (
    <div className="page-enter">
      <InternalMessagesWorkspace
        notify={showToast}
        currentUserId={user?.id ?? null}
        currentUserRole={role}
        broadcastChannelKey={broadcastChannelKey}
        initialConversationId={navigationOptions?.conversationId ?? null}
        initialTab={navigationOptions?.tab || 'internal'}
        initialSection={navigationOptions?.section}
        task={navigationOptions?.task ?? null}
        navNonce={navigationOptions?.navNonce ?? 0}
        useEcho={echoReady ? useEcho : null}
        useConnectionStatus={echoReady ? useConnectionStatus : null}
        onNavigate={onNavigate}
        onFilterChange={onFilterChange}
        recordPage={recordPage}
      />
    </div>
  );
}

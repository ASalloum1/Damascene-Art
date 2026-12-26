import {
  ArrowLeft,
  ArrowRight,
  Lock,
  MessageSquare,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { useCallback, useMemo } from 'react';
import { useConnectionStatus, useEcho } from '@laravel/echo-react';
import InternalMessagesWorkspace from '../../../../shared/InternalMessagesWorkspace.jsx';
import { useToast } from '../../components/ui/Toast.jsx';
import { useAdmin } from '../../context/adminContext.js';
import { ensureStaffEcho } from '../../utils/staffEcho.js';

const ICONS = { ArrowLeft, ArrowRight, Lock, MessageSquare, Wifi, WifiOff, X };

const positiveId = (value) => {
  const id = Number(value);
  return Number.isInteger(id) && id > 0 ? id : null;
};

const ORDER_TYPES = ['custom', 'wholesale', 'restoration'];

// The custom-request board opens Messages to start a conversation about one request (#262):
// `?tab=support&startOrder=<id>&startCustomer=<user id>&startOrderType=custom|wholesale|restoration`.
function orderStartFrom(options) {
  const linkedId = positiveId(options?.startOrder);
  const customerUserId = positiveId(options?.startCustomer);
  if (!linkedId || !customerUserId) return null;
  return {
    customerUserId,
    linkedType: 'special_order',
    linkedId,
    orderType: ORDER_TYPES.includes(options?.startOrderType) ? options.startOrderType : 'custom',
  };
}

const START_KEYS_CLEARED = { startOrder: null, startCustomer: null, startOrderType: null };

export default function MessagesPage({ navigationOptions, onNavigate, onTabChange, onFilterChange }) {
  const { showToast } = useToast();
  const { profile, broadcastChannelKey } = useAdmin();
  const echoReady = ensureStaffEcho(
    profile?.id && broadcastChannelKey ? `admin:${profile.id}:${broadcastChannelKey}` : null,
  );
  const supportStartFor = useMemo(() => orderStartFrom(navigationOptions), [navigationOptions]);
  // A started or cancelled request conversation leaves the URL, so a reload does not reopen the form.
  const handleSupportStartForDone = useCallback((conversationId) => {
    onFilterChange?.({ ...START_KEYS_CLEARED, ...(conversationId ? { conversationId } : {}) });
  }, [onFilterChange]);
  const handleMessagesTabChange = (nextTab) => {
    if (onFilterChange && navigationOptions?.tab !== nextTab) {
      onFilterChange({ tab: nextTab, conversation: null, conversationId: null, ...START_KEYS_CLEARED });
      return;
    }
    onTabChange?.(nextTab);
  };
  // An open conversation belongs to the direct list, so its link goes when the section changes.
  const handleSectionChange = (section) => onFilterChange({
    section: section === 'direct' ? null : section, conversation: null, conversationId: null,
  });

  return (
    <div className="page-enter">
      <InternalMessagesWorkspace
        notify={showToast}
        currentUserId={profile?.id ?? null}
        currentUserRole="admin"
        broadcastChannelKey={broadcastChannelKey}
        initialConversationId={navigationOptions?.conversationId ?? null}
        initialTab={navigationOptions?.tab || 'internal'}
        initialSection={navigationOptions?.section}
        navNonce={navigationOptions?.navNonce ?? 0}
        supportStartFor={supportStartFor}
        onSupportStartForDone={handleSupportStartForDone}
        useEcho={echoReady ? useEcho : null}
        useConnectionStatus={echoReady ? useConnectionStatus : null}
        icons={ICONS}
        onNavigate={onNavigate}
        onTabChange={handleMessagesTabChange}
        onSectionChange={handleSectionChange}
      />
    </div>
  );
}

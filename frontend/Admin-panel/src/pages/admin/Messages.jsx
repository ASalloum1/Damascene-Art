import {
  ArrowLeft,
  ArrowRight,
  ImagePlus,
  Lock,
  MessageSquare,
  Plus,
  Send,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { lazy, Suspense } from 'react';
import { useConnectionStatus, useEcho } from '@laravel/echo-react';
import InternalMessagesWorkspace from '../../../../shared/InternalMessagesWorkspace.jsx';
import { useAuthPreferences } from '../../../../shared/authPreferencesContext.js';
import { useAttentionCount, useStaffRequestsPrototype } from '../../../../shared/specialRequestsPrototype/useRequestsPrototype.js';
import { useToast } from '../../components/ui/Toast.jsx';
import { useAdmin } from '../../context/adminContext.js';
import { ensureStaffEcho } from '../../utils/staffEcho.js';

const ICONS = { ArrowLeft, ArrowRight, ImagePlus, Lock, MessageSquare, Plus, Send, Wifi, WifiOff, X };

// PROTOTYPE ONLY (#244 variant A): `?variant=A` adds the «الطلبات الخاصة والجملة» tab on
// stand-in data. Removed when the owner picks a variant.
const RequestsVariantA = lazy(() => import('../../../../shared/specialRequestsPrototype/RequestsVariantA.jsx'));
const StaffRequestsBar = lazy(() => import('../../../../shared/specialRequestsPrototype/StaffRequestsBar.jsx'));
const REQUESTS_TAB_LABEL = { ar: 'الطلبات الخاصة والجملة', en: 'Special & wholesale' };

export default function MessagesPage({ navigationOptions, onNavigate, onTabChange, onFilterChange }) {
  const { profile, broadcastChannelKey } = useAdmin();
  const { showToast } = useToast();
  const { preferences } = useAuthPreferences();
  const prototype = useStaffRequestsPrototype();
  const requestsBadge = useAttentionCount();
  const requestsTab = prototype?.variant === 'A' ? {
    id: 'requests',
    label: REQUESTS_TAB_LABEL,
    badge: requestsBadge,
    render: () => (
      <Suspense fallback={null}>
        <RequestsVariantA prototype={prototype} english={preferences.language === 'en'} notify={showToast} />
      </Suspense>
    ),
  } : null;
  const echoReady = ensureStaffEcho(
    profile?.id && broadcastChannelKey ? `admin:${profile.id}:${broadcastChannelKey}` : null,
  );
  const handleMessagesTabChange = (nextTab) => {
    if (onFilterChange && navigationOptions?.tab !== nextTab) {
      onFilterChange({ tab: nextTab, conversation: null, conversationId: null });
      return;
    }
    onTabChange?.(nextTab);
  };

  return (
    <div className="page-enter">
      <InternalMessagesWorkspace
        currentUserId={profile?.id ?? null}
        currentUserRole="admin"
        broadcastChannelKey={broadcastChannelKey}
        initialConversationId={navigationOptions?.conversationId ?? null}
        initialTab={navigationOptions?.tab || 'internal'}
        navNonce={navigationOptions?.navNonce ?? 0}
        useEcho={echoReady ? useEcho : null}
        useConnectionStatus={echoReady ? useConnectionStatus : null}
        icons={ICONS}
        onNavigate={onNavigate}
        onTabChange={handleMessagesTabChange}
        extraTab={requestsTab}
      />
      {prototype?.variant === 'A' ? (
        <Suspense fallback={null}>
          <StaffRequestsBar base={import.meta.env.BASE_URL} prototype={prototype} notify={showToast} />
        </Suspense>
      ) : null}
    </div>
  );
}

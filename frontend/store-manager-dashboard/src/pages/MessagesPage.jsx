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
import { useConnectionStatus, useEcho } from '@laravel/echo-react';
import InternalMessagesWorkspace from '../../../shared/InternalMessagesWorkspace.jsx';
import { useToast } from '../components/ui/toastContext.js';
import { useAuth } from '../context/AuthContext.jsx';
import { ensureStaffEcho } from '../utils/staffEcho.js';

const ICONS = { ArrowLeft, ArrowRight, ImagePlus, Lock, MessageSquare, Plus, Send, Wifi, WifiOff, X };

export default function MessagesPage({ navigationOptions, onNavigate, onTabChange, onFilterChange }) {
  const { showToast } = useToast();
  const { user } = useAuth();
  const role = user?.role || 'store-manager';
  const broadcastChannelKey = user?.broadcastChannelKey ?? null;
  const echoReady = ensureStaffEcho(
    user?.id && broadcastChannelKey ? `${role}:${user.id}:${broadcastChannelKey}` : null,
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
        notify={showToast}
        currentUserId={user?.id ?? null}
        currentUserRole={role}
        broadcastChannelKey={broadcastChannelKey}
        initialConversationId={navigationOptions?.conversationId ?? null}
        initialTab={navigationOptions?.tab || 'internal'}
        navNonce={navigationOptions?.navNonce ?? 0}
        useEcho={echoReady ? useEcho : null}
        useConnectionStatus={echoReady ? useConnectionStatus : null}
        icons={ICONS}
        onNavigate={onNavigate}
        onTabChange={handleMessagesTabChange}
      />
    </div>
  );
}

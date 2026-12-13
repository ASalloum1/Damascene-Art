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
import InternalMessagesWorkspace from '../../../../shared/InternalMessagesWorkspace.jsx';
import { useToast } from '../../components/ui/Toast.jsx';
import { useAdmin } from '../../context/adminContext.js';
import { ensureStaffEcho } from '../../utils/staffEcho.js';

const ICONS = { ArrowLeft, ArrowRight, ImagePlus, Lock, MessageSquare, Plus, Send, Wifi, WifiOff, X };

export default function MessagesPage({ navigationOptions, onNavigate, onTabChange, onFilterChange }) {
  const { showToast } = useToast();
  const { profile, broadcastChannelKey } = useAdmin();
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
        notify={showToast}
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
      />
    </div>
  );
}

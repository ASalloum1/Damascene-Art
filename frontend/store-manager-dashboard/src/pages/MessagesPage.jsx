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
import { useAuth } from '../context/AuthContext.jsx';
import { ensureStaffEcho } from '../utils/staffEcho.js';

const ICONS = { ArrowLeft, ArrowRight, ImagePlus, Lock, MessageSquare, Plus, Send, Wifi, WifiOff, X };

export default function MessagesPage({ navigationOptions, onNavigate }) {
  const { user } = useAuth();
  const role = user?.role || 'store-manager';
  const echoReady = ensureStaffEcho(user?.id ? `${role}:${user.id}` : null);

  return (
    <div className="page-enter">
      <InternalMessagesWorkspace
        currentUserId={user?.id ?? null}
        currentUserRole={role}
        initialConversationId={navigationOptions?.conversationId ?? null}
        initialTab={navigationOptions?.tab || 'internal'}
        useEcho={echoReady ? useEcho : null}
        useConnectionStatus={echoReady ? useConnectionStatus : null}
        icons={ICONS}
        onNavigate={onNavigate}
      />
    </div>
  );
}

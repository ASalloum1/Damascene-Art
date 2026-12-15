import { useEffect, useRef } from 'react';
import { useEcho } from '@laravel/echo-react';

function CustomerSupportSubscriber({ conversationId, broadcastChannelKey, onMessage, onResubscribed }) {
  const ref = useRef(onMessage);
  const resubscribedRef = useRef(onResubscribed);
  const hasSubscribedOnceRef = useRef(false);

  useEffect(() => {
    ref.current = onMessage;
  }, [onMessage]);

  useEffect(() => {
    resubscribedRef.current = onResubscribed;
  }, [onResubscribed]);

  const { channel } = useEcho(
    `support-conversations.${conversationId}.${broadcastChannelKey}`,
    '.support.message.sent',
    (payload) => {
      if (payload?.message) {
        ref.current(payload);
      }
    },
    [conversationId, broadcastChannelKey],
  );

  useEffect(() => {
    hasSubscribedOnceRef.current = false;
    const ch = typeof channel === 'function' ? channel() : null;
    const sub = ch?.subscription;
    if (!sub || typeof sub.bind !== 'function') return undefined;
    const handleSubscribed = () => {
      if (hasSubscribedOnceRef.current) {
        resubscribedRef.current?.();
      } else {
        hasSubscribedOnceRef.current = true;
      }
    };
    sub.bind('pusher:subscription_succeeded', handleSubscribed);
    return () => {
      if (typeof sub.unbind === 'function') {
        sub.unbind('pusher:subscription_succeeded', handleSubscribed);
      }
    };
  }, [channel, conversationId, broadcastChannelKey]);

  return null;
}

function CustomerSupportInboxSubscriber({ broadcastChannelKey, onInboxUpdate, onResubscribed }) {
  const ref = useRef(onInboxUpdate);
  const resubscribedRef = useRef(onResubscribed);
  const hasSubscribedOnceRef = useRef(false);

  useEffect(() => {
    ref.current = onInboxUpdate;
  }, [onInboxUpdate]);

  useEffect(() => {
    resubscribedRef.current = onResubscribed;
  }, [onResubscribed]);

  const { channel } = useEcho(
    `customer-support-inbox.${broadcastChannelKey}`,
    '.customer.support.inbox.updated',
    (payload) => {
      ref.current(payload);
    },
    [broadcastChannelKey],
  );

  useEffect(() => {
    hasSubscribedOnceRef.current = false;
    const ch = typeof channel === 'function' ? channel() : null;
    const sub = ch?.subscription;
    if (!sub || typeof sub.bind !== 'function') return undefined;
    const handleSubscribed = () => {
      if (hasSubscribedOnceRef.current) {
        resubscribedRef.current?.();
      } else {
        hasSubscribedOnceRef.current = true;
      }
    };
    sub.bind('pusher:subscription_succeeded', handleSubscribed);
    return () => {
      if (typeof sub.unbind === 'function') {
        sub.unbind('pusher:subscription_succeeded', handleSubscribed);
      }
    };
  }, [channel, broadcastChannelKey]);

  return null;
}

export function SupportRealtime({ support }) {
  const {
    isLoggedIn, echoReady, broadcastChannelKey, selectedId, handleCustomerInboxUpdate,
    triggerAuthoritativeCatchUp, handleRealtimeSupportMessage,
  } = support;
  if (!isLoggedIn || !echoReady || !broadcastChannelKey) return null;
  return (
    <>
      <CustomerSupportInboxSubscriber
        broadcastChannelKey={broadcastChannelKey}
        onInboxUpdate={handleCustomerInboxUpdate}
        onResubscribed={triggerAuthoritativeCatchUp}
      />
      {selectedId ? (
        <CustomerSupportSubscriber
          conversationId={selectedId}
          broadcastChannelKey={broadcastChannelKey}
          onMessage={handleRealtimeSupportMessage}
          onResubscribed={triggerAuthoritativeCatchUp}
        />
      ) : null}
    </>
  );
}

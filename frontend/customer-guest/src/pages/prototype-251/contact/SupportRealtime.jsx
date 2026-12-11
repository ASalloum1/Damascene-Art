// PROTOTYPE ONLY (#251). Live delivery for variants B and C: the same Echo subscribers
// variant A mounts (exported from ContactPage.jsx), fed by useCustomerSupport.
import { CustomerSupportInboxSubscriber, CustomerSupportSubscriber } from '../../ContactPage.jsx';

export function SupportRealtime({ support }) {
  const { isLoggedIn, echoReady, broadcastChannelKey, selectedId, realtime } = support;
  if (!isLoggedIn || !echoReady || !broadcastChannelKey) return null;
  return (
    <>
      <CustomerSupportInboxSubscriber
        broadcastChannelKey={broadcastChannelKey}
        onInboxUpdate={realtime.handleCustomerInboxUpdate}
        onResubscribed={realtime.triggerAuthoritativeCatchUp}
      />
      {selectedId ? (
        <CustomerSupportSubscriber
          conversationId={selectedId}
          broadcastChannelKey={broadcastChannelKey}
          onMessage={realtime.handleRealtimeSupportMessage}
          onResubscribed={realtime.triggerAuthoritativeCatchUp}
        />
      ) : null}
    </>
  );
}

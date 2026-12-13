import { useEffect, useRef } from 'react';

/**
 * Reloads a fulfillment page when an allocation on an order it can see changes status (#243, 16.19).
 * The event carries the order id only: `onChange` reloads through the API, which returns only what
 * this staff member may see (ADR 0015). It also reloads on every (re)subscription, so a change made
 * while the socket was away is not missed: pusher-js resubscribes every channel on each `connected`
 * (src/core/pusher.ts, `subscribeAll`).
 *
 * Render it only once the app's staff Echo is configured (`ensureStaffEcho` returned true), and pass
 * `useEcho` from `@laravel/echo-react`.
 */
export default function FulfillmentStatusSubscriber({ broadcastChannelKey, useEcho, onChange }) {
  const callbackRef = useRef(onChange);

  useEffect(() => {
    callbackRef.current = onChange;
  }, [onChange]);

  const { channel } = useEcho(
    `fulfillment-status.${broadcastChannelKey}`,
    '.fulfillment.status.changed',
    () => callbackRef.current(),
    [broadcastChannelKey],
  );

  useEffect(() => {
    const sub = typeof channel === 'function' ? channel()?.subscription : null;
    if (!sub || typeof sub.bind !== 'function') return undefined;
    const handleSubscribed = () => callbackRef.current();
    sub.bind('pusher:subscription_succeeded', handleSubscribed);
    return () => {
      if (typeof sub.unbind === 'function') sub.unbind('pusher:subscription_succeeded', handleSubscribed);
    };
  }, [channel, broadcastChannelKey]);

  return null;
}

import { useConnectionStatus, useEcho } from '@laravel/echo-react';
import { useEffect, useEffectEvent, useRef } from 'react';
import type { ListenToAll, ListenToOne } from './Listen';
import type { Heard } from './support';

// Everything here needs the connection of lib/realtime.ts, so it is loaded after it and only for a signed-in customer (Listen.tsx).

/** `again` runs when the channel answers a second time: the connection was lost, and something may have been sent meanwhile. */
export function useChannel<T>(name: string, event: string, hear: (payload: T) => void, again: () => void) {
  const heard = useRef(hear);
  useEffect(() => { heard.current = hear; });
  const missed = useEffectEvent(again);
  const { channel } = useEcho<T>(name, event, (payload) => heard.current(payload), [name]);
  useEffect(() => {
    const { subscription } = channel() as { subscription?: { bind(event: string, call: () => void): void; unbind(event: string, call: () => void): void } };
    let joined = false;
    const join = () => { if (joined) missed(); joined = true; };
    subscription?.bind('pusher:subscription_succeeded', join);
    return () => subscription?.unbind('pusher:subscription_succeeded', join);
  }, [channel, name]);
}
type Open<T> = Omit<T, 'channel'> & { channel: string };

/** Something changed in one of the customer's conversations, open or not. */
export function LiveAll({ channel, onChange, onMissed, onConnected }: Open<Parameters<typeof ListenToAll>[0]>) {
  useChannel<{ conversation_id: number }>(`customer-support-inbox.${channel}`, '.customer.support.inbox.updated', ({ conversation_id: id }) => onChange(Number(id)), onMissed);
  const on = useConnectionStatus() === 'connected', before = useRef(on);
  const change = useEffectEvent(() => { onConnected(on); if (on && !before.current) onMissed(); before.current = on; });
  useEffect(() => { change(); }, [on]);
  return null;
}

/** The messages of the open conversation. */
export function LiveOne({ channel, conversation, onMessage, onMissed }: Open<Parameters<typeof ListenToOne>[0]>) {
  useChannel<Heard>(`support-conversations.${conversation}.${channel}`, '.support.message.sent', onMessage, onMissed);
  return null;
}

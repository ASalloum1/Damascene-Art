import { useConnectionStatus, useEcho } from '@laravel/echo-react';
import { Wifi, WifiOff } from 'lucide-react';
import { useEffect, useEffectEvent, useRef } from 'react';
import { useLang } from '../lib/lang';
import type { Conversation, Message } from './support';
import { CONTACT_COPY } from './words/contact';

// Everything here needs the connection of lib/realtime.ts, so it is loaded after it and only for a signed-in customer.

/** `again` runs when the channel answers a second time: the connection was lost, and something may have been sent meanwhile. */
function useChannel<T>(name: string, event: string, hear: (payload: T) => void, again: () => void) {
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

/** Says that something changed in one of the customer's conversations, open or not. */
export function LiveList({ channel, onChange, onMissed }: { channel: string; onChange: (conversation: number) => void; onMissed: () => void }) {
  useChannel<{ conversation_id: number }>(`customer-support-inbox.${channel}`, '.customer.support.inbox.updated', ({ conversation_id: id }) => onChange(Number(id)), onMissed);
  return null;
}

export type Heard = { message?: Message; status?: Conversation['status'] };
/** Brings the messages of the open conversation. */
export function LiveThread({ channel, conversation, onMessage, onMissed }: { channel: string; conversation: number; onMessage: (heard: Heard) => void; onMissed: () => void }) {
  useChannel<Heard>(`support-conversations.${conversation}.${channel}`, '.support.message.sent', onMessage, onMissed);
  return null;
}

export function Connection({ onBack }: { onBack: () => void }) {
  const { lang } = useLang();
  const status = useConnectionStatus(), on = status === 'connected', before = useRef(status);
  const back = useEffectEvent(onBack);
  useEffect(() => {
    if (status === 'connected' && before.current !== 'connected') back();
    before.current = status;
  }, [status]);
  return <p className="ct-live" role="status">{on ? <Wifi aria-hidden /> : <WifiOff aria-hidden />} {on ? CONTACT_COPY[lang].live : CONTACT_COPY[lang].connecting}</p>;
}

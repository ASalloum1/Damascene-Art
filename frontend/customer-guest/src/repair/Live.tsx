import { useConnectionStatus } from '@laravel/echo-react';
import { useEffect, useEffectEvent } from 'react';
import { useChannel } from '../contact/Live';

type Props = { channel: string; onChange: () => void; onConnected: (on: boolean) => void };

/** Shows nothing. Hears that one of the customer's photos has moved on: which one and how, the list says. News.tsx loads it, after the connection. */
export function Live({ channel, onChange, onConnected }: Props) {
  useChannel(channel, '.restoration.updated', onChange, onChange);
  const on = useConnectionStatus() === 'connected';
  const tell = useEffectEvent(onConnected);
  useEffect(() => { tell(on); return () => tell(false); }, [on]);
  return null;
}

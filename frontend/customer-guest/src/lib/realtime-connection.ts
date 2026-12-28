import { configureEcho, echo, echoIsConfigured } from '@laravel/echo-react';
import Pusher from 'pusher-js';
import { api } from './api';

let connectedAs: number | null = null;
type Answer = (error: Error | null, data: { auth: string } | null) => void;

/** One connection for each customer. Laravel checks every private channel with the customer's own session. */
export function connect(customer: number) {
  if (connectedAs === customer && echoIsConfigured()) return;
  disconnect();
  const secure = location.protocol === 'https:', port = Number(location.port || (secure ? 443 : 80));
  configureEcho({
    broadcaster: 'reverb', Pusher, key: import.meta.env.VITE_REVERB_APP_KEY || 'damascene-local-key',
    wsHost: location.hostname, wsPort: port, wssPort: port, forceTLS: secure, enabledTransports: ['ws', 'wss'],
    authorizer: (channel: { name: string }) => ({
      authorize: (socket: string, answer: Answer) => {
        api<{ auth: string }>('/customers/broadcasting/auth', { method: 'POST', body: { socket_id: socket, channel_name: channel.name } })
          .then((data) => answer(null, data), (error) => answer(error instanceof Error ? error : new Error('Channel authorization failed.'), null));
      },
    }),
  });
  connectedAs = customer;
}

export function disconnect() {
  if (echoIsConfigured()) try { echo().disconnect(); } catch { /* it was already closed */ }
  connectedAs = null;
}

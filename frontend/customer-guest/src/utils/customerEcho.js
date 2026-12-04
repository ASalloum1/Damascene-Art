import Pusher from 'pusher-js';
import { configureEcho, echo, echoIsConfigured } from '@laravel/echo-react';
import { customerFetch } from '../api/customerAuth.js';

let configuredIdentity = null;

function createCustomerEchoAuthorizer() {
  return (channel) => ({
    authorize(socketId, callback) {
      customerFetch('/api/customers/broadcasting/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          socket_id: socketId,
          channel_name: channel.name,
        }),
      })
        .then(async (response) => {
          const data = await response.json().catch(() => null);
          if (!response.ok || !data) {
            callback(new Error(data?.message || `Channel authorization failed (${response.status}).`), null);
            return;
          }
          callback(null, data);
        })
        .catch((error) => {
          callback(error instanceof Error ? error : new Error('Channel authorization failed.'), null);
        });
    },
  });
}

export function ensureCustomerEcho(identityKey) {
  if (!identityKey) {
    disconnectCustomerEcho();
    return false;
  }

  if (configuredIdentity === identityKey && echoIsConfigured()) {
    return true;
  }

  if (echoIsConfigured()) {
    try { echo().disconnect(); } catch { /* ignore disconnect errors */ }
  }

  window.Pusher = Pusher;
  const isHttps = window.location.protocol === 'https:';
  const port = Number(window.location.port || (isHttps ? 443 : 80));

  configureEcho({
    broadcaster: 'reverb',
    key: import.meta.env.VITE_REVERB_APP_KEY || 'damascene-local-key',
    wsHost: window.location.hostname,
    wsPort: port,
    wssPort: port,
    forceTLS: isHttps,
    enabledTransports: ['ws', 'wss'],
    authorizer: createCustomerEchoAuthorizer(),
  });

  configuredIdentity = identityKey;
  return true;
}

export function disconnectCustomerEcho() {
  if (echoIsConfigured()) {
    try { echo().disconnect(); } catch { /* ignore disconnect errors */ }
  }
  configuredIdentity = null;
}

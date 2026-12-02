import Pusher from 'pusher-js';
import { configureEcho, echo, echoIsConfigured } from '@laravel/echo-react';
import { createStaffEchoAuthorizer } from '../../../shared/internalMessagingApi.mjs';

let configuredIdentity = null;

export function ensureStaffEcho(identityKey) {
  if (!identityKey) {
    if (echoIsConfigured()) {
      try { echo().disconnect(); } catch { /* ignore disconnect errors */ }
    }
    configuredIdentity = null;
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
    authorizer: createStaffEchoAuthorizer(),
  });

  configuredIdentity = identityKey;
  return true;
}

export function disconnectStaffEcho() {
  if (echoIsConfigured()) {
    try { echo().disconnect(); } catch { /* ignore disconnect errors */ }
  }
  configuredIdentity = null;
}

export function createStaffEchoLifecycle({
  Pusher,
  configureEcho,
  echo,
  echoIsConfigured,
  authorizer,
  appKey,
}) {
  let configuredIdentity = null;

  function disconnectStaffEcho() {
    if (echoIsConfigured()) {
      try { echo().disconnect(); } catch { /* ignore disconnect errors */ }
    }
    configuredIdentity = null;
  }

  function ensureStaffEcho(identityKey) {
    if (!identityKey) {
      disconnectStaffEcho();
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
      key: appKey || 'damascene-local-key',
      wsHost: window.location.hostname,
      wsPort: port,
      wssPort: port,
      forceTLS: isHttps,
      enabledTransports: ['ws', 'wss'],
      authorizer,
    });

    configuredIdentity = identityKey;
    return true;
  }

  return { ensureStaffEcho, disconnectStaffEcho };
}

export function staffHome(role, location, ports = {}) {
  const admin = role === 'admin';
  const prefix = admin ? '/admin/' : '/store/';
  const next = new URLSearchParams(location.search).get('next');
  const candidate = next?.startsWith(prefix) && !next.includes('\\') ? new URL(next, location.origin) : null;
  const path = candidate?.origin === location.origin && candidate.pathname.startsWith(prefix) ? `${candidate.pathname}${candidate.search}${candidate.hash}` : prefix;
  const port = admin ? ports.admin : ports.store;
  if (!port) return path;
  if (!/^\d+$/.test(port) || Number(port) < 1 || Number(port) > 65535) throw new TypeError('Invalid dashboard port.');
  const url = new URL(path, location.origin);
  url.port = port;
  return url.toString();
}

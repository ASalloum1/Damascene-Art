import http from 'node:http';
import https from 'node:https';
import net from 'node:net';

const publicPort = Number(process.env.PUBLIC_PORT || 5173);
const backendOrigin = new URL(process.env.BACKEND_ORIGIN || 'http://127.0.0.1:8000');
const reverbOrigin = new URL(process.env.REVERB_ORIGIN || 'http://127.0.0.1:8080');

const routes = [
  {
    name: 'admin',
    prefix: '/admin',
    targetHost: 'localhost',
    targetPort: Number(process.env.ADMIN_PORT || 5177),
  },
  {
    name: 'store',
    prefix: '/store',
    targetHost: 'localhost',
    targetPort: Number(process.env.STORE_PORT || 5178),
  },
  {
    name: 'customer',
    prefix: '/',
    targetHost: 'localhost',
    targetPort: Number(process.env.CUSTOMER_PORT || 5176),
  },
];

const backend = {
  name: 'backend',
  targetHost: backendOrigin.hostname,
  targetPort: Number(backendOrigin.port || (backendOrigin.protocol === 'https:' ? 443 : 80)),
  protocol: backendOrigin.protocol,
};

const reverb = {
  name: 'reverb',
  targetHost: reverbOrigin.hostname,
  targetPort: Number(reverbOrigin.port || (reverbOrigin.protocol === 'https:' ? 443 : 80)),
  protocol: reverbOrigin.protocol,
};

function splitUrl(rawUrl = '/') {
  const qIndex = rawUrl.indexOf('?');
  if (qIndex === -1) {
    return { pathname: rawUrl || '/', search: '' };
  }
  return {
    pathname: rawUrl.slice(0, qIndex) || '/',
    search: rawUrl.slice(qIndex),
  };
}

function ensureTrailingSlashRedirect(pathname) {
  if (pathname === '/admin') return '/admin/';
  if (pathname === '/store') return '/store/';
  return null;
}

function resolveRoute(rawUrl = '/') {
  const { pathname, search } = splitUrl(rawUrl);

  if (pathname === '/app' || pathname.startsWith('/app/')) {
    return { route: reverb, upstreamPath: `${pathname}${search}` };
  }

  if (['/api', '/sanctum', '/storage'].some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`))) {
    return { route: backend, upstreamPath: `${pathname}${search}` };
  }

  if (pathname === '/admin' || pathname.startsWith('/admin/')) {
    return {
      route: routes[0],
      upstreamPath: `${pathname}${search}`,
    };
  }

  if (pathname === '/store' || pathname.startsWith('/store/')) {
    return {
      route: routes[1],
      upstreamPath: `${pathname}${search}`,
    };
  }

  return {
    route: routes[2],
    upstreamPath: `${pathname}${search}`,
  };
}

function rewriteLocation(location, route) {
  if (!location) return location;
  if (/^https?:\/\//i.test(location)) return location;

  if (route.name === 'admin') {
    if (location.startsWith('/admin/')) return location;
    return location.startsWith('/') ? `/admin${location}` : `/admin/${location}`;
  }
  if (route.name === 'store') {
    if (location.startsWith('/store/')) return location;
    return location.startsWith('/') ? `/store${location}` : `/store/${location}`;
  }
  return location;
}

function proxyHttp(req, res) {
  const { pathname } = splitUrl(req.url);
  const redirectTo = ensureTrailingSlashRedirect(pathname);
  if (redirectTo) {
    res.writeHead(302, { Location: redirectTo });
    res.end();
    return;
  }

  const { route, upstreamPath } = resolveRoute(req.url);
  const headers = { ...req.headers, host: `${route.targetHost}:${route.targetPort}` };
  if (route.name === 'backend') {
    const host = req.headers.host || '';
    if (!new RegExp(`^(localhost|127\\.0\\.0\\.1):${publicPort}$`, 'i').test(host)) {
      res.writeHead(400).end('Invalid host');
      return;
    }
    for (const name of Object.keys(headers)) {
      if (name.startsWith('x-forwarded-') || name === 'forwarded') delete headers[name];
    }
    headers.host = host;
    headers['x-forwarded-host'] = host;
    headers['x-forwarded-proto'] = 'http';
    headers['x-forwarded-port'] = String(publicPort);
    headers['x-forwarded-for'] = req.socket.remoteAddress;
  }

  const upstreamReq = (route.protocol === 'https:' ? https : http).request(
    {
      hostname: route.targetHost,
      port: route.targetPort,
      method: req.method,
      path: upstreamPath,
      headers,
    },
    (upstreamRes) => {
      const responseHeaders = { ...upstreamRes.headers };
      if (responseHeaders.location) {
        responseHeaders.location = rewriteLocation(responseHeaders.location, route);
      }

      res.writeHead(upstreamRes.statusCode || 502, responseHeaders);
      upstreamRes.pipe(res);
    },
  );

  upstreamReq.on('error', (error) => {
    // Once the response has started (or the client is gone), a 502 can no
    // longer be sent: writeHead would throw ERR_HTTP_HEADERS_SENT.
    if (res.headersSent || res.destroyed) {
      res.destroy();
      return;
    }
    res.writeHead(502, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end(
      `Unable to reach the ${route.name} dev server on ${route.targetPort}.\n${error.message}\n`,
    );
  });

  // The client disconnected before the response finished: stop the upstream request.
  res.on('close', () => {
    if (!res.writableFinished) upstreamReq.destroy();
  });

  req.pipe(upstreamReq);
}

function proxyUpgrade(req, socket, head) {
  const { route, upstreamPath } = resolveRoute(req.url);
  const upstreamSocket = net.connect(route.targetPort, route.targetHost, () => {
    const requestLines = [`GET ${upstreamPath} HTTP/${req.httpVersion}`];

    for (const [name, value] of Object.entries(req.headers)) {
      if (value === undefined) continue;
      if (Array.isArray(value)) {
        for (const item of value) {
          requestLines.push(`${name}: ${item}`);
        }
      } else if (name.toLowerCase() === 'host') {
        requestLines.push(`${name}: ${route.targetHost}:${route.targetPort}`);
      } else {
        requestLines.push(`${name}: ${value}`);
      }
    }

    upstreamSocket.write(`${requestLines.join('\r\n')}\r\n\r\n`);
    if (head?.length) upstreamSocket.write(head);
    socket.pipe(upstreamSocket).pipe(socket);
  });

  // Either side can reset the connection (a browser tab closing often does).
  // An 'error' event without a listener crashes the gateway, so close the
  // other side instead.
  socket.on('error', () => {
    upstreamSocket.destroy();
  });
  upstreamSocket.on('error', () => {
    socket.destroy();
  });
}

const server = http.createServer(proxyHttp);
server.on('upgrade', proxyUpgrade);

server.listen(publicPort, '127.0.0.1', () => {
  console.log(`Unified dev gateway running at http://127.0.0.1:${publicPort}`);
  console.log('  /        -> customer app');
  console.log('  /admin/  -> admin panel');
  console.log('  /store/  -> store manager dashboard');
});

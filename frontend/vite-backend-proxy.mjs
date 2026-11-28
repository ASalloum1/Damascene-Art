export function backendProxy() {
  const target = process.env.BACKEND_ORIGIN || process.env.VITE_API_BASE_URL || 'http://127.0.0.1:8000';
  const options = () => ({
    target,
    changeOrigin: false,
    configure(proxy) {
      proxy.on('proxyReq', (proxyReq, req) => {
        for (const name of Object.keys(req.headers)) {
          if (name.startsWith('x-forwarded-') || name === 'forwarded') proxyReq.removeHeader(name);
        }
        const host = req.headers.host;
        proxyReq.setHeader('X-Forwarded-Host', host);
        proxyReq.setHeader('X-Forwarded-Proto', req.socket.encrypted ? 'https' : 'http');
        proxyReq.setHeader('X-Forwarded-Port', host.split(':').at(-1));
        proxyReq.setHeader('X-Forwarded-For', req.socket.remoteAddress);
      });
    },
  });
  return Object.fromEntries(['/api', '/sanctum', '/storage'].map((prefix) => [`^${prefix}(?:/|$)`, options()]));
}

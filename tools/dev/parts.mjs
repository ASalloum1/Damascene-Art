// The parts `npm run dev` starts, on fixed ports. The backend, queue worker, Reverb and the
// frontends are essential: when one stops, everything stops. The AI services and the search
// engine are not: when one stops, the rest keeps running and its health shows it down.
import path from 'node:path';
import { displayPath, PORTS } from './layout.mjs';
import { searchEngineProblem } from './search-engine.mjs';

const COLORS = {
  backend: '\x1b[36m',
  queue: '\x1b[90m',
  reverb: '\x1b[96m',
  'search-engine': '\x1b[92m',
  gateway: '\x1b[33m',
  customer: '\x1b[34m',
  admin: '\x1b[32m',
  store: '\x1b[35m',
  chatbot: '\x1b[93m',
  'visual-search': '\x1b[95m',
  'scene-generation': '\x1b[91m',
  'mosaic-restore': '\x1b[94m',
};

// The frontends: one gateway on 5173 in front of the three Vite servers ('unified'), or each
// Vite server on its own port ('ports'). Shared with frontend/dev-all.mjs. Each app carries
// the `address` people open it at.
export function frontendJobs(mode, env = process.env) {
  const vite = (name, folder, port, extraEnv = {}) => ({
    name,
    color: COLORS[name],
    cmd: 'npm',
    args: ['run', 'dev', '--prefix', folder],
    env: { PORT: String(port), ...extraEnv },
    port: Number(port),
  });

  if (mode === 'unified') {
    return [
      // The gateway answers `/admin` itself (a redirect to `/admin/`), so its health does not
      // depend on the Vite servers behind it.
      // Its targets are the fixed ports below, whatever CUSTOMER_PORT and friends say for 'ports'.
      {
        name: 'gateway',
        color: COLORS.gateway,
        cmd: 'node',
        args: ['dev-gateway.mjs'],
        env: { CUSTOMER_PORT: String(PORTS.customerBehindGateway), ADMIN_PORT: String(PORTS.adminBehindGateway), STORE_PORT: String(PORTS.storeBehindGateway) },
        port: PORTS.gateway,
        url: `http://127.0.0.1:${PORTS.gateway}/admin`,
      },
      { ...vite('customer', 'customer-guest', PORTS.customerBehindGateway), url: `http://localhost:${PORTS.customerBehindGateway}/`, address: `http://localhost:${PORTS.gateway}/` },
      { ...vite('admin', 'Admin-panel', PORTS.adminBehindGateway, { APP_BASE_PATH: '/admin/' }), url: `http://localhost:${PORTS.adminBehindGateway}/admin/`, address: `http://localhost:${PORTS.gateway}/admin/` },
      { ...vite('store', 'store-manager-dashboard', PORTS.storeBehindGateway, { APP_BASE_PATH: '/store/' }), url: `http://localhost:${PORTS.storeBehindGateway}/store/`, address: `http://localhost:${PORTS.gateway}/store/` },
    ];
  }
  if (mode === 'ports') {
    const ports = {
      customer: env.CUSTOMER_PORT || String(PORTS.customer),
      admin: env.ADMIN_PORT || String(PORTS.admin),
      store: env.STORE_PORT || String(PORTS.store),
    };
    const standalone = {
      VITE_STANDALONE_CUSTOMER_PORT: ports.customer,
      VITE_STANDALONE_ADMIN_PORT: ports.admin,
      VITE_STANDALONE_STORE_PORT: ports.store,
    };
    const app = (job) => ({ ...job, url: `http://localhost:${job.port}/`, address: `http://localhost:${job.port}/` });
    return [
      app(vite('customer', 'customer-guest', ports.customer, standalone)),
      app(vite('admin', 'Admin-panel', ports.admin, standalone)),
      app(vite('store', 'store-manager-dashboard', ports.store, standalone)),
    ];
  }
  return null;
}

const pinnedFrontendEnv = {
  PUBLIC_PORT: String(PORTS.gateway),
  BACKEND_ORIGIN: `http://127.0.0.1:${PORTS.backend}`,
  REVERB_ORIGIN: `http://127.0.0.1:${PORTS.reverb}`,
};

// An optional service that fails a check is left out of the run instead of stopping it: its
// failures become warnings, and buildParts skips the names in `leftOut`.
export function leaveOutUnready(layout, findings) {
  const optional = Object.values(layout.services).filter((service) => service.optional).map((service) => service.name);
  const leftOut = new Set(findings.filter((finding) => finding.level === 'fail' && optional.includes(finding.part)).map((finding) => finding.part));
  return {
    leftOut,
    findings: findings.map((finding) => (finding.level === 'fail' && leftOut.has(finding.part) ? { ...finding, level: 'warn' } : finding)),
  };
}

// Every part of a run, with how to start it, its port, its health address and its fix.
export function buildParts(layout, { ai = true, mode = 'unified', leftOut = new Set() } = {}) {
  const logOf = (name) => displayPath(layout, path.join(layout.stateDir, 'logs', `${name}.log`));
  const lookAt = (name, hint = '') => `look at ${logOf(name)}${hint}, fix what it reports, then restart npm run dev`;
  const backend = layout.backend.dir;
  const parts = [
    {
      name: 'backend',
      cmd: process.execPath,
      args: [path.join(layout.root, 'tools/dev/serve-backend.mjs'), '--port', String(PORTS.backend)],
      cwd: backend,
      port: PORTS.backend,
      url: `http://127.0.0.1:${PORTS.backend}/up`,
    },
    {
      name: 'queue',
      cmd: 'php',
      args: ['artisan', 'queue:listen', '--tries=1', '--timeout=0'],
      cwd: backend,
    },
    {
      name: 'reverb',
      cmd: 'php',
      args: ['artisan', 'reverb:start', '--host=127.0.0.1', `--port=${PORTS.reverb}`],
      cwd: backend,
      port: PORTS.reverb,
      url: `http://127.0.0.1:${PORTS.reverb}/up`,
    },
    // Fixed ports: the shell's CUSTOMER_PORT, BACKEND_ORIGIN and the like do not move them.
    ...frontendJobs(mode, {}).map((job) => ({ ...job, cwd: layout.frontendDir, frontend: true, env: { ...pinnedFrontendEnv, ...job.env } })),
  ].map((part) => ({ ...part, color: part.color ?? COLORS[part.name], essential: true, fix: lookAt(part.name) }));

  // Not an AI service, so --no-ai keeps it. Without it the shop's search reads the database.
  parts.push(searchEngineProblem(layout)
    ? { name: 'search-engine', skipped: 'not set up; npm run doctor names what is missing', port: PORTS.search }
    : {
      name: 'search-engine',
      color: COLORS['search-engine'],
      cmd: process.execPath,
      args: [path.join(layout.root, 'tools/dev/serve-search.mjs'), '--port', String(PORTS.search)],
      cwd: layout.root,
      port: PORTS.search,
      url: `http://127.0.0.1:${PORTS.search}/health`,
      essential: false,
      fix: lookAt('search-engine'),
    });

  for (const service of Object.values(layout.services)) {
    const health = `http://127.0.0.1:${service.port}/health`;
    if (!ai || leftOut.has(service.name)) {
      parts.push({ name: service.name, skipped: ai ? 'not set up; npm run doctor names what is missing' : 'started with --no-ai', port: service.port });
      continue;
    }
    parts.push({
      name: service.name,
      color: COLORS[service.name],
      cmd: service.python,
      args: ['-m', 'uvicorn', 'app.main:app', '--host', '127.0.0.1', '--port', String(service.port)],
      cwd: service.dir,
      env: { PYTHONUNBUFFERED: '1', PYTHONIOENCODING: 'utf-8' },
      port: service.port,
      url: health,
      essential: false,
      fix: lookAt(service.name, service.rebuildIndex
        ? ` (a 503 means its index is missing or empty: cd ${displayPath(layout, service.dir)} && ${service.rebuildIndex})`
        : service.unhealthy ? ` (${service.unhealthy})` : ''),
    });
  }
  return parts;
}

// What to hand to the supervisor, to the port check, and to the health table.
export const jobsOf = (parts) => parts.filter((part) => !part.skipped);
export const portsOf = (parts) => parts.filter((part) => !part.skipped && part.port);
export const healthOf = (parts) => parts.map(({ name, url, address, fix, skipped }) => {
  if (skipped) return { name, skipped };
  // `opensAt`: the address to open when it is not the one health probes (an app behind the gateway).
  return address && address !== url ? { name, url, opensAt: address, fix } : { name, url, fix };
});

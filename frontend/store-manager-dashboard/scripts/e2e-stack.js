// Starts the shared reviewer-to-requester E2E environment: a fresh Laravel
// database, the customer login at `/`, manager app at `/store/`, and Admin at
// `/admin/`, all on one origin and pointed at the same backend.
// frontend/e2e-stack.mjs holds what the three apps' stacks share; this file
// keeps this app's own seeders and Vite servers. This app has no login screen
// of its own, so the browser signs in on the customer site at "/" and is sent
// to "/store/", as in `npm run dev` in frontend/. e2e.config.ts runs this
// script as the target's app.command.
//
//   PORT  the port the browser uses (the runner passes the free port it picked)
//   E2E_STANDALONE=true  serve this app alone at / (its local staff login)
//   E2E_TREASURY_CROSS_PANEL=true  write the Admin URL for the cross-panel treasury check
//   E2E_SPECIAL_REQUESTS_DEMO=true  PROTOTYPE ONLY (#245 round 4): add custom and wholesale
//     requests in every state, for the owner's walk through the board and the log
//
// On PORT, this app's Vite server answers /store/, routes /admin/ to Admin
// Vite, and proxies remaining paths to the customer site on its own free port. Both share the
// origin, so the separate customer and staff cookie sessions work through the
// same browser origin.
//
// The database is backend/database/e2e-store.sqlite, recreated on every
// start; your own backend/database/database.sqlite is never touched.
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createE2EStack, startStaffSceneStandIn } from '../../e2e-stack.mjs';

const appDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const customerDir = path.resolve(appDir, '../customer-guest');
const adminDir = path.resolve(appDir, '../Admin-panel');
const standalone = process.env.E2E_STANDALONE === 'true';
// Opt-in Admin-to-store treasury check; it reaches Admin through this stack's /admin/ route.
const crossPanelTreasury = process.env.E2E_TREASURY_CROSS_PANEL === 'true';
// PROTOTYPE ONLY (#245 round 4); no test sets it, and the port drops it.
const specialRequestsDemo = process.env.E2E_SPECIAL_REQUESTS_DEMO === 'true';
const APP_BASE = standalone ? '/' : '/store/';

const stack = await createE2EStack({ databaseName: 'e2e-store.sqlite' });
const { appPort, fail } = stack;
if (!existsSync(path.join(customerDir, 'node_modules', 'vite'))) {
  fail('main', `the customer site serves the login page; run "npm ci" in ${customerDir}`);
}
if (!standalone && !existsSync(path.join(adminDir, 'node_modules', 'vite'))) {
  fail('main', `the admin reviewer portal serves /admin/ in this stack; run "npm ci" in ${adminDir}`);
}
if (crossPanelTreasury && standalone) {
  fail('main', 'the cross-panel treasury check needs the shared /admin/ route; unset E2E_STANDALONE');
}

const customerPort = await stack.freePort();
const adminPort = standalone ? null : await stack.freePort();
const customerUrl = `http://127.0.0.1:${customerPort}`;
const adminUrl = adminPort ? `http://127.0.0.1:${adminPort}` : null;

const sceneServiceEnv = await startStaffSceneStandIn(stack, {
  image: path.join(appDir, 'tests/fixtures/product-request.png'),
});

// Every run starts from the same data: both manager logins, the catalog and
// the isolated location-stock fixtures.
await stack.startBackend({
  env: {
    CORS_ALLOWED_ORIGINS: `http://127.0.0.1:${appPort},${customerUrl}`,
    SANCTUM_STATEFUL_DOMAINS: `127.0.0.1:${appPort},127.0.0.1:${customerPort}`,
    ...sceneServiceEnv,
  },
  seeders: [
    'E2EOnlineInventorySeeder',
    'E2EOnlineManagerSeeder',
    'E2EBranchSettlementSeeder',
    'E2EStockTransferSeeder',
    { seeder: 'E2EOrderFulfillmentSeeder', env: { E2E_FULFILLMENT_WAREHOUSE_STATUS: 'in_transit' } },
    // Seed the gallery fixture product last so it does not shift the QR-DA codes or catalog page the manager suite pins.
    'E2EProductGallerySeeder',
    ...(specialRequestsDemo ? ['E2ESpecialRequestsDemoSeeder'] : []),
  ],
});

// The Vite servers run in this process, so ending this process ends them.
// HMR is off and tests never edit source files.
if (standalone) {
  process.env.VITE_STANDALONE_STORE_PORT = String(appPort);
}
const { createServer } = await import('vite');

// The customer site, with its own vite.config.js and node_modules.
const customer = await createServer({
  root: customerDir,
  server: { host: '127.0.0.1', port: customerPort, strictPort: true, hmr: false },
});
stack.onStop(() => customer.close());
await customer.listen();
console.log(`[e2e-stack] customer site ready at ${customerUrl}`);

if (adminUrl) {
  const admin = await createServer({
    root: adminDir,
    base: '/admin/',
    server: { host: '127.0.0.1', port: adminPort, strictPort: true, hmr: false },
  });
  stack.onStop(() => admin.close());
  await admin.listen();
  console.log(`[e2e-stack] admin reviewer ready at ${adminUrl}/admin/`);
}

if (standalone) {
  process.env.VITE_STANDALONE_ADMIN_PORT = String(await stack.freePort());
}

// The usual stack serves this app under /store/ and proxies other paths to the
// customer site. The standalone stack serves it at / so its local staff login
// can be exercised with the sibling dashboard unavailable.
const store = await createServer({
  root: appDir,
  base: APP_BASE,
  plugins: [{
    name: 'e2e-bodyless-readiness',
    configureServer(server) {
      // Run before base rewriting, proxying, and HTML fallback. The runner
      // does not consume readiness bodies, which can crash Undici at EOF.
      server.middlewares.use((request, response, next) => {
        if (request.url !== '/__e2e/ready') return next();
        response.writeHead(204).end();
      });
    },
  }],
  server: {
    host: '127.0.0.1',
    port: appPort,
    strictPort: true,
    hmr: false,
    proxy: standalone
      ? {}
      : {
          '^/app(?:/|$)': { target: stack.reverbUrl, changeOrigin: false, ws: true },
          '^/admin(?:/|$)': { target: adminUrl, changeOrigin: false },
          '^/(?!store(/|$))': { target: customerUrl },
        },
  },
});
stack.onStop(() => store.close());
await store.listen();

if (crossPanelTreasury) {
  const runtimeConfigDir = path.join(appDir, '.e2e');
  mkdirSync(runtimeConfigDir, { recursive: true });
  writeFileSync(
    path.join(runtimeConfigDir, 'treasury-cross-panel.json'),
    `${JSON.stringify({ adminUrl: `http://127.0.0.1:${appPort}/admin/` })}\n`,
  );
}
store.printUrls();

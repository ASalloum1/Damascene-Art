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
import { databaseNames } from '../../e2e-database.mjs';
import { createE2EStack, listenVite, prepareStaffStorefront, startStaffSceneStandIn } from '../../e2e-stack.mjs';

const appDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const adminDir = path.resolve(appDir, '../Admin-panel');
const standalone = process.env.E2E_STANDALONE === 'true';
// Opt-in Admin-to-store treasury check; it reaches Admin through this stack's /admin/ route.
const crossPanelTreasury = process.env.E2E_TREASURY_CROSS_PANEL === 'true';
const APP_BASE = standalone ? '/' : '/store/';

const stack = await createE2EStack({ databaseName: databaseNames['store-manager-dashboard'] });
const { appPort, fail } = stack;
if (!standalone && !existsSync(path.join(adminDir, 'node_modules', 'vite'))) {
  fail('main', `the admin reviewer portal serves /admin/ in this stack; run "npm ci" in ${adminDir}`);
}
if (crossPanelTreasury && standalone) {
  fail('main', 'the cross-panel treasury check needs the shared /admin/ route; unset E2E_STANDALONE');
}

const storefront = await prepareStaffStorefront(stack, { standalone });
const adminPort = standalone ? null : await stack.freePort();
const adminUrl = adminPort ? `http://127.0.0.1:${adminPort}` : null;

const sceneServiceEnv = await startStaffSceneStandIn(stack, {
  image: path.join(appDir, 'tests/fixtures/product-request.png'),
});

// Every run starts from the same data: both manager logins, the catalog and
// the isolated location-stock fixtures.
await stack.startBackend({
  env: {
    ...storefront.env,
    ...sceneServiceEnv,
  },
  seeders: [
    'E2EOnlineInventorySeeder',
    'E2EOnlineManagerSeeder',
    'E2EReviewAnalysisSeeder',
    'E2EBranchSettlementSeeder',
    'E2EStockTransferSeeder',
    { seeder: 'E2EOrderFulfillmentSeeder', env: { E2E_FULFILLMENT_WAREHOUSE_STATUS: 'in_transit' } },
    // Seed the gallery fixture product last so it does not shift the QR-DA codes or catalog page the manager suite pins.
    'E2EProductGallerySeeder',
    // #297: an order past its 3-day return window, delivered 5 days ago through the real services.
    { seeder: 'E2EReturnWindowSeeder', env: { E2E_RETURN_WINDOW_ORDERS: 'expired' } },
    // Two shipped online orders for the delivery outcome test (#297), last so no pinned id moves.
    'E2EShippedOrdersSeeder',
    // #303: a customer with one refusal without defect and one with, refused 400 days ago through the real services.
    'E2ERefusalCountSeeder',
    // #301: an order refused at delivery and sent back to Downtown, whose manager is notified.
    'E2ERefusedOrderSeeder',
    // Refused parcels awaiting the online store and Downtown, plus one inspected (#302).
    'E2ERefusedParcelsSeeder',
    // An invoice and split online orders straddling Damascus midnight for the daily log.
    'E2EDailyLogSalesSeeder',
    // A three-line invoice on its own day: two products with gallery photos and one without.
    'E2EDailyLogPhotoLinesSeeder',
    // Owner comparison previews only: orders, returns, payouts, damage, analysed reviews and restoration requests in every state, then, for the staff look (#404), months of sales, a busy day and a full stock room. E2E runs leave them out.
    ...(process.env.OWNER_PREVIEW_SEED === '1' ? ['OwnerPreviewStaffSeeder', 'OwnerPreviewReviewAnalysisSeeder', 'OwnerPreviewRestorationsSeeder', 'OwnerPreviewSeasonSeeder', 'OwnerPreviewBusyDaySeeder', 'OwnerPreviewStockRoomSeeder'] : []),
  ],
});

// The Vite servers run in this process, so ending this process ends them.
// HMR is off and tests never edit source files.
if (standalone) {
  process.env.VITE_STANDALONE_STORE_PORT = String(appPort);
}
const { createServer } = await import('vite');

await storefront.start(createServer);

if (adminUrl) {
  const admin = await createServer({
    root: adminDir,
    base: '/admin/',
    server: { host: '127.0.0.1', port: adminPort, strictPort: true, hmr: false },
  });
  await listenVite(stack, admin);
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
          '^/(?!store(/|$))': { target: storefront.url },
        },
  },
});
await listenVite(stack, store);

if (crossPanelTreasury) {
  const runtimeConfigDir = path.join(appDir, '.e2e');
  mkdirSync(runtimeConfigDir, { recursive: true });
  writeFileSync(
    path.join(runtimeConfigDir, 'treasury-cross-panel.json'),
    `${JSON.stringify({ adminUrl: `http://127.0.0.1:${appPort}/admin/` })}\n`,
  );
}
store.printUrls();

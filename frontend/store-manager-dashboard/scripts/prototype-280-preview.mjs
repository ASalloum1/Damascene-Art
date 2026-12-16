// Throwaway prototype preview stack for issue #280 («توليد المشهد التسويقي»).
// Serves Admin (/admin/marketing-scene?variant=A|B|C), Online Manager (/store/marketing-scene?variant=A|B|C),
// and the shared login (/staff/login) on ONE free origin with a seeded SQLite database.
//
// Usage:
//   PORT=5280 node frontend/store-manager-dashboard/scripts/prototype-280-preview.mjs
//   PORT=5280 USE_REAL_SCENE=true node frontend/store-manager-dashboard/scripts/prototype-280-preview.mjs
//
// By default it uses `startStaffSceneStandIn` from frontend/e2e-stack.mjs.
// When USE_REAL_SCENE=true, it points Laravel at the running local scene-generation service
// (http://127.0.0.1:18003) using the key configured in backend/.env without ever reading or printing it.
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createE2EStack, startStaffSceneStandIn } from '../../e2e-stack.mjs';

const appDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const customerDir = path.resolve(appDir, '../customer-guest');
const adminDir = path.resolve(appDir, '../Admin-panel');
const useRealScene = process.env.USE_REAL_SCENE === 'true';

const stack = await createE2EStack({ databaseName: 'prototype-280-marketing-scene.sqlite' });
const { appPort, fail } = stack;

if (!existsSync(path.join(customerDir, 'node_modules', 'vite'))) {
  fail('prototype-280', `missing customer node_modules; run "npm ci" in ${customerDir}`);
}
if (!existsSync(path.join(adminDir, 'node_modules', 'vite'))) {
  fail('prototype-280', `missing admin node_modules; run "npm ci" in ${adminDir}`);
}

const customerPort = await stack.freePort();
const adminPort = await stack.freePort();
const customerUrl = `http://127.0.0.1:${customerPort}`;
const adminUrl = `http://127.0.0.1:${adminPort}`;

const sceneServiceEnv = useRealScene
  ? {
      SCENE_SERVICE_URL: process.env.SCENE_SERVICE_URL || 'http://127.0.0.1:18003',
    }
  : await startStaffSceneStandIn(stack, {
      image: path.join(adminDir, 'tests/fixtures/gallery-landscape.png'),
    });

await stack.startBackend({
  env: {
    CORS_ALLOWED_ORIGINS: `http://127.0.0.1:${appPort},${customerUrl}`,
    SANCTUM_STATEFUL_DOMAINS: `127.0.0.1:${appPort},127.0.0.1:${customerPort}`,
    ...sceneServiceEnv,
  },
  seeders: [
    'E2EOnlineInventorySeeder',
    'E2EOnlineManagerSeeder',
    'E2EProductGallerySeeder',
    'PrototypeMarketingSceneSeeder',
  ],
});

const { createServer } = await import('vite');

const customer = await createServer({
  root: customerDir,
  server: { host: '127.0.0.1', port: customerPort, strictPort: true, hmr: false },
});
stack.onStop(() => customer.close());
await customer.listen();

const admin = await createServer({
  root: adminDir,
  base: '/admin/',
  server: { host: '127.0.0.1', port: adminPort, strictPort: true, hmr: false },
});
stack.onStop(() => admin.close());
await admin.listen();

const store = await createServer({
  root: appDir,
  base: '/store/',
  server: {
    host: '127.0.0.1',
    port: appPort,
    strictPort: true,
    hmr: false,
    proxy: {
      '^/app(?:/|$)': { target: stack.reverbUrl, changeOrigin: false, ws: true },
      '^/admin(?:/|$)': { target: adminUrl, changeOrigin: false },
      '^/(?!store(/|$))': { target: customerUrl },
    },
  },
});
stack.onStop(() => store.close());
await store.listen();

const origin = `http://127.0.0.1:${appPort}`;
console.log(`[prototype-280] ready (${useRealScene ? 'real scene service' : 'scene stand-in'})`);
console.log(`[prototype-280] Admin A:  ${origin}/admin/marketing-scene?variant=A`);
console.log(`[prototype-280] Admin B:  ${origin}/admin/marketing-scene?variant=B`);
console.log(`[prototype-280] Admin C:  ${origin}/admin/marketing-scene?variant=C`);
console.log(`[prototype-280] Online A: ${origin}/store/marketing-scene?variant=A`);
console.log(`[prototype-280] Online B: ${origin}/store/marketing-scene?variant=B`);
console.log(`[prototype-280] Online C: ${origin}/store/marketing-scene?variant=C`);

// Starts everything the e2e tests need: the Laravel backend on a freshly
// seeded SQLite database, then this app's Vite dev server pointed at it.
// frontend/e2e-stack.mjs holds what the three apps' stacks share; this file
// keeps the customer site's own stand-ins, seeders, gallery indexing and Vite
// server. e2e.config.ts runs this script as the target's app.command.
//
//   PORT  the port Vite listens on (the runner passes the free port it picked)
//   E2E_BUILT_DIR  serve this built site through frontend/dev-gateway.mjs instead
//
// The database is backend/database/e2e.sqlite, recreated on every start; your
// own backend/database/database.sqlite is never touched.
import { spawn } from 'node:child_process';
import { createServer as createHttpServer } from 'node:http';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startVisualSearchStandIn } from './visual-search-stand-in.js';
import { CHATBOT_STAND_IN_KEY, startChatbotStandIn } from './chatbot-stand-in.js';
import { GOOGLE_STAND_IN_CLIENT, startGoogleStandIn } from './google-stand-in.js';
import { databaseNames } from '../../e2e-database.mjs';
import { SCENE_SERVICE_API_KEY, createE2EStack, listenVite } from '../../e2e-stack.mjs';

const appDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const stack = await createE2EStack({ databaseName: databaseNames['customer-guest'] });
const { appPort, fail } = stack;

// A stand-in for the scene-generation service, so the scene editor (path C) runs through the
// real backend route and storage. It answers every edit with a small JPEG fixture; a prompt
// containing "[slow]" is answered after SLOW_SCENE_MS, so a test can leave mid-generation.
const SLOW_SCENE_MS = 3_000;
const sceneServicePort = await stack.freePort();
const sceneServiceUrl = `http://127.0.0.1:${sceneServicePort}`;
const sceneImageBase64 = readFileSync(path.join(appDir, 'tests/fixtures/scene-result.jpg')).toString('base64');
const sceneService = createHttpServer(async (request, response) => {
  const chunks = [];
  for await (const chunk of request) chunks.push(chunk);
  response.setHeader('content-type', 'application/json');
  if (request.headers['x-api-key'] !== SCENE_SERVICE_API_KEY) {
    response.writeHead(403).end(JSON.stringify({ error: 'invalid test key' }));
    return;
  }
  if (request.method === 'POST' && ['/customer-edit', '/product-wish'].includes(request.url)) {
    if (Buffer.concat(chunks).includes('[slow]')) {
      await new Promise((resolve) => setTimeout(resolve, SLOW_SCENE_MS));
    }
    response.writeHead(200).end(JSON.stringify({ image_base64: sceneImageBase64, image_mime: 'image/jpeg' }));
    return;
  }
  response.writeHead(404).end(JSON.stringify({ error: 'not found' }));
});
await new Promise((resolve, reject) => {
  sceneService.once('error', reject);
  sceneService.listen(sceneServicePort, '127.0.0.1', resolve);
});
stack.onStop(() => new Promise((resolve) => (sceneService.listening ? sceneService.close(resolve) : resolve())));
// Visual search runs against a local stand-in (see visual-search-stand-in.js).
const visualSearchApiKey = 'e2e-visual-search-key';
const visualSearch = await startVisualSearchStandIn({
  port: await stack.freePort(),
  apiKey: visualSearchApiKey,
  unavailableFixture: path.join(appDir, 'tests/fixtures/visual-search-unavailable.png'),
});
stack.onStop(() => visualSearch.close());
// Chatbot stand-in (scripts/chatbot-stand-in.js) behind the real /api/chat proxy.
const chatbotPort = await stack.freePort();
const chatbot = await startChatbotStandIn(chatbotPort);
stack.onStop(() => { chatbot.close(); });
// Google's sign-in runs against a local stand-in (scripts/google-stand-in.js).
const google = await startGoogleStandIn({ port: await stack.freePort(), returnUrl: `http://127.0.0.1:${appPort}/login/google` });
stack.onStop(() => google.close());

// Every run starts from the same data: customer1@example.com and the catalog.
await stack.startBackend({
  env: {
    // Both names of this machine, as in backend/.env.example: a visitor can open the site at the one that
    // is not its own address.
    SANCTUM_STATEFUL_DOMAINS: `127.0.0.1:${appPort},localhost:${appPort}`,
    // Google's address can change in a test environment only (GoogleClient::address).
    APP_ENV: 'e2e',
    GOOGLE_CLIENT_ID: GOOGLE_STAND_IN_CLIENT.id,
    GOOGLE_CLIENT_SECRET: GOOGLE_STAND_IN_CLIENT.secret,
    GOOGLE_TEST_SERVER: google.url,
    // The whole suite signs fixture accounts in from one IP; the production
    // limit (10 a minute) would turn later logins into 429s.
    PORTAL_LOGIN_PER_MINUTE: '60',
    SCENE_SERVICE_URL: sceneServiceUrl,
    SCENE_SERVICE_API_KEY,
    // The suite generates about ten scenes as the same customer within a few minutes;
    // the production limit (5 a minute) would turn later generations into 429s.
    SCENE_CUSTOMER_EDIT_PER_MINUTE: '30',
    // The stack keeps its cache (and so the limiter's daily count) between runs, so a
    // day of local runs would pass the production 30 a day.
    SCENE_CUSTOMER_EDIT_PER_DAY: '1000',
    // The same for the hourly email changes: a new database gives its customers the same
    // ids, so a second run within the hour would pass the production 5 for one customer.
    EMAIL_CHANGES_PER_ACCOUNT: '1000',
    // And for the emails to one address: the people of the Google stand-in keep theirs between runs.
    ACCOUNT_EMAILS_PER_ADDRESS: '1000',
    // The editor reads «توليداتي السابقة» on every open, twice in development because
    // src/main.tsx wraps the app in StrictMode.
    SCENE_CUSTOMER_EDIT_LIST_PER_MINUTE: '120',
    VISUAL_SEARCH_SERVICE_URL: visualSearch.url,
    VISUAL_SEARCH_API_KEY: visualSearchApiKey,
    CHATBOT_URL: `http://127.0.0.1:${chatbotPort}`,
    CHATBOT_API_KEY: CHATBOT_STAND_IN_KEY,
    // Every chat journey shares one IP, and all files with one can be in the same part; tests/chatbot.e2e.ts exhausts it on purpose last.
    CHATBOT_PER_MINUTE: '60',
  },
  seeders: [
    'E2ECheckoutInventorySeeder',
    'E2EReviewEditSeeder',
    'E2ECustomerReviewSeeder',
    'E2EHomeHighlightsSeeder',
    'E2EProductGallerySeeder',
    // #261: custom orders at each stage the customer sees in «طلباتي».
    'E2ESpecialOrderStatesSeeder',
    // #323: a saved category order, an empty category and a hidden-only one.
    'E2ECustomerCategoryOrderSeeder',
    // #327: an Arabic category with a stored English translation and one without.
    'E2ECustomerCategoryNamesSeeder',
    // #324: an inactive category with a product that would otherwise sell online.
    'E2ECustomerInactiveCategorySeeder',
    // #297: delivered orders inside and past the 3-day return window, through the real services.
    'E2EReturnWindowSeeder',
    // #301: an order refused at delivery, through the real checkout, shipping and refusal services.
    'E2ERefusedOrderSeeder',
    // Both refusal reasons with the same agreed courier price (#297, #298).
    'E2ERefusalCountSeeder',
    // Keep the sold-out product among the newest before shop pagination.
    'E2ECustomerShopAvailabilitySeeder',
    'E2ECustomerBranchesSeeder',
    // #402: the five products whose scenes stand on the home page.
    'E2ECustomerSceneProductsSeeder',
    'E2EAssistantOrdersSeeder',
    // Owner preview only: customer1's orders in every stage, saved products and addresses,
    // and products that are unavailable now.
    // E2E runs never set the flag, so their data stays as above.
    ...(process.env.OWNER_PREVIEW_SEED === '1' ? ['OwnerPreviewCustomerSeeder', 'OwnerPreviewSoldOutSeeder'] : []),
  ],
  afterSeed: indexGalleryImages,
});

// Vite runs in this process, so ending this process always ends Vite.
if (process.env.E2E_BUILT_DIR) {
  const customerPort = await stack.freePort();
  const { preview } = await import('vite');
  const vite = await preview({
    root: appDir,
    build: { outDir: process.env.E2E_BUILT_DIR },
    preview: { host: '127.0.0.1', port: customerPort, strictPort: true },
  });
  stack.onStop(() => vite.close());
  const gateway = spawn(process.execPath, [path.join(appDir, '../dev-gateway.mjs')], {
    cwd: path.join(appDir, '..'),
    env: { ...process.env, PUBLIC_PORT: String(appPort), CUSTOMER_PORT: String(customerPort), BACKEND_ORIGIN: stack.backendUrl, REVERB_ORIGIN: stack.reverbUrl },
    stdio: ['ignore', 'inherit', 'inherit'],
  });
  stack.killOnStop(gateway);
  gateway.on('error', (error) => fail('main', `could not start gateway: ${error.message}`));
  await stack.waitForHttp(`http://127.0.0.1:${appPort}/`);
} else {
  const { createServer } = await import('vite');
  const vite = await createServer({
    root: appDir,
    server: { host: '127.0.0.1', port: appPort, strictPort: true },
  });
  await listenVite(stack, vite);
  vite.printUrls();
}

// Delivers the seeded gallery outbox to the visual-search stand-in through the
// real sync command, so searches resolve to seeded product images. Async: the
// stand-in answers from this process's event loop, which spawnSync would block.
async function indexGalleryImages(env) {
  const status = await new Promise((resolve) => {
    const sync = spawn('php', ['artisan', 'product-images:sync-visual-search', '--limit=1000'], {
      cwd: stack.backendDir,
      env,
      stdio: ['ignore', 'inherit', 'inherit'],
    });
    sync.on('error', (error) => fail('indexGalleryImages', `could not run php: ${error.message}`));
    sync.on('exit', (code) => resolve(code));
  });
  if (status !== 0) fail('indexGalleryImages', `"php artisan product-images:sync-visual-search" exited with code ${status}`);
  console.log(`[e2e-stack] visual-search stand-in indexed ${visualSearch.indexedCount()} gallery image(s)`);
}

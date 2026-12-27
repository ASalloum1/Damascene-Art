// Starts everything the admin panel's e2e tests need: the Laravel backend on
// a freshly seeded SQLite database, then the storefront and Admin Vite servers
// pointed at it. frontend/e2e-stack.mjs holds what the three apps' stacks share; this
// file keeps the admin panel's own seeders and Vite server. e2e.config.ts runs
// this script as the target's app.command.
//
//   PORT  the port Vite listens on (the runner passes the free port it picked)
//
// The database is backend/database/e2e-admin.sqlite, recreated on every
// start; your own backend/database/database.sqlite is never touched.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { databaseNames } from '../../e2e-database.mjs';
import { createE2EStack, listenVite, prepareStaffStorefront, startStaffSceneStandIn } from '../../e2e-stack.mjs';

const appDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const stack = await createE2EStack({ databaseName: databaseNames['Admin-panel'] });
const storefront = await prepareStaffStorefront(stack, { standalone: true });

// The card edit window's «مشهد تسويقي» runs against the scene-generation stand-in.
const sceneServiceEnv = await startStaffSceneStandIn(stack, {
  image: path.join(appDir, 'tests/fixtures/gallery-landscape.png'),
});

// Every run starts from the same data: admin@example.com, the catalog and the
// isolated location-stock fixtures.
await stack.startBackend({
  env: { ...storefront.env, ...sceneServiceEnv },
  seeders: [
    'E2EOnlineInventorySeeder',
    'E2EProductRequestSeeder',
    'E2EProductGallerySeeder',
    'E2EExpensesVendorsSeeder',
    'E2EOrderFulfillmentSeeder',
    'E2EOnlineManagerSeeder',
    'E2EReviewAnalysisSeeder',
    'E2EBranchSettlementReviewSeeder',
    'E2EDashboardSettlementSeeder',
    'E2ECategoriesSeeder',
    'E2EProductRequestCategorySeeder',
    // Two shipped online orders for the Admin's «تم التسليم» test (#297), last so no pinned id moves.
    'E2EShippedOrdersSeeder',
    // #303: a customer with one refusal without defect and one with, refused 400 days ago through the real services.
    'E2ERefusalCountSeeder',
    // #301: an order refused at delivery through the real services, after them for the same reason.
    'E2ERefusedOrderSeeder',
    // A refused parcel the online manager already inspected, for the order window (#302).
    'E2ERefusedParcelsSeeder',
    // An invoice and split online orders straddling Damascus midnight for the daily log.
    'E2EDailyLogSalesSeeder',
    // A three-line invoice on its own day: two products with gallery photos and one without.
    'E2EDailyLogPhotoLinesSeeder',
    // A received refused parcel on its own day: an intact and a damaged product, both with gallery photos.
    'E2EDailyLogPhotoParcelSeeder',
    // Partial receipts across midnight test both transfer directions and the saved item name.
    'E2EDailyLogTransfersSeeder',
    // #415: finished restorations that the tests send to the store as requests.
    'E2ERestorationsSeeder',
    // Owner comparison previews only: users and branches in every state /users and /stores show, then the
    // branch map's locations, hours and English (#363), a customer's countries (#374), restoration requests in every
    // state (#415) and, for the staff look (#404), months of sales, a busy day and a full stock room. E2E runs leave them out.
    ...(process.env.OWNER_PREVIEW_SEED === '1' ? ['OwnerPreviewAdminUsersStoresSeeder', 'OwnerPreviewBranchMapSeeder', 'OwnerPreviewCountriesSeeder', 'OwnerPreviewRestorationsSeeder', 'OwnerPreviewSeasonSeeder', 'OwnerPreviewBusyDaySeeder', 'OwnerPreviewStockRoomSeeder'] : []),
  ],
});

// Vite runs in this process, so ending this process always ends Vite.
const { createServer } = await import('vite');
await storefront.start(createServer);
const vite = await createServer({
  root: appDir,
  server: { host: '127.0.0.1', port: stack.appPort, strictPort: true },
});
await listenVite(stack, vite);
vite.printUrls();

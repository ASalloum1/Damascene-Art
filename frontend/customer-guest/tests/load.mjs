import { tmpdir } from 'node:os';
import { URL } from 'node:url';
import { createServer } from 'vite';

// The little of a browser that some modules ask for while they load.
globalThis.location ??= new URL('http://site.test/');
globalThis.addEventListener ??= () => {};

// The site's modules as Vite builds them (TypeScript, JSX, `@shared`), for `node --test`. No browser and no server is needed.
const vite = await createServer({
  // Not the cache of a dev server that may be running.
  cacheDir: `${tmpdir()}/damascene-customer-tests`,
  root: `${import.meta.dirname}/..`, server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true, include: [] },
});
/** `load('lib/count')`: a file under src/, without its ending. */
export const load = (file) => vite.ssrLoadModule(`/src/${file}`);
export const close = () => vite.close();

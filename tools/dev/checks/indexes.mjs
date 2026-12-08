// Preflight: the chatbot's knowledge-base index and the visual-search index are built and
// current.
import { existsSync, statSync } from 'node:fs';
import path from 'node:path';
import { fail, ok, warn } from '../findings.mjs';
import { displayPath } from '../layout.mjs';
import { servicePath } from './python.mjs';

function mtime(file) {
  return statSync(file).mtimeMs;
}

function checkChatbotIndex(layout, service) {
  const build = `cd ${displayPath(layout, service.dir)} && ${service.rebuildIndex}`;
  const index = path.join(servicePath(service, 'CHROMA_DB_PATH'), 'chroma.sqlite3');
  const source = servicePath(service, 'KB_FILE_PATH');
  if (!existsSync(source)) return fail(service.name, `chatbot knowledge base ${displayPath(layout, source)} not found`, `restore it with git, or set KB_FILE_PATH in ${displayPath(layout, service.envFile)}`);
  if (!existsSync(index)) return warn(service.name, `chatbot index (${displayPath(layout, index)}) is not built`, build);
  if (mtime(index) < mtime(source)) {
    return warn(service.name, `chatbot index (${displayPath(layout, index)}) is older than ${displayPath(layout, source)}`, build);
  }
  return ok(service.name, `chatbot index is newer than ${displayPath(layout, source)}`);
}

function checkVisualSearchIndex(layout, service, gallery) {
  const manifest = path.join(path.dirname(servicePath(service, 'FAISS_INDEX_PATH')), 'current.json');
  const sync = `with the app running: cd ${displayPath(layout, layout.backend.dir)} && php artisan product-images:sync-visual-search --limit=1000 (repeat until nothing is pending)`;
  if (gallery && gallery.productImages === 0) return ok(service.name, 'visual-search index: the gallery has no images to index');
  if (!existsSync(manifest)) {
    return warn(service.name, `visual-search index (${displayPath(layout, manifest)}) is not built`, sync);
  }
  if (!gallery) return warn(service.name, 'visual-search index: could not read the gallery from the database to compare', 'run npm run doctor again once the database is ready');
  if (gallery.pendingChanges > 0) {
    return warn(service.name, `visual-search index is behind: ${gallery.pendingChanges} gallery change(s) are waiting in Laravel`, sync);
  }
  return ok(service.name, 'visual-search index has every gallery change');
}

// `gallery` is { productImages, pendingChanges } from the Laravel database (readGallery), or
// null when the database cannot be read yet.
const INDEX_CHECKS = { chatbot: checkChatbotIndex, visualSearch: checkVisualSearchIndex };

export function checkIndexes(layout, { services, gallery = null }) {
  return services.filter((service) => INDEX_CHECKS[service.key]).map((service) => INDEX_CHECKS[service.key](layout, service, gallery));
}

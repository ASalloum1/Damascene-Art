// Preflight: the chatbot's knowledge-base index and the visual-search index are built and
// current.
import { existsSync, readFileSync, statSync } from 'node:fs';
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

// An index may retain photos from a previous gallery. Only the current IDs count.
function missingPhotos(manifest, imageIds) {
  try {
    const { format_version: version, index_file: index, revision_file: revisions } = JSON.parse(readFileSync(manifest, 'utf8'));
    const folder = path.dirname(manifest);
    if (version !== 1 || ![index, revisions].every((file) => path.basename(file) === file && statSync(path.join(folder, file)).isFile())) return null;
    const photos = JSON.parse(readFileSync(path.join(folder, revisions), 'utf8'));
    return imageIds.filter((id) => photos[id]?.action !== 'upsert').length;
  } catch {
    return null;
  }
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
  const missing = missingPhotos(manifest, gallery.imageIds);
  if (missing === null) return warn(service.name, `visual-search index (${displayPath(layout, manifest)}) could not be read`, 'look at the log of visual-search when npm run dev runs');
  if (missing > 0) {
    return warn(service.name, `visual-search index lacks ${missing} photo(s) of the gallery; npm run dev sends them`, sync);
  }
  return ok(service.name, 'visual-search snapshot lists every photo of the gallery');
}

// `gallery` is { productImages, imageIds, pendingChanges } from the Laravel database (readGallery), or
// null when the database cannot be read yet.
const INDEX_CHECKS = { chatbot: checkChatbotIndex, visualSearch: checkVisualSearchIndex };

export function checkIndexes(layout, { services, gallery = null }) {
  return services.filter((service) => INDEX_CHECKS[service.key]).map((service) => INDEX_CHECKS[service.key](layout, service, gallery));
}

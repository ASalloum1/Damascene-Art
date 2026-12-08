// Real-size upload files for E2E tests (#203). Each one is a small committed
// image padded to an exact byte size and written at run time under the app's
// git-ignored .e2e/ folder, so no large file is committed. The image bytes
// come first, so PHP's fileinfo still sniffs the type, and the browser still
// renders the image.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

export const KIB = 1024;

// The largest size a Laravel `max:<kilobytes>` file rule accepts.
export function laravelMaxBytes(kilobytes) {
  return kilobytes * KIB;
}

const DIR = '.e2e/real-size-photos';

/**
 * Writes `source` padded to exactly `bytes` and returns its path relative to
 * the app root. The padding byte comes from `name`, so files of the same size
 * still differ.
 */
export function realSizePhoto(source, name, bytes) {
  const image = readFileSync(source);
  if (bytes < image.length) throw new Error(`realSizePhoto: ${name} needs at least ${image.length} bytes`);
  const fill = ([...name].reduce((sum, char) => sum + char.charCodeAt(0), 0) % 250) + 1;
  const file = Buffer.alloc(bytes, fill);
  image.copy(file, 0);
  mkdirSync(DIR, { recursive: true });
  const relative = path.join(DIR, name);
  writeFileSync(relative, file);
  return relative;
}

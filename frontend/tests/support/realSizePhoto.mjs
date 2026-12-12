// Real-size upload files for E2E tests (#203). Each one is a small committed
// image padded to an exact byte size and written at run time to a temporary
// directory, so no large file is committed or left in the checkout. The image
// bytes come first, so the server's type check and the browser still see an
// image; the padding follows its end marker.
//
// Every test file that makes these photos registers
// `afterEach(removeRealSizePhotos)`: each E2E worker process keeps one folder
// of photos up to 10 MB until it is removed, and the folders left behind once
// filled the /tmp tmpfs for every session on the machine.
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

// Laravel's `max` rule on a file counts kilobytes of 1024 bytes.
export function laravelMaxBytes(kilobytes) {
  return kilobytes * 1024;
}

let directory;

/**
 * Writes `source` padded to exactly `bytes` and returns the file's absolute
 * path. The padding byte comes from `name`, so files of the same size still differ.
 */
export function realSizePhoto(source, name, bytes) {
  const image = readFileSync(source);
  if (bytes < image.length) throw new Error(`realSizePhoto: ${name} needs at least ${image.length} bytes`);
  const fill = ([...name].reduce((sum, char) => sum + char.charCodeAt(0), 0) % 250) + 1;
  const file = Buffer.alloc(bytes, fill);
  image.copy(file, 0);
  directory ??= mkdtempSync(path.join(tmpdir(), 'damascene-real-size-'));
  mkdirSync(directory, { recursive: true });
  const target = path.join(directory, name);
  writeFileSync(target, file);
  return target;
}

/** Deletes the photos `realSizePhoto` wrote and their folder; the next photo gets a new folder. */
export function removeRealSizePhotos() {
  if (directory === undefined) return;
  rmSync(directory, { recursive: true, force: true });
  directory = undefined;
}

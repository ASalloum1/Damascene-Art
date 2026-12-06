import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const appRoot = dirname(dirname(fileURLToPath(import.meta.url)));
const require = createRequire(import.meta.url);
const packageRoot = dirname(require.resolve('@zxing/library/package.json'));
const metadata = JSON.parse(readFileSync(join(packageRoot, 'package.json'), 'utf8'));
const hashes = {
  cjs: ['756ce4137f3c2b6c3599a03add6ac1d5c3369c6236704c59fa1bc2a776977de1', '8ea67b14baffb232fbc9518610c85892231e56e75324585138a41a24e4c62abc'],
  esm: ['2e14b86d1fdbfcf36ea8975f72274d003a88f712a4b7fd0ec98e1284e221b75c', '00a0a4a89a2109e902fce35274d0479f74fc5acd5306f8f9925f5866bcdb4e31'],
};
function state() {
  return Object.entries(hashes).map(([kind, expected]) => {
    const data = readFileSync(join(packageRoot, kind, 'core/qrcode/detector/FinderPatternFinder.js'));
    return expected.indexOf(createHash('sha256').update(data).digest('hex'));
  });
}
function fail(message) { console.error(`ZXing patch: ${message}`); process.exit(1); }
if (metadata.version !== '0.23.0') fail(`expected 0.23.0, found ${metadata.version}`);
let current = state();
if (current.every((item) => item === 1)) process.exit(0);
if (process.argv.includes('--verify')) fail('patch missing or unexpected file contents');
if (!current.every((item) => item === 0)) fail('mixed or unexpected file contents');
const patch = join(appRoot, 'patches/zxing-library-0.23.0.patch');
for (const args of [['apply', '--check', patch], ['apply', patch]]) {
  const result = spawnSync('git', args, { cwd: packageRoot, encoding: 'utf8' });
  if (result.status !== 0) fail(result.stderr || result.error?.message || 'git apply failed');
}
current = state();
if (!current.every((item) => item === 1)) fail('patched hashes do not match');

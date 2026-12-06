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
// [original, patched] SHA-256 of every file the patch changes
const hashes = {
  'cjs/core/qrcode/QRCodeReader.js': ['ee3255ffe7ccc4131822c3fe309e0443ae0807e3f1cc236d31bf67fbe801daac', '79502ee5a22ad10974cf60762bfde0812596654fc0e5397b07ad8303945822fd'],
  'cjs/core/qrcode/detector/Detector.js': ['b65e7ec1d98b52554411405512f1a2ed5c53c595ad2a2d673043828ccb34fdd9', '4dc954626e096e84f06f78e66eeeff4c1cd2abf1ae1169063776d495018fd0c7'],
  'cjs/core/qrcode/detector/FinderPatternFinder.js': ['756ce4137f3c2b6c3599a03add6ac1d5c3369c6236704c59fa1bc2a776977de1', '15ddd6918305df09b594777524688cb3eb9d1312e56a374a00c9bf5981caa098'],
  'esm/core/qrcode/QRCodeReader.js': ['263d53af2bd2b0216a52a521464a4cbfa0e3bcabc3e56a04a9038504378cc242', '3c57df5fbe2613b63d6cf106679eb87693bdee8d6429a077dd08c290d5784df1'],
  'esm/core/qrcode/detector/Detector.js': ['ccebf3a3766aa60b006dafdb9e5ad61f33ff285134b161a669251056dd00f294', 'ec3c8713f91747c6b43807179df48e11ba3529b62ede13ebd70b90fa63c110e7'],
  'esm/core/qrcode/detector/FinderPatternFinder.js': ['2e14b86d1fdbfcf36ea8975f72274d003a88f712a4b7fd0ec98e1284e221b75c', '94815aab769f90ebbfb367353666cc019c17b44290fda0ecae3468c6810e0ae8'],
};
function state() {
  return Object.entries(hashes).map(([file, expected]) => {
    const data = readFileSync(join(packageRoot, file));
    return expected.indexOf(createHash('sha256').update(data).digest('hex'));
  });
}
function fail(message) { console.error(`ZXing patch: ${message}`); process.exit(1); }
if (metadata.version !== '0.23.0') fail(`expected 0.23.0, found ${metadata.version}`);
let current = state();
if (current.every((item) => item === 1)) process.exit(0);
if (process.argv.includes('--verify')) fail('patch missing or unexpected file contents');
if (!current.every((item) => item === 0)) fail('mixed or unexpected file contents (an older patch may be applied; reinstall with npm ci)');
const patch = join(appRoot, 'patches/zxing-library-0.23.0.patch');
for (const args of [['apply', '--check', patch], ['apply', patch]]) {
  const result = spawnSync('git', args, { cwd: packageRoot, encoding: 'utf8' });
  if (result.status !== 0) fail(result.stderr || result.error?.message || 'git apply failed');
}
current = state();
if (!current.every((item) => item === 1)) fail('patched hashes do not match');

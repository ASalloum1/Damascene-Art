# ZXing finder-pattern patch

`zxing-library-0.23.0.patch` adapts the diagonal finder cross-check from [zxing-js/library PR 681](https://github.com/zxing-js/library/pull/681), upstream commit `4080ead` and follow-up `23ac292`, to the distributed ESM and CJS files of `@zxing/library` 0.23.0. ZXing is distributed under Apache-2.0; its installed LICENSE retains the upstream notice. The patch SHA-256 is `08c556ee7817c0166b5ab7d352d670655a9cc39764b77e64c449a52196c3461d`.

`npm ci` applies it through `postinstall`, requiring Git. The installer checks exact version and hashes; `npm run verify:zxing-patch` checks the result without modifying files. If install scripts were disabled, run `npm run patch:dependencies` before verification. The npm lock integrity describes the original registry package before patching.

Remove this patch and installer only when an adopted released version contains this fix or an equivalent verified correction, after rerunning pairing, product camera, bounded image-control, and packaging regressions. The upstream PR is not yet a released fix. Mandatory diagonal checks can reject degraded labels, so camera testing remains necessary.

## Verification scope and retained limitation

For the coordinator-authorized scoped disposition, the hard-perspective assertion added during investigation was moved intact out of the required regression gate and into an explicitly runnable diagnostic outside `tests/**/*.e2e.ts`. The original 40-image pairing assertion remains unchanged. Normal E2E discovery retains exact-payload checks for that corpus and separate product/rotation/blur/blank controls. The perspective diagnostic currently fails on both pristine and patched ZXing. See [`diagnostics/zxing-perspective-limit.md`](../diagnostics/zxing-perspective-limit.md) for its command, fixture and comparison. This patch is accepted only against the fixed corpus, bounded controls, packaging, and affected application checks; it does not claim general perspective tolerance.

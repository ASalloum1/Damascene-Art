# ZXing hard-perspective diagnostic

This diagnostic preserves an observed decoder limitation separately from the normal test gate. The normal manager E2E glob is `tests/**/*.e2e.ts`; this file is outside that glob and runs only when explicitly selected.

The fixture `fixtures/zxing-0.23.0-hard-perspective.png` is a deterministic, synthetic perspective warp of product QR `QR-DA-001`, not a credential or real sale label. Its SHA-256 is `8b3fe398b09f07f41a32b220e7bf7574f787af6882a115b5fa884a19b9a05985`. The real browser `BrowserQRCodeReader` decodes the unchanged PNG at its native dimensions. The explicit diagnostic is `zxing-hard-perspective.e2e.ts`.

Run from `frontend/store-manager-dashboard` with a fresh unique database and output directory:

```sh
RUN_ID=choose-a-new-unique-value
E2E_DATABASE_PATH="/tmp/damascene-zxing-perspective-${RUN_ID}.sqlite" \
npm exec -- e2e run --config e2e.zxing-perspective-diagnostic.config.ts \
  diagnostics/zxing-hard-perspective.e2e.ts \
  --strict-cache --retries 0 --reporter list,junit \
  --output ".e2e/zxing-perspective-${RUN_ID}"
```

**Current expected result: nonzero.** The browser candidate fails this fixture with ZXing `ChecksumException`. Do not convert that result into a passing “expected failure,” catch it as success, or add the file to normal test discovery. The runnable assertion intentionally remains an ordinary exact-payload assertion so a future fix changes the diagnostic to green without changing its meaning.

For the same fixture, the bounded pristine-versus-candidate comparison decoded exactly at factors 0 and 0.02; both versions returned `ChecksumException` at 0.04, 0.08, 0.12, and the hard fixture. The retained data is `fixtures/zxing-perspective-baseline-candidate.json` (SHA-256 `230910fdac96fc656d75b6a583bd91ac9205ec19f12ab3a6909aabdbcc7c3d95`). These are synthetic warp factors, not camera angles, universal tolerances, or proof of behavior for every lens, QR version, or device. That comparison predates the #173 finder triangle checks and retry; with them, the hard fixture still returns `ChecksumException` and this diagnostic still fails. The intermediate warp factors were not re-measured.

The unchanged normal pairing corpus in `../tests/qr-corpus-diagnostic.e2e.ts` requires exact-payload decoding of all 40 fixed-origin rendered images. Separate bounded controls in `../tests/qr-finder-regression.e2e.ts` exercise product codes, modest rotations, blur, and blank rejection. The original 40-case assertion was not moved, filtered, weakened, or removed.

## Acceptance boundary

Accept the ZXing patch (see [`../patches/README.md`](../patches/README.md)) when the unchanged 40-image pairing corpus passes with exact payload equality, the bounded product/rotation/blur/blank controls pass without losing baseline capability, and package installation, browser integration, and affected application checks pass. Arbitrary perspective decoding is outside this patch’s acceptance contract.

The hard-perspective fixture still fails in both pristine and patched ZXing 0.23.0 under the retained comparison. The separate absolute decode assertion currently fails; this patch does not fix or establish general perspective tolerance. That limitation is disclosed, not treated as a patch-caused regression and not silently ignored.

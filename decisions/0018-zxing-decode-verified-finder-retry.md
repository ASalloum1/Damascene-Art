# 0018. Retry other QR finder triples in the patched ZXing decoder

- **Status:** Accepted
- **Date:** 2026-12-06
- **Scope:** Ticket [#173](https://github.com/ASalloum1/Damascene-Art/issues/173); the store-manager dashboard's patched `@zxing/library` 0.23.0 ([patch notes](../frontend/store-manager-dashboard/patches/README.md))

## Context

The dashboard decodes QR codes with ZXing: product labels in the in-app camera scanners, and the pairing-QR checks in its tests. QR data can contain a finder-like pattern. ZXing then confirms that pattern as the bottom-left corner, stops scanning before the real one, and samples the code at the wrong size. Pristine 0.23.0 and the existing PR 681 patch both fail this way: 72 of 500 app ports failed the 40-image pairing check, and 99 of 4,800 renders of random pairing payloads failed. A data pattern can even form a right isosceles triangle with two real corners, which is a valid rotated code; geometry cannot reject it.

## Decision

- Port the upstream ZXing Java triangle checks (`d8845fcf`, `653ac2a3`, `282319c8`) into the local patch.
- Add a retry that upstream does not have: when the chosen triple does not decode, rescan without the early stop and try up to 8 other confirmed triples, closest to an isosceles right triangle first; Reed-Solomon decoding decides which is the code. It runs only after three or more centers were confirmed, and the original error is rethrown when all fail.
- Amended 2026-12-06 (owner decision, [#183](https://github.com/ASalloum1/Damascene-Art/issues/183)): the retry scan also skips no rows. The first version still jumped down the image after two confirmed centers, so a real corner confirmed only once never became a candidate: 1 of 600 seeded pairing payloads failed when its 2 px/module image was scaled to 150, 228, 264 or 352 px in Chromium. `tests/zxing-pairing-corpus.test.mjs` guards this in CI.

## Rationale

Only decoding separates a real corner from a data pattern that forms a plausible triangle. Placing the retry in `QRCodeReader.decode` covers every caller of `BrowserQRCodeReader`, so product scanning gains it as well as the pairing checks. Measured result: 0 of 500 ports and 0 of 4,800 renders fail; frames without a code cost the same; a confirmed but undecodable frame costs about 0.4 ms more.

## Alternatives considered

- **Upstream port only:** rejected; 4 of 500 ports and 13 of 4,800 renders still failed.
- **Change the QR rendering (crisp integer scale, other error-correction level, mask choice):** rejected; a crisp 3 px rendering failed more often (124 of 500 ports), other levels only change which payloads fail, and choosing a mask by a ZXing decode would tune codes to one decoder while phone cameras see arbitrary scales.
- **Pin the test port or change the test geometry:** rejected; it hides the decoder fault that product scanning shares.
- **Replace ZXing:** out of scope for a bug fix; it would need a new scanner evaluation.

## Consequences

The local patch now diverges from upstream zxing-js in a part no release contains; removing it requires the regressions listed in the patch notes. A false decode needs a triple to pass format-information BCH and Reed-Solomon checks, so the risk is low but grows with each attempt. Checkouts holding the previous patched files must reinstall with `npm ci`.

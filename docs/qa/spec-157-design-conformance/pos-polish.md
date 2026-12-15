# Store POS polish for #157

Branch manager, `/store/pos`, based on `9fdb65a3`. The paired scanner is outside this change.

## Round 4

The owner requested a toast that disappears when the other tab closes, with no Retry action. A competing lease (HTTP 409) now shows one persistent notification. Closing it only hides the message. The POS remains blocked until the server returns the draft. Other lease failures keep their existing inline retry.

- [Arabic dark](pos-polish/d59369a5/ar-dark-lease.png) and [Arabic light](pos-polish/d59369a5/ar-light-lease.png), 1440 × 900 on `d59369a5`. The toast stayed visible across 45 seconds of lease checks. Closing the holder tab restored the Mosaic Mirror line and removed the toast about 90 ms after the storage event. A separate check confirmed that closing the toast leaves Add disabled and automatic recovery active.
- `backend/routes/StoreManager.php:29–30` maps POST and DELETE to `PosDraftController.php`. Lines 222–270 reject another live owner, renew for 15 seconds or resume the draft after release or expiry. Lines 273–287 expire the matching lease immediately. The POS sends a keepalive DELETE on pagehide and signals other tabs to recheck. The existing 5-second poll covers missed signals and separate devices.
- The updated `pos-sales.e2e.ts:490–526` acquired a real competing lease and failed on the original page at line 516 with zero matching toast nodes. After the change, releasing it via DELETE restored Add without a click. The six isolated files passed with fresh databases, strict cache and zero retries. Counts were 4 POS sales, 1 draft recovery, 2 coupon, 5 pairing conformance, 5 phone pairing and 2 returns, plus 6 setups. No agent steps, model calls, tokens or reported cache hits.
- Both staff apps passed lint and build. Existing warnings cover both MarketingScenePage effects, Admin Toast Fast Refresh and large bundles. The added-line scan below found 0 matches.
- Web Interface Guidelines review found a polite live region, one labeled close button and text contrast of 13.09:1 dark and 11.62:1 light. Both existing `Toast.module.css:47` transitions lack a reduced-motion rule. The timed progress animation at line 70 uses width. No shared styling changed. Independent design review, English and mobile rendering of the conflict, and physical cross-device expiry remain unverified.

## Round 3

Returns now uses the unpaired phone button’s class and a 16 px Undo2 icon. Both controls matched in [Arabic dark](pos-polish/48b0b264/ar-dark-header.png) and [Arabic light](pos-polish/48b0b264/ar-light-header.png) at 1440 × 900 (dashboard Git tree `48b0b264`), and «الإرجاعات والتالف» still opened `/store/returns`.

## Round 2

After the owner's dark-mode review on 2026-12-15, `b7e25e10` extends the POS surface to the edge of the content area, tints Returns gold beside phone pairing and replaces the cream Apply button with solid gold. The shared shell is unchanged. Arabic captures at 1440 × 900 show [system dark, empty](pos-polish/b7e25e10/ar-dark-empty.png), [system dark, two lines](pos-polish/b7e25e10/ar-dark-two-lines.png) and [explicit light, two lines](pos-polish/b7e25e10/ar-light.png).

On the restarted preview, the dark main background changed from RGB(17, 21, 40) to the wrapper's RGB(26, 31, 58). Both stayed RGB(255, 248, 240) in light. Explicit choices also matched with the opposite system preference. Returns text measured 8.56:1 dark and 11.72:1 light, with 6.85:1 on hover. Apply and its input measured 40 px high. Apply text measured 6.85:1 in both themes and 6.04:1 on hover.

Lint and build passed with the existing warnings below. The focused run passed 20/20 tests and 5 setups across 7 fresh databases, with strict replay, 0 retries, 0 agent steps, 0 model calls and no reported cache hits. Counts by file were pos-sales (4), pos-coupon (2), pos-draft-recovery (1), pairing-conformance (5), phone-pairing (5), daily-log-returns (1) and returns (2). The scan below returned 0 matches. Full-suite CI, English, mobile and independent comparison remain unverified for this round.

Other dark surfaces over the shell's RGB(17, 21, 40) remain unchanged. Products (catalog and requests) uses RGB(26, 31, 58), Daily Log uses RGB(37, 43, 74) and Home uses RGB(18, 22, 40).

## Round 1

These earlier checks cover `a4d452aab9c71696ee2c6f4fbee6cf9ff4df10bc`.

## References and owner decisions

[POS A approval in #51](https://github.com/ASalloum1/Damascene-Art/issues/51) covers the [archived page](../../design-references/approved/pos/frontend/store-manager-dashboard/src/pages/PosPrototypePage.jsx) and [styles](../../design-references/approved/pos/frontend/store-manager-dashboard/src/pages/PosPrototypePage.module.css) at `56f677bd`. The [#160 port](160.md) also uses R-PH at `615793d2`. Its [integration header](https://github.com/ASalloum1/Damascene-Art/blob/615793d27baa313a47f0e502fdaa0fb82d63222e/frontend/store-manager-dashboard/src/pages/ProductsManagementIntegrationPrototype.jsx#L1031-L1037) supplies the back action. Its [POS header](https://github.com/ASalloum1/Damascene-Art/blob/615793d27baa313a47f0e502fdaa0fb82d63222e/frontend/store-manager-dashboard/src/pages/PosPrototypePage.jsx#L780-L806) supplies the branch context.

The owner's 2026-12-14 notes at about 23:40 supersede those two approved elements for this page. The five requested changes are recorded below.

| Element | Owner's words | Implementation |
| --- | --- | --- |
| Returns | «هاد الزر كتير مكانه غريب وغلط» | Moved the existing action from below the grid to the row beside phone pairing. It still opens Returns & Damaged Goods. |
| Branch badge | «هاد ماله داعي برايي حط زر الارجاعات بداله» | Removed the approved store badge. Pairing still receives the store name. |
| Back to Products | «كمان هاد ماله داعي شيله» | Removed the approved header action. Products remains available in the main menu. |
| Cart line | «ماني حابب شكلن هيك… انت لاقي ترتيب منطقي للقسم… وزبطه» | Chose option A. Each line total sits opposite its product name so the cashier can scan totals along one edge. The quantity stepper and delete button sit apart below. Unit price and QR code stay with the name. The owner will review this choice by eye. |
| Apply coupon | «كبر زر الكوبون ليصير متناسق مع ال text box يلي جنبه» and «باين شكله فاهي زبطلي الوانه» | The POS ticket stretches the button to the input height and uses contrasting theme colors. The shared scanner panel keeps its existing styles. |

## Rendering checks

The capture stack used its own seeded SQLite database. Two stocked products received long Arabic and English names through the admin API for this check only. The branch manager added them through the POS catalog. The captures show the actual session and server draft, including the seeded product images. The owner preview uses a separate fresh database.

| Screen | Evidence |
| --- | --- |
| Arabic light, 1440 × 900 | [Two invoice lines](pos-polish/a4d452aa/ar-light-1440.png) and [coupon row cropped from the same frame](pos-polish/a4d452aa/ar-light-coupon.png) |
| English dark, 1440 × 900 | [Two invoice lines](pos-polish/a4d452aa/en-dark-1440.png) |
| Arabic light, 390 × 844 | [Header and summary](pos-polish/a4d452aa/ar-light-390-header.png) and [expanded editor](pos-polish/a4d452aa/ar-light-390-cart.png) |
| English dark, 390 × 844 | [Expanded editor](pos-polish/a4d452aa/en-dark-390-cart.png) |

Both names wrapped at both widths. The totals aligned with the first line of each name, and the document and both cart rows had zero horizontal overflow. Each editable row retained three labeled buttons. The coupon input and button measured 40 px high in all four cases. Computed foreground and background colors gave 16.14:1 contrast in light mode and 13.09:1 in dark mode, with 13.79:1 and 9.51:1 respectively on desktop hover. Tabbing from the field showed a 2 px outline around Apply in both themes.

These are implementation captures only. Independent comparison against the approved prototype, owner acceptance of the cart layout, Arabic dark, English light, additional widths and physical devices remain unverified.

## Web Interface Guidelines review

The changed layout preserves the accessible quantity and removal names and uses logical sizing, tabular totals and a visible coupon focus state. Existing findings outside the requested visual changes remain open.

- `PosSalesPage.jsx:674` uses the dashboard's button-based navigation for Returns, so it lacks native link actions such as opening in a new tab.
- `PosSalesPage.jsx:651` removes the line immediately without confirmation or undo. The quantity and removal controls at `PosSalesPage.module.css:256` have no distinct hover style.
- `PosCouponPanel.jsx:55` lacks a field name and explicit spellcheck suppression for a code. The shared panel at line 65 disables Apply during submission without a progress indicator.
- `PosSalesPage.jsx:52` uses a fixed-size photo wrapper but no intrinsic image dimensions.

## Checks

- Dashboard `npm ci`, `npm run verify:zxing-patch`, Vite version check (`8.0.16`), `npm run lint`, `npm run build` and `node --test frontend/tests/western-digits.test.mjs` passed. ESLint reported one unrelated effect cleanup warning at `MarketingScenePage.jsx:344`. Vite warned about chunks over 500 kB. The locked installs reported 9 dependency advisories in the dashboard, 8 in the storefront and 10 in Admin, including one critical in each app. Dependency changes were outside this batch.
- Only the two mobile navigation steps in `tests/pairing-conformance.e2e.ts` changed. They now use Open menu → Products. The destination, QR expiry, pairing and readiness assertions are unchanged. Existing returns tests locate the action by name. No new assertions or convention tests were added.
- From the dashboard, `~/.local/share/damascene-art/e2e-slot.sh timeout 45m npm run test:e2e:ci` passed 112/112 business tests and 33 setup executions in 40 isolated groups. All reports identify `a4d452aa`. Every selected test had one attempt. The outer terminal received SIGTERM while the original timeout process retained the slot. The runner finished and wrote passing coverage at `frontend/store-manager-dashboard/.e2e/ci-isolated/33684f01-6a7f-43a7-9215-0694c58aa0c0/coverage.json` locally. Its fresh per-group databases were under `~/.cache/damascene-art/spec157/tmp/pos/` via `TMPDIR`. Strict replay, 0 retries, 0 agent steps, 0 model calls, 0 tokens and no reported cache hits. The deterministic checks cover navigation and invoice behavior. There was no live model judgment or deliberate failing run of the adapted navigation steps.
- The added-line scan below returned 0 matches.

```sh
git diff -U0 9fdb65a3..HEAD -- . ':!**/tests/**' ':!**/.e2e/**' ':!docs/**' ':!**/seeders/**' ':!*.md' | grep -E '^\+[^+]' | grep -Ei 'mock|sample|stub|fake|dummy|demo|lorem|placeholder[ _-]*(data|image|product)'
```

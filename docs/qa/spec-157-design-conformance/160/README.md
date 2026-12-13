# #160 design captures

Scripts that capture reference | app pairs for [the #160 results](../160.md). Pairs land in `comparison/` as JPEGs, with the reference on the left and the app on the right.

## Run

1. Serve each prototype from its pinned commit, in a temporary folder outside the repository:

   ```bash
   dir=$(mktemp -d "$HOME/.cache/damascene-art/spec157/tmp/160/ref-XXXXXX"); git archive e13c4f184587652ba71b35b00580b459779e4214 frontend/store-manager-dashboard | tar -x -C "$dir"
   cd "$dir/frontend/store-manager-dashboard" && npm ci --ignore-scripts && npx vite --configLoader runner --host 127.0.0.1 --port 47160 --strictPort
   ```

   Do the same for `R-PH` (`615793d27baa313a47f0e502fdaa0fb82d63222e`) on port 47161. Other ports go in `C160_PROTO_IMG` and `C160_PROTO_PH`.
2. Run the follow-up script in the store dashboard's `tests/` folder. Choose a fresh database and preserve the local script copy outside the checkout afterwards. Use an unused output name on each run.

   ```bash
   cd frontend/store-manager-dashboard
   dir=$(mktemp -d "$HOME/.cache/damascene-art/spec157/tmp/160/capture-XXXXXX")
   run=.e2e/runs/$(basename "$dir")
   cp -n ../../docs/qa/spec-157-design-conformance/160/capture-fixes.e2e.ts tests/zz-160-fixes.e2e.ts
   E2E_DATABASE_PATH="$dir/test.sqlite" ~/.local/share/damascene-art/e2e-slot.sh timeout 45m \
     npx e2e run tests/zz-160-fixes.e2e.ts --retries 0 --strict-cache --exclude-tag live-model --output "$run"
   mv -n tests/zz-160-fixes.e2e.ts "$dir/"
   python3 -I ../../docs/qa/spec-157-design-conformance/160/compose.py "$run"
   ```

   The original batch used `capture-store.e2e.ts` in the store dashboard and `capture-admin.e2e.ts` in Admin. Those images predate the review fixes.

## What each side shows

| Pair prefix | Reference | App |
| --- | --- | --- |
| `fix-menu-*` | R-IMG branch row actions | Branch catalog in Arabic dark |
| `fix-pos-*`, `fix-expired-*` | R-PH at desktop and phone width, simulated expiry | Branch POS, an expired non-redeemable stand-in QR for the screenshot only |
| `fix-coupon-*` | R-PH invoice with REL20 | Branch invoice with the public WELCOME10 seed, no sale confirmed |
| `fix-unpaired-*`, `fix-not-ready-*` | R-PH standalone phone before pairing and after leaving the POS | Real phone route, seeded grant, synthetic camera and a rejected scan via the real API |
| `branch-*`, `online-*`, `admin-*` | `R-IMG` `?prototype=product-management&section=products`, role `branch`, `online` or `stores` | `/store/products` (store-manager and online-manager sessions), `/admin/products` |
| `*-table`, `*-grid` | First page of the catalog | First page, seeded data |
| `*-single` | First row's «طباعة ملصقات QR» | Mosaic Mirror's «طباعة ملصقات QR» |
| `*-batch` | The prototype's two preselected products | Mosaic Mirror and Wooden Box |
| `*-details` | The first product | Copper Tray (two photos) |
| `*-phone` | 390×844, Arabic light | Same |
| `pos-*-laptop`, `pos-*-pair` | `R-PH` `?prototype=qr-phone-pairing` and its pair window | `/store/pos` and «ربط الهاتف كقارئ» |
| `phone-*-unpaired` | `R-PH` `?prototype=qr-phone-scanner` | `/store/phone-scanner` without a pairing |

The prototypes' role, language and theme switches, the R-PH preview bar and their stand-in data are prototype-only. Comparisons are at concept level.

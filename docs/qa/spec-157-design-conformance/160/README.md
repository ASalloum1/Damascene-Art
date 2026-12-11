# #160 design captures

Scripts that capture reference | app pairs for [the #160 results](../160.md). Pairs land in `comparison/` as JPEGs, with the reference on the left and the app on the right.

## Run

1. Serve each prototype from its pinned commit, in a temporary folder outside the repository:

   ```bash
   dir=$(mktemp -d); git archive e13c4f184587652ba71b35b00580b459779e4214 frontend/store-manager-dashboard | tar -x -C "$dir"
   cd "$dir/frontend/store-manager-dashboard" && npm ci --ignore-scripts && npx vite --configLoader runner --host 127.0.0.1 --port 47160 --strictPort
   ```

   Do the same for `R-PH` (`615793d27baa313a47f0e502fdaa0fb82d63222e`) on port 47161. Other ports go in `C160_PROTO_IMG` and `C160_PROTO_PH`.
2. Copy each script into its app's `tests/` folder, run it on a fresh database, then delete the copy (only `tests/**/*.e2e.ts` files run). For example, from `frontend/store-manager-dashboard`:

   ```bash
   cp ../../docs/qa/spec-157-design-conformance/160/capture-store.e2e.ts tests/zz-c160-capture.e2e.ts
   E2E_DATABASE_PATH=$(mktemp -u).sqlite flock ~/.cache/damascene-art/e2e.lock timeout 45m \
     npm exec -- e2e run tests/staff-sessions.setup.e2e.ts tests/zz-c160-capture.e2e.ts --retries 0 --output .e2e/runs/c160-capture
   rm tests/zz-c160-capture.e2e.ts
   ```

   For the Admin panel, use `capture-admin.e2e.ts` from `frontend/Admin-panel`.
3. Compose the pairs: `python3 -I compose.py <app>/.e2e/runs/c160-capture`.

## What each side shows

| Pair prefix | Reference | App |
| --- | --- | --- |
| `branch-*`, `online-*`, `admin-*` | `R-IMG` `?prototype=product-management&section=products`, role `branch`, `online` or `stores` | `/store/products` (store-manager and online-manager sessions), `/admin/products` |
| `*-table`, `*-grid` | First page of the catalog | First page, seeded data |
| `*-single` | First row's «طباعة ملصقات QR» | Mosaic Mirror's «طباعة ملصقات QR» |
| `*-batch` | The prototype's two preselected products | Mosaic Mirror and Wooden Box |
| `*-details` | The first product | Copper Tray (two photos) |
| `*-phone` | 390×844, Arabic light | Same |
| `pos-*-laptop`, `pos-*-pair` | `R-PH` `?prototype=qr-phone-pairing` and its pair window | `/store/pos` and «ربط الهاتف كقارئ» |
| `phone-*-unpaired` | `R-PH` `?prototype=qr-phone-scanner` | `/store/phone-scanner` without a pairing |

The prototypes' role, language and theme switches, the R-PH preview bar and their stand-in data are prototype-only. Comparisons are at concept level.

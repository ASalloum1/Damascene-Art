# Native select lists

The owner approved all 3 app previews on 2026-12-14. The reference is the staff
login picker in `frontend/shared/staffLogin/customSelect.css` and
`frontend/shared/staffLogin/StaffLoginPrimitives.jsx` at `399e3160`.
These checks use `19baaa0f` with Vite 8.0.16 and the existing app themes.

## Open lists

The desktop captures use a 1536 × 960 viewport. With the browser picker open,
the measured row height was 36 px, padding was 4 px and the chevron was rotated
225 degrees. The checked option used the dark gold token on light surfaces and
the light gold token on dark surfaces.

| Page and selection | Direction | Picker width | Corner radius |
| --- | --- | --- | --- |
| [Customer shop, newest first, light](comparison/19baaa0f/customer-ar-light.png) | Arabic RTL | 199.75 px | 10 px |
| [Admin transfer, source location, dark](comparison/19baaa0f/admin-ar-dark.png) | Arabic RTL | 326 px | 8 px |
| [Branch transfer, destination, light](comparison/19baaa0f/branch-en-light.png) | English LTR | 326 px | 10 px |

These are captures and browser measurements. The owner reviewed the previews.
There was no additional independent side-by-side image review of these files.

## Interaction checks

- On the products transfer tab in Admin, changing the source and destination
  with the keyboard closed each picker and left the dialog open in Arabic light
  and dark. Changing the source removed it from the destination choices.
- Branch and online managers had a fixed, disabled source. Selecting the
  warehouse as destination worked in English light and Arabic dark for both
  roles. At 390 × 844 the online manager's picker measured 326 px across, with
  36 px rows in both directions. The phone capture returned no file.
- In Firefox 156, the browser reported no support for `appearance: base-select`.
  The controls retained `appearance: auto`. Checks covered storefront sorting
  and keyboard navigation, staff sign-in preferences, online transfers, the
  reports filter, expense category in form data, settlement branch and support
  customer selection. No support message was sent during the manual check.
- For online orders, a branch shortage initially had no alternative source.
  Using the isolated stack, Admin added a batch and sent one unit to the online
  store. After receipt, choosing that store enabled the replacement action in
  Firefox and in the 390 px Chromium view. The order was left unmodified by
  the replacement action.
- Playwright WebKit was unavailable. Safari, physical phone behavior and
  combinations outside the checks above remain unverified.

## Verification results

The 3 app lint runs, shared lint, 3 scratch builds and the Western digit test
passed. The lint runs reported 24 warnings in unchanged files. Both staff
builds warned about chunk size.

All E2E commands used the shared slot script, fresh database paths, strict
cache and zero retries. The customer and Admin selections excluded the
`live-model` tag. The table counts setup separately.

| Suite | Business cases | Setup | Elapsed time in slot |
| --- | --- | --- | --- |
| Customer | 151 passed, 1 failed | 1 passed | 1110.52 s |
| Admin, initial command | 115 confirmed passes, 4 without a final result | 1 passed | About 1055 s before SIGTERM |
| Admin, cases that had not started | 18 passed | 1 passed | 130.87 s |
| Manager, 40 isolated groups | 110 passed, 1 failed, 0 missing | 33 passed | 1723.78 s |
| Manager, standalone login | 3 passed | 0 | 58.43 s |

The customer report recorded 1 replay of a shop action. All completed reports
recorded 0 model calls and 0 model tokens. The interrupted Admin command has
no final usage report. No live model judgment was verified.

- Customer [support](../../../frontend/customer-guest/tests/customer-support.e2e.ts)
  timed out at line 233 waiting 30 s for the second staff login page to load.
  The trace shows 10 successful language and appearance selections before
  that point. The cause of the delayed load remains unknown.
- Admin [stock transfers](../../../frontend/Admin-panel/tests/stock-transfers.e2e.ts)
  passed 4 of 4. The runner later exited with status 143 during the fourth
  treasury corrections case. Its first 3 cases produced artifacts, but the
  file had no final result. All 4 remain unverified. Only the remaining
  unstarted cases ran in the second command.
- Manager [stock transfers](../../../frontend/store-manager-dashboard/tests/stock-transfers.e2e.ts)
  passed 3 of 4. Line 227 checks the product button above the location fields
  after opening a transfer from inventory. In a separate 390 × 844 diagnostic,
  the name and code had an 11 px gap with Tajawal. Forcing the configured
  Noto Sans Arabic fallback reproduced a 4 px overlap of their bounding boxes.
  Both measurements were identical with the picker rules enabled and removed.
  A temporary `line-height: normal` on the two product text rows yielded gaps
  of 7 px and 4 px respectively. The failed run did not record its rendered
  font. No product button or test changes were made.

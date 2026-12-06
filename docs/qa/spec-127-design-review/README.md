# Spec 127 repair: approved-design review

These paired captures document the repaired navigation composition, daily stock log, online coupons and customer 404. Reference is on the left; application is on the right. Product catalog contents and business operations owned by other specs are outside this review.

## References and scenarios

| Area | Approved reference | Application capture | Viewport and state | Pair |
| --- | --- | --- | --- | --- |
| Manager home | [Design B approval](https://github.com/ASalloum1/Damascene-Art/issues/87#issuecomment-7205609739), prototype [`fd5a5ef1`](https://github.com/ASalloum1/Damascene-Art/commit/fd5a5ef1d6d8c72771dbbe1fc0c1ba9aa26572fa) | `d5faf2b27e5ea6817bcdd9d8ab854832f17237b1` | Branch manager home, English/dark, 390×844, closed sidebar | [Pair](manager-home-mobile.png) |
| Daily stock log | [Archived BranchDayPrototype](../../design-references/approved/integration-inventory-scenes/frontend/store-manager-dashboard/src/pages/BranchInventoryPrototype.jsx), plus [sidebar relocation](https://github.com/ASalloum1/Damascene-Art/issues/59#issuecomment-7133833478) | `d5faf2b27e5ea6817bcdd9d8ab854832f17237b1` | Arabic/light, 1280×720, completed incoming/outgoing movements | [Pair](daily-log-desktop.png) |
| Online coupons | Existing Admin `CouponsManagement.jsx` and its CSS/house components (fallback where no separate approved prototype exists) | `ffaa533dd55b83c0366032f037f25b85c4fddd34` | Arabic/light, 1280×720, populated table | [Pair](coupon-table.png) |
| Customer 404 | Original `NotFoundPage.jsx`/CSS at `8e540c16254767ec98f7e60a687da67ad82dc626` | `ffaa533dd55b83c0366032f037f25b85c4fddd34` | Arabic/light, 390×844, original composition and one action row | [Pair](404-mobile.png) |
| Admin treasury audit | Design B `fd5a5ef1` | `d5faf2b27e5ea6817bcdd9d8ab854832f17237b1` | English/dark, 390×844, settled centered popup | [Pair](admin-audit-mobile.png) |

Navigation authority is the [final role matrix in #59](https://github.com/ASalloum1/Damascene-Art/issues/59#issuecomment-7134998564). The branch/online/admin product groups contain 4/5/4 tabs, and reports contain 3 tabs. Existing business pages remain embedded; their catalog implementation is not certified here.

## Result and adaptations

- Repaired: obstructing English mobile sidebar, detached daily-log layout, duplicate product/report navigation, coupon page's inline form/actions, and 404 card/copy/spacing drift. Language regressions identified by the focused Spec review were also repaired.
- Retained approved adaptations: online cash comes from recorded treasury movements while online sales remain separate; API records, site counts, amounts and dates differ from prototype examples. The 404 uses Western digits, and its live storefront header/footer explain its offset from the isolated reference. Coupon fields reflect the available API and role capabilities while retaining the existing table/modal pattern.
- The referenced application UI files are unchanged by the subsequent merge of `origin/sandbox` at `5711a0565854066c16e7fed05dfc897856decec6`; that merge brought agent documentation and Graphify launcher updates only. No UI conflict resolution changed the reviewed flows.

This is a scoped structural/interaction review, not a pixel-perfect claim. Some references have no exact English/dark variant; those adaptations were checked against the approved composition, existing tokens and language/direction requirements. The daily reference fixture uses current shared dependencies where supporting CSS was not archived. External font readiness was sometimes incomplete, so exact font rendering is not certified.

## Verification

- Focused manager E2E: 10/10 passed, including reports, navigation, daily-log columns/totals, coupon mutations/empty state, and settled mobile drawer open/close for both roles.
- Focused Admin E2E: 7/7 passed, including report filters/history and English record-type selection.
- After the last visual adjustments: coupon lifecycle and setup 2/2, customer 404 1/1; final capture runs manager 2/2, Admin 2/2, mobile 404 reference 1/1 and application 1/1.
- Both staff apps and the customer app passed their affected lint/build checks. Four Node test files passed. E2E used fresh SQLite databases, strict replay and no retries; the reported live model calls/tokens were zero. Existing lint warnings remain.
- Standards and Spec reviews were independent Astra medium passes over the repair diff; actionable findings were fixed by the parent. Visual review and re-check used Terra medium; the parent Sol agent completed the remaining paired captures and final repairs. This record does not claim another independent review of the final corrections.

Screenshots and deterministic local results were checked before publication. Remote CI on the PR remains the integration check; it is not represented as already passing in this record.

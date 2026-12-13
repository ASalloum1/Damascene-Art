# 0016. Fence paired-phone scans through a server-owned POS draft

- **Status:** Accepted for #109

## Context

Phone scanners must survive ordinary desktop logout, but a scan may only change an actively editable branch POS. A browser-only cart cannot atomically distinguish an accepted scan from a lost acknowledgment after a crash or network interruption. A shared branch channel alone also cannot prevent a second tab or a revoked session from applying an old event.

## Decision

The branch has one server-owned quantity draft and one receiving desktop lease. A lease is bound to the authenticated staff session and a browser-tab identifier, expires without renewal, and carries a fencing generation. Review, receipt, release, takeover, and loss of realtime readiness prevent old scan requests from being applied. Desktop quantity changes use revision checks; sale confirmation uses the frozen draft quantities and separately supplied price overrides. A draft does not reserve inventory; the existing sale transaction remains responsible for stock validation.

Phone pairing secrets are stored as hashes, expire after 120 seconds, and are consumed with the branch's five-device admission check under the branch lock. A seven-day Sanctum personal-access token is limited to `pos:scan` and is accepted only by the dedicated phone endpoints. Password or other credential revocation removes those tokens, while ordinary desktop logout does not. The phone keeps this dedicated device credential in its browser for the approved reconnect behavior; customer and staff session credentials remain scoped HttpOnly cookies under ADR 0014.

A phone submits an idempotency key and product code. The server admits it only with a live staff grant and ready lease, then sends a grant-scoped Reverb notification to the receiving desktop. The desktop acknowledges through the authenticated API; that transaction checks the lease, generation, device, deadline and stock before changing the draft. The phone polls only its own result, which excludes prices and financial data. A timed-out request is never replayed automatically. A heartbeat is evidence of recent readiness, not proof of instantaneous physical presence; an acknowledgment is required before reporting an addition.

### Phone identification and feedback (#160, owner decisions Q63–Q65, 2026-12-13)

The connected badge counts paired phones with a recent heartbeat. Counting every valid pairing would include phones left offline for days. Keep an automatically reported model or device family alongside the manager's editable label so renaming a phone preserves the identification visible to the branch. Store only this short description with the pairing. It is an untrusted display hint and grants no access. Avoid persisting the full user agent or inferring a specific model when the browser withholds it.

A scan rejected for lack of readiness returns the reason from the locked draft and current desktop grant. The phone can explain whether to open the POS, sign in, finish review, start a new sale or wait for reconnection. A heartbeat alone could describe an earlier state. Keep sale details and grant identifiers out of that response.

### Invoice coupon codes (#160, Q66, 2026-12-13)

The owner authorized coupon entry on the paired scanner. The dedicated phone grant can submit or clear a public code on the same editable draft as the laptop. Require the current branch, active phone, live desktop grant, lease generation and revision. A stale phone must not change a reviewed or subsequent invoice. The heartbeat shares the active code and version when ready. The phone receives no prices, discount values or confirmation rights. Applying a local-only discount on the phone would let the two devices disagree. The server owns the shared draft and [the sale transaction](0007-signed-treasury-movements.md) redeems the code.

## Alternatives

- **Browser-only cart and acknowledgment:** smaller, but a crash between the cart change and acknowledgment leaves the outcome ambiguous and cannot recover the accepted quantity reliably.
- **Static branch channel:** simpler subscriptions, but cannot isolate a revoked staff grant or prevent multiple tabs from applying the same event.
- **Server draft with polling only:** avoids realtime infrastructure but does not meet the approved Reverb interaction.

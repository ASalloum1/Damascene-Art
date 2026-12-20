# 0047. Assign branch managers consistently from Users and Stores

Accepted on 2026-12-20 for [#329, Admin users and stores](https://github.com/ASalloum1/Damascene-Art/issues/329) and [#335, branch assignment](https://github.com/ASalloum1/Damascene-Art/issues/335).

## Context

The Stores Manager can assign a manager from either a user account or a branch card. Both views must show the same assignment after a transfer or a role change. A manager profile alone cannot establish eligibility because the Online manager also has one and a profile can survive a role change.

## Decision

- The user form sets `store_id` only for a physical branch and a user with the `store-manager` role. On edit, omitting it keeps the assignment and sending `null` («بدون متجر») releases it. The branch form takes the manager profile's ID as `manager_id` and checks the account's current role.
- A disabled store manager can still be assigned. The picker marks the account as disabled and warns that sign-in requires enabling it. Saving the assignment leaves the account status unchanged.
- Each branch has at most one manager, and a manager can run at most one branch. Assigning a manager to another branch frees the previous one. Replacing a branch's manager leaves the outgoing manager without that branch.
- Changing away from the store manager role releases the branch. A move to Online manager requires a separate unlink first, under [ADR 0006](0006-location-stock-and-online-manager.md). While the link exists the change fails with «أزِل ربط المدير بالفرع أولاً ثم غيّر دوره» and preserves the assignment.
- Only one Online manager can hold the Online store assignment. The Stores Manager must remove the current assignment first. A second assignment fails on the role field and names the current manager when the loaded user list includes them. Otherwise it keeps the generic refusal.
- The Online store and central warehouse are system locations. The single-branch read, update and status routes return 404 for either ID.

## Alternatives considered

- **Hide disabled managers.** This would prevent an assignment before sign-in is enabled and conceal an existing manager when editing a branch.
- **Swap Online managers in one action.** A role change would also displace another account without an explicit decision to remove its assignment.
- **Return 403 for system locations.** That would suggest that different permissions could open these locations as branches. Neither belongs to the branch collection.

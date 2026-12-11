// PROTOTYPE ONLY (#265). One shape for the three settlement payloads:
//   branch manager  GET store/settlements   → { branch, summary, settlements }
//   online manager  GET online/settlements  → { branches, settlements }
//   admin           GET admin/branch-settlements → { branches, settlements }
// Every balance comes from the API (BranchSettlementService); nothing is recomputed
// except sums across branches for the cycle strip, in cents.
import { toCents } from './reportFormat.js';

export const EMPTY_SETTLEMENTS = { branch: null, summary: null, branches: [], settlements: [] };

export const STATUS_ORDER = ['in_transit', 'shortage', 'received', 'resolved'];

function balances(source) {
  return {
    accrued: toCents(source?.accrued_amount) ?? 0,
    received: toCents(source?.received_amount) ?? 0,
    receivable: toCents(source?.receivable_amount) ?? 0,
    inTransit: toCents(source?.in_transit_amount) ?? 0,
    shortage: toCents(source?.shortage_amount) ?? 0,
    available: toCents(source?.available_amount) ?? 0,
  };
}

export function deriveReceivables(data, role) {
  const settlements = [...(data?.settlements ?? [])].sort((a, b) => String(b.sent_at).localeCompare(String(a.sent_at)));
  const rawBranches = role === 'branch'
    ? (data?.branch ? [{ ...data.branch, ...data.summary }] : [])
    : (data?.branches ?? []);
  const branches = rawBranches.map((branch) => {
    const own = settlements.filter((settlement) => role === 'branch' || settlement.branch?.id === branch.id);
    return {
      id: branch.id,
      name: branch.name,
      raw: branch,
      ...balances(branch),
      settlements: own,
      open: own.filter((settlement) => settlement.status === 'in_transit' || settlement.status === 'shortage'),
    };
  });
  const totals = branches.reduce((sum, branch) => {
    for (const key of ['accrued', 'received', 'receivable', 'inTransit', 'shortage', 'available']) sum[key] += branch[key];
    return sum;
  }, { accrued: 0, received: 0, receivable: 0, inTransit: 0, shortage: 0, available: 0 });
  const released = settlements.reduce((sum, settlement) => sum + (toCents(settlement.released_amount) ?? 0), 0);
  return {
    branches,
    settlements,
    totals: { ...totals, released },
    byStatus: Object.fromEntries(STATUS_ORDER.map((status) => [status, settlements.filter((settlement) => settlement.status === status)])),
    shortages: settlements.filter((settlement) => settlement.status === 'shortage'),
  };
}

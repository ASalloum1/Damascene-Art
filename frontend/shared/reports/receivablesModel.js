import { toCents } from './reportFormat.js';

export const STATUS = {
  in_transit: { ar: 'بالطريق', en: 'In transit' },
  shortage: { ar: 'نقص قيد المتابعة', en: 'Shortfall open' },
  received: { ar: 'وصلت كاملة', en: 'Received in full' },
  resolved: { ar: 'حُسم النقص', en: 'Shortfall released' },
};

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
  const branches = rawBranches.map((branch) => ({ id: branch.id, name: branch.name, raw: branch, ...balances(branch) }));
  const totals = branches.reduce((sum, branch) => {
    for (const key of ['accrued', 'received', 'receivable', 'inTransit', 'shortage', 'available']) sum[key] += branch[key];
    return sum;
  }, { accrued: 0, received: 0, receivable: 0, inTransit: 0, shortage: 0, available: 0 });
  return {
    branches,
    settlements,
    totals,
    byStatus: Object.fromEntries(STATUS_ORDER.map((status) => [status, settlements.filter((settlement) => settlement.status === status)])),
  };
}

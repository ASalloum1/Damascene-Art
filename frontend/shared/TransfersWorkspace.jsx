// The transfers tab of both staff apps: the list, the opened transfer, and every step with its message. A page brings the
// data of its role, says who is looking, and draws its own window for a new transfer.
import { useEffect, useState } from 'react';
import { focusWasLost } from './focusWasLost.js';
import { cancellationMessage, transferFailure, transferSuccess } from './transferFeedback.js';
import TransferList from './TransferList.jsx';
import { transferFilters, transferList } from './transferModel.mjs';
import TransferPanel from './TransferPanel.jsx';
import ConfirmModal from './ui/ConfirmModal.jsx';
import useFinishedTransfers from './useFinishedTransfers.js';
import './approvedRestockTheme.css';
import t from './stockTransfers.module.css';

const newKey = () => window.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(16).slice(2)}`;

/**
 * @param {string} name — of the page, for the log
 * @param {{ transfers, finished_count, balances, locations, current_location } | null} data — `transfers` are the ones that still go on
 * @param {function} loadFinished — see `useFinishedTransfers`
 * @param {{ admin: true } | { placeId: number }} viewer
 * @param {function} perform — `(transferId, action, { quantity, reason, idempotency_key })`, answers with `{ transfer }`
 * @param {React.ReactNode} children — the window for a new transfer
 */
export default function TransfersWorkspace({
  name, headingId, english, data, loadFinished, error, refresh, viewer, online, perform, showToast, navigationOptions, onFilterChange, imageFor, onCreate, canCreate, children, notice,
}) {
  const tx = (ar, en) => (english ? en : ar);
  const admin = Boolean(viewer.admin);
  const [busy, setBusy] = useState(null); // { id, action }
  const [cancelling, setCancelling] = useState(null);
  const filters = transferFilters(navigationOptions);
  // The address names the opened transfer, so Back closes it and the work list of the home links to it.
  const openId = navigationOptions.transferId ?? null;
  const finished = useFinishedTransfers(loadFinished, { q: filters.q, stock: data, openId });
  const { opened } = finished;
  const list = transferList(data?.transfers ?? [], { rows: finished.rows, count: data?.finished_count ?? 0 }, viewer, filters);
  const open = (transfer) => onFilterChange({ transfer: transfer?.id, transferId: undefined });

  // A step takes its own button away; the transfer it belongs to keeps the focus.
  const [acted, setActed] = useState(null);
  useEffect(() => {
    if (acted && !busy && focusWasLost() && !document.querySelector('[role="dialog"]')) document.querySelector(`[data-transfer="${acted}"]`)?.focus();
  }, [acted, busy, data]);

  async function step(transfer, action, fields = {}) {
    setBusy({ id: transfer.id, action });
    try {
      const result = await perform(transfer.id, action, { ...fields, idempotency_key: newKey() });
      showToast({ type: 'success', message: transferSuccess(english, action, result?.transfer ?? transfer, fields.quantity, admin) });
      setActed(transfer.id);
      refresh();
      return true;
    } catch (failure) {
      console.error(`${name}.${action}: failed`, { transferId: transfer.id, status: failure?.status, message: failure?.message });
      // #243: a failed step is a message of its own, never a line inside the page.
      showToast({ type: 'error', message: transferFailure(failure, english, action, admin) });
      return false;
    } finally {
      setBusy(null);
    }
  }

  async function confirmCancel() {
    await step(cancelling, 'cancel');
    setCancelling(null);
  }

  return (
    <section className={t.workspace} aria-labelledby={headingId} data-approved-theme="" lang={english ? 'en' : 'ar'} dir={english ? 'ltr' : 'rtl'}>
      {notice}
      <TransferList
        headingId={headingId} english={english} online={online} viewer={viewer} list={list} finished={finished} filters={filters} onFilterChange={onFilterChange}
        openId={openId} onOpen={open}
        balances={data?.balances ?? []} locations={data?.locations ?? []} currentLocation={data?.current_location}
        loaded={Boolean(data)} error={error} onRetry={refresh} onCreate={onCreate} canCreate={canCreate} imageFor={imageFor}
      />
      {opened ? (
        <TransferPanel
          transfer={opened} list={list.listed} viewer={viewer} english={english} busy={busy?.id === opened.id ? busy.action : null} suspended={Boolean(cancelling)}
          onStep={(action, fields) => step(opened, action, fields)} onCancel={() => setCancelling(opened)} onSelect={open} onClose={() => open(null)}
        />
      ) : null}
      <ConfirmModal
        isOpen={cancelling !== null}
        onClose={() => { if (!busy) setCancelling(null); }}
        onConfirm={confirmCancel}
        title={tx('إلغاء التحويل', 'Cancel Transfer')}
        message={cancellationMessage(cancelling, english)}
        confirmLabel={tx('إلغاء التحويل', 'Cancel Transfer')}
        cancelLabel={tx('تراجع', 'Keep Transfer')}
        loading={busy?.action === 'cancel'}
      />
      {children}
    </section>
  );
}

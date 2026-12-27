import { useMemo } from 'react';
import StaffHome from '../../../shared/home/StaffHome.jsx';
import { generateIdempotencyKey } from '../../../shared/dailyWorkbenchHelpers.mjs';
import { apiErrorMessage } from '../../../shared/apiErrorMessages.mjs';
import { useAuthPreferences } from '../../../shared/authPreferencesContext.js';
import { useWorkbenchLiveRefresh } from '../../../shared/useWorkbenchLiveRefresh.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../components/ui/toastContext.js';
import { useStoreManager, useStoreResource } from '../context/StoreManagerContext.jsx';
import { resolveImageUrl } from '../utils/imageUrl.js';

export default function DashboardPage({ onNavigate = () => {} }) {
  const { user } = useAuth();
  const { showToast } = useToast();
  const { request } = useStoreManager();
  const { preferences } = useAuthPreferences();
  const { data, error, isLoading, refresh } = useStoreResource('dashboard');
  const isOnlineManager = user?.role === 'online-manager';
  const role = isOnlineManager ? 'online' : 'branch';
  const liveScopeKey = user?.id ? `${user.id}:${user.role || role}` : '';

  useWorkbenchLiveRefresh({
    enabled: Boolean(liveScopeKey),
    scopeKey: liveScopeKey,
    onRefresh: refresh,
  });

  const actions = useMemo(() => ({
    saveCashCount: (actualAmount, expectedBalance) => request('recordTreasuryCount', {
      actual_amount: String(actualAmount),
      expected_balance: String(expectedBalance),
    }),
    confirmSettlementReceipt: (settlementId, amount) => request('receiveSettlement', settlementId, {
      amount: String(amount),
      idempotency_key: generateIdempotencyKey('wb-rcpt'),
    }),
    shipTransfer: (transferId) => request('shipTransfer', transferId, generateIdempotencyKey('wb-ship')),
    receiveTransfer: (transferId, quantity) => request(
      'receiveTransfer',
      transferId,
      quantity,
      generateIdempotencyKey('wb-trecv'),
    ),
    handoffAllocation: (allocationId) => request('handoffFulfillmentTask', allocationId),
    undoHandoff: (allocationId) => request('undoFulfillmentHandoff', allocationId),
    receiveAllocation: (orderId, allocationId, quantity) => request('receiveOrderAllocation', orderId, allocationId, quantity),
    shipOrder: (orderId, price) => request('shipOrder', orderId, price),
    sendSettlement: (branchStoreId, amount) => request('sendSettlement', {
      branch_store_id: branchStoreId,
      amount: String(amount),
      idempotency_key: generateIdempotencyKey('wb-send'),
    }),
  }), [request]);

  return (
    <StaffHome
      imageUrl={resolveImageUrl}
      notify={showToast}
      role={role}
      data={data}
      isLoading={isLoading}
      error={error}
      errorMessage={error ? apiErrorMessage(error, { lang: preferences.language === 'en' ? 'en' : 'ar' }) : ''}
      preferences={preferences}
      onRefresh={refresh}
      onNavigate={onNavigate}
      actions={actions}
    />
  );
}

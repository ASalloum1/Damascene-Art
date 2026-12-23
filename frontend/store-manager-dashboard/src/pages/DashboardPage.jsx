import { useMemo } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Calculator,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  Eye,
  LayoutDashboard,
  PackageCheck,
  ReceiptText,
  Send,
  Store,
  Truck,
  Wallet,
  X,
} from 'lucide-react';
import DailyWorkbench from '../../../shared/DailyWorkbench.jsx';
import { generateIdempotencyKey } from '../../../shared/dailyWorkbenchHelpers.mjs';
import { apiErrorMessage } from '../../../shared/apiErrorMessages.mjs';
import { useAuthPreferences } from '../../../shared/authPreferencesContext.js';
import { useWorkbenchLiveRefresh } from '../../../shared/useWorkbenchLiveRefresh.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../components/ui/toastContext.js';
import { useStoreManager, useStoreResource } from '../context/StoreManagerContext.jsx';

const WORKBENCH_ICONS = {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Calculator,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  Eye,
  LayoutDashboard,
  PackageCheck,
  ReceiptText,
  Send,
  Store,
  Truck,
  Wallet,
  X,
};

export default function DashboardPage({ onNavigate = () => {}, navigationOptions = {}, onFilterChange }) {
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
    receiveAllocation: (orderId, allocationId) => request('receiveOrderAllocation', orderId, allocationId),
    shipOrder: (orderId, price) => request('shipOrder', orderId, price),
    sendSettlement: (branchStoreId, amount) => request('sendSettlement', {
      branch_store_id: branchStoreId,
      amount: String(amount),
      idempotency_key: generateIdempotencyKey('wb-send'),
    }),
  }), [request]);

  return (
    <DailyWorkbench
      icons={WORKBENCH_ICONS}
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
      taskFilter={navigationOptions.tasks}
      onTaskFilter={(tasks) => onFilterChange({ tasks })}
    />
  );
}

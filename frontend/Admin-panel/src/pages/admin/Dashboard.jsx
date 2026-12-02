import { useCallback, useEffect, useMemo, useState } from 'react';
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
  Globe,
  LayoutDashboard,
  Moon,
  PackageCheck,
  ReceiptText,
  RefreshCw,
  Send,
  Store,
  Sun,
  Truck,
  Wallet,
  X,
} from 'lucide-react';
import DailyWorkbench from '../../../../shared/DailyWorkbench.jsx';
import { generateIdempotencyKey } from '../../../../shared/dailyWorkbenchHelpers.mjs';
import { useAuthPreferences } from '../../../../shared/authPreferencesContext.js';
import { useWorkbenchLiveRefresh } from '../../../../shared/useWorkbenchLiveRefresh.js';
import { useAdmin } from '../../context/adminContext.js';
import {
  describeApiError,
  fetchDashboard,
  handoffOrderFulfillmentTask,
  receiveBranchSettlement,
  releaseBranchSettlementShortfall,
} from '../../api/adminApi.js';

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
  Globe,
  LayoutDashboard,
  Moon,
  PackageCheck,
  ReceiptText,
  RefreshCw,
  Send,
  Store,
  Sun,
  Truck,
  Wallet,
  X,
};

export default function DashboardPage({ onNavigate = () => {} }) {
  const { profile } = useAdmin();
  const { preferences, setPreference } = useAuthPreferences();
  const adminScopeKey = profile?.id ? `${profile.id}:admin` : 'admin';
  const [state, setState] = useState({ scopeKey: adminScopeKey, data: null, error: null, loading: true });
  const [revision, setRevision] = useState(0);

  const isCurrentScope = state.scopeKey === adminScopeKey;
  const data = isCurrentScope ? state.data : null;
  const error = isCurrentScope ? state.error : null;
  const loading = isCurrentScope ? state.loading : true;

  useEffect(() => {
    const controller = new AbortController();
    fetchDashboard({ signal: controller.signal })
      .then((result) => {
        if (controller.signal.aborted) return;
        setState({ scopeKey: adminScopeKey, data: result, error: null, loading: false });
      })
      .catch((loadError) => {
        if (controller.signal.aborted) return;
        console.error('AdminDashboardPage: failed to load dashboard', {
          status: loadError?.status,
          message: loadError?.message,
        });
        setState((prev) => ({
          scopeKey: adminScopeKey,
          data: prev.scopeKey === adminScopeKey ? prev.data : null,
          error: loadError,
          loading: false,
        }));
      });
    return () => controller.abort();
  }, [adminScopeKey, revision]);

  const refresh = useCallback(() => {
    setRevision((current) => current + 1);
  }, []);

  useWorkbenchLiveRefresh({
    enabled: Boolean(adminScopeKey),
    scopeKey: adminScopeKey,
    onRefresh: refresh,
  });

  const actions = useMemo(() => ({
    resolveSettlementShortfall: (settlementId, outcome, amount, reason) => {
      if (outcome === 'received_later') {
        return receiveBranchSettlement(settlementId, {
          amount: String(amount),
          idempotency_key: generateIdempotencyKey('wb-adm-rcpt'),
        });
      }
      return releaseBranchSettlementShortfall(settlementId, {
        amount: String(amount),
        reason,
        idempotency_key: generateIdempotencyKey('wb-adm-rel'),
      });
    },
    handoffWarehouseAllocation: (allocationId) => handoffOrderFulfillmentTask(allocationId),
  }), []);

  return (
    <DailyWorkbench
      icons={WORKBENCH_ICONS}
      role="admin"
      data={data}
      isLoading={loading}
      error={error}
      errorMessage={error ? describeApiError(error) : ''}
      preferences={preferences}
      setPreference={setPreference}
      onRefresh={refresh}
      onNavigate={onNavigate}
      actions={actions}
    />
  );
}

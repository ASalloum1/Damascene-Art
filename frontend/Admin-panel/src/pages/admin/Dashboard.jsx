import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownToLine,
  ArrowLeft,
  ArrowRight,
  ArrowUpFromLine,
  BarChart2,
  Calculator,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  Eye,
  Landmark,
  LayoutDashboard,
  PackageCheck,
  PlusCircle,
  ReceiptText,
  RefreshCw,
  Send,
  Store,
  Truck,
  Undo2,
  Wallet,
  X,
} from 'lucide-react';
import DailyWorkbench from '../../../../shared/DailyWorkbench.jsx';
import { apiErrorMessage } from '../../../../shared/apiErrorMessages.mjs';
import { generateIdempotencyKey } from '../../../../shared/dailyWorkbenchHelpers.mjs';
import { useAuthPreferences } from '../../../../shared/authPreferencesContext.js';
import { useWorkbenchLiveRefresh } from '../../../../shared/useWorkbenchLiveRefresh.js';
import { useAdmin } from '../../context/adminContext.js';
import {
  describeApiError,
  fetchDashboard,
  fetchManagementTreasury,
  handoffOrderFulfillmentTask,
  receiveBranchSettlement,
  releaseBranchSettlementShortfall,
} from '../../api/adminApi.js';
import { ReverseMovementDialog } from './TreasuryCorrections.jsx';
import { ManagementOperationDialog, WithdrawalDialog } from './TreasuryDialogs.jsx';
import { useAdminTreasuryTheme } from './useAdminTreasuryTheme.js';
import { reversalTarget } from './treasuryCorrectionsModel.js';

const WORKBENCH_ICONS = {
  AlertTriangle,
  ArrowDownToLine,
  ArrowLeft,
  ArrowRight,
  ArrowUpFromLine,
  BarChart2,
  Calculator,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  Eye,
  Landmark,
  LayoutDashboard,
  PackageCheck,
  PlusCircle,
  ReceiptText,
  RefreshCw,
  Send,
  Store,
  Truck,
  Undo2,
  Wallet,
  X,
};

export default function DashboardPage({ onNavigate = () => {}, navigationOptions = {}, onFilterChange }) {
  const { profile } = useAdmin();
  const { preferences } = useAuthPreferences();
  const adminScopeKey = profile?.id ? `${profile.id}:admin` : 'admin';
  const [state, setState] = useState({ scopeKey: adminScopeKey, data: null, error: null, loading: true });
  const [revision, setRevision] = useState(0);
  // Admin-only management treasury (#95 section 6): the rail card and the withdraw, spend, fund,
  // deposit and reverse dialogs the approved prototype opens from the home page.
  const [treasury, setTreasury] = useState({ scopeKey: adminScopeKey, data: null, error: null });
  const [treasuryRevision, setTreasuryRevision] = useState(0);
  const [withdrawRequest, setWithdrawRequest] = useState(null);
  const [operationRequest, setOperationRequest] = useState(null);
  const [reverseTarget, setReverseTarget] = useState(null);
  const [notice, setNotice] = useState('');
  const english = preferences.language === 'en';
  useAdminTreasuryTheme(preferences.theme);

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

  useEffect(() => {
    const controller = new AbortController();
    fetchManagementTreasury({ signal: controller.signal })
      .then((result) => {
        if (!controller.signal.aborted) setTreasury({ scopeKey: adminScopeKey, data: result, error: null });
      })
      .catch((loadError) => {
        if (controller.signal.aborted) return;
        console.error('AdminDashboardPage: failed to load the management treasury', {
          status: loadError?.status,
          message: loadError?.message,
        });
        // Keep the last good balances; without any, the card's place says why and offers a retry (#243).
        setTreasury((prev) => ({
          scopeKey: adminScopeKey,
          data: prev.scopeKey === adminScopeKey ? prev.data : null,
          error: loadError,
        }));
      });
    return () => controller.abort();
  }, [adminScopeKey, revision, treasuryRevision]);

  const refresh = useCallback(() => {
    setRevision((current) => current + 1);
  }, []);

  const treasuryData = treasury.scopeKey === adminScopeKey ? treasury.data : null;
  const treasuryError = treasury.scopeKey === adminScopeKey ? treasury.error : null;
  const treasurySites = treasuryData?.sites;
  const managementBalance = treasuryData?.management?.balance ?? '0.00';
  const setTreasuryData = useCallback((next) => setTreasury({ scopeKey: adminScopeKey, data: next, error: null }), [adminScopeKey]);
  const retryTreasury = useCallback(() => setTreasuryRevision((current) => current + 1), []);

  const treasuryActions = useMemo(() => {
    if (!treasurySites?.length || !treasuryData.management) return null;
    const siteFor = (storeId) => treasurySites.find((site) => site.store.id === storeId) ?? null;
    return {
      withdrawSite: (storeId) => {
        const site = storeId === null ? null : siteFor(storeId);
        // A missing row target must never fall back to another store's cash.
        if (storeId !== null && !site) {
          setNotice(english ? 'This store is no longer available.' : 'لم يعد هذا المتجر متاحاً.');
          return;
        }
        setNotice('');
        setWithdrawRequest({ id: Date.now(), site });
      },
      openOperation: (type) => {
        setNotice('');
        setOperationRequest({ id: Date.now(), type, site: null });
      },
      openLedger: () => onNavigate('treasury-management', { tab: 'ledger' }),
      reverseMovement: (movement, site) => {
        setNotice('');
        setReverseTarget(reversalTarget({ ...movement, store: { id: site.store_id, name: site.store_name } }, 'store'));
      },
    };
  }, [treasurySites, treasuryData, onNavigate, english]);

  const posted = useCallback((message) => {
    setNotice(message);
    refresh();
  }, [refresh]);

  const reloadTreasury = useCallback(async () => {
    try {
      setTreasuryData(await fetchManagementTreasury());
    } catch (loadError) {
      console.error('AdminDashboardPage.reloadTreasury: failed to refresh balances', { status: loadError?.status, message: loadError?.message });
    }
  }, [setTreasuryData]);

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
    <>
      <DailyWorkbench
        icons={WORKBENCH_ICONS}
        role="admin"
        data={data}
        isLoading={loading}
        error={error}
        errorMessage={error ? describeApiError(error, undefined, preferences.language) : ''}
        preferences={preferences}
        onRefresh={refresh}
        onNavigate={onNavigate}
        actions={actions}
        managementTreasury={treasuryData?.management ?? null}
        managementTreasuryError={treasuryError && !treasuryData ? apiErrorMessage(treasuryError, { lang: english ? 'en' : 'ar' }) : ''}
        onRetryManagementTreasury={retryTreasury}
        treasuryActions={treasuryActions}
        notice={notice}
        onDismissNotice={() => setNotice('')}
        taskFilter={navigationOptions.tasks}
        onTaskFilter={(tasks) => onFilterChange({ tasks })}
      />
      {treasurySites ? (
        <>
          <WithdrawalDialog
            key={withdrawRequest ? `withdraw-${withdrawRequest.id}` : 'withdraw-closed'}
            request={withdrawRequest}
            sites={treasurySites}
            managementBalance={managementBalance}
            english={english}
            theme={preferences.theme}
            onClose={() => setWithdrawRequest(null)}
            onPosted={(message) => { setWithdrawRequest(null); posted(message); }}
            onDataRefreshed={setTreasuryData}
          />
          <ManagementOperationDialog
            key={operationRequest ? `operation-${operationRequest.id}` : 'operation-closed'}
            request={operationRequest}
            sites={treasurySites}
            managementBalance={managementBalance}
            english={english}
            theme={preferences.theme}
            onClose={() => setOperationRequest(null)}
            onPosted={(message) => { setOperationRequest(null); posted(message); }}
            onDataRefreshed={setTreasuryData}
          />
          <ReverseMovementDialog
            key={reverseTarget ? `reverse-${reverseTarget.movementId}` : 'reverse-closed'}
            target={reverseTarget}
            sites={treasurySites}
            managementBalance={managementBalance}
            english={english}
            theme={preferences.theme}
            onClose={() => setReverseTarget(null)}
            onPosted={(message) => { setReverseTarget(null); posted(message); }}
            onConflict={reloadTreasury}
          />
        </>
      ) : null}
    </>
  );
}

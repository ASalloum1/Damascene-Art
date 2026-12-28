import { useCallback } from 'react';
import DailyStockLogView from '../../../shared/DailyStockLogView.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { useStoreManager } from '../context/StoreManagerContext.jsx';
import { generateQrCodeImage } from '../utils/qrCodeImage.js';

export default function DailyLogPage({ navigationOptions = {}, onFilterChange, onNavigate }) {
  const { user } = useAuth();
  const { request } = useStoreManager();
  const loadDailyLog = useCallback(
    (query, signal) => request('dailyLog', query, signal),
    [request],
  );

  return (
    <DailyStockLogView
      loadDailyLog={loadDailyLog}
      showStoreFilter={false}
      drawCode={generateQrCodeImage}
      onOpenOrder={user?.role === 'online-manager' ? (id) => onNavigate('online-orders', { tab: 'orders', open: id }) : undefined}
      filters={navigationOptions}
      onFilterChange={onFilterChange}
    />
  );
}

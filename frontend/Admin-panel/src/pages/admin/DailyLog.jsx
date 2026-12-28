import { useCallback } from 'react';
import DailyStockLogView from '../../../../shared/DailyStockLogView.jsx';
import { fetchDailyLog } from '../../api/adminApi.js';
import { generateQrCodeImage } from '../../utils/qrCodeImage.js';
import ExpenseCorrectionDialog from './ExpenseCorrectionDialog.jsx';

export default function DailyLogPage({ navigationOptions = {}, onFilterChange, onNavigate }) {
  const loadDailyLog = useCallback(
    (query, signal) => fetchDailyLog(query, { signal }),
    [],
  );

  return (
    <DailyStockLogView
      loadDailyLog={loadDailyLog}
      showStoreFilter
      CourierDialog={ExpenseCorrectionDialog}
      drawCode={generateQrCodeImage}
      onOpenOrder={(id) => onNavigate('orders', { tab: 'all-orders', open: id })}
      filters={navigationOptions}
      onFilterChange={onFilterChange}
    />
  );
}

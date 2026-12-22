import { useCallback } from 'react';
import DailyStockLogView from '../../../../shared/DailyStockLogView.jsx';
import { fetchDailyLog } from '../../api/adminApi.js';
import ExpenseCorrectionDialog from './ExpenseCorrectionDialog.jsx';

export default function DailyLogPage({ navigationOptions = {}, onFilterChange }) {
  const loadDailyLog = useCallback(
    (query, signal) => fetchDailyLog(query, { signal }),
    [],
  );

  return (
    <DailyStockLogView
      loadDailyLog={loadDailyLog}
      showStoreFilter
      CourierDialog={ExpenseCorrectionDialog}
      filters={navigationOptions}
      onFilterChange={onFilterChange}
    />
  );
}

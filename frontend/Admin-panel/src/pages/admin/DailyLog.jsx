import { useCallback } from 'react';
import DailyStockLogView from '../../../../shared/DailyStockLogView.jsx';
import { fetchDailyLog } from '../../api/adminApi.js';

export default function DailyLogPage({ navigationOptions = {}, onFilterChange }) {
  const loadDailyLog = useCallback(
    (query, signal) => fetchDailyLog(query, { signal }),
    [],
  );

  return (
    <DailyStockLogView
      loadDailyLog={loadDailyLog}
      showStoreFilter
      initialDate={navigationOptions.date || ''}
      initialStoreId={navigationOptions.store_id || ''}
      onFilterChange={onFilterChange}
    />
  );
}

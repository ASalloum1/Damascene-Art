import { useCallback } from 'react';
import DailyStockLogView from '../../../shared/DailyStockLogView.jsx';
import { useStoreManager } from '../context/StoreManagerContext.jsx';

export default function DailyLogPage({ navigationOptions = {}, onFilterChange }) {
  const { request } = useStoreManager();
  const loadDailyLog = useCallback(
    (query, signal) => request('dailyLog', query, signal),
    [request],
  );

  return (
    <DailyStockLogView
      loadDailyLog={loadDailyLog}
      showStoreFilter={false}
      initialDate={navigationOptions.date || ''}
      onFilterChange={onFilterChange}
    />
  );
}

import { History } from 'lucide-react';
import { transferEventText, transferTime } from './StockTransferParts.jsx';
import inventory from './inventoryTable.module.css';
import styles from './transferDialogs.module.css';

export function TransferHistoryButton({ Button, transfer, english, onOpen }) {
  if (!transfer.events) return null;
  return (
    <div className={styles.historyAction}>
      <Button variant="outline" size="sm" icon={History} aria-haspopup="dialog" onClick={() => onOpen(transfer.id)}>
        {english ? 'Movement history' : 'سجل الحركة'} ({transfer.events.length})
      </Button>
    </div>
  );
}

export function TransferHistoryDialog({ Modal, transfer, english, onClose }) {
  const title = english ? 'Movement history' : 'سجل الحركة';
  const events = transfer?.events ?? [];
  return (
    <Modal
      isOpen={Boolean(transfer)} onClose={onClose} size="lg" variant="approved-restock"
      title={<>{title} <bdi dir="ltr">{transfer?.reference}</bdi></>}
      dir={english ? 'ltr' : 'rtl'} closeLabel={english ? 'Close' : 'إغلاق'}
    >
      {events.length ? (
        <div className={styles.scrollRegion} tabIndex={0} role="region" aria-label={title}>
          <table className={styles.history}>
            <thead>
              <tr>
                <th scope="col">{english ? 'User' : 'المستخدم'}</th>
                <th scope="col">{english ? 'Action' : 'الإجراء'}</th>
                <th scope="col">{english ? 'Date and time' : 'التاريخ والوقت'}</th>
              </tr>
            </thead>
            <tbody>
              {events.map((event, index) => (
                <tr key={`${event.type}:${index}`}>
                  <td><bdi>{event.actor_name || (english ? 'User' : 'المستخدم')}</bdi></td>
                  <td><strong>{transferEventText(event, english)}</strong></td>
                  <td><time dateTime={event.at}>{transferTime(event.at, english)}</time></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className={inventory.empty} role="status">
          <History size={28} aria-hidden="true" />
          {english ? 'No movements recorded for this transfer yet.' : 'لا توجد حركات مسجلة لهذا التحويل بعد.'}
        </div>
      )}
    </Modal>
  );
}

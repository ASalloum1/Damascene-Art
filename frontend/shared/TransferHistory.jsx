import { History } from 'lucide-react';
import { transferEventText, transferTime } from './StockTransferParts.jsx';
import styles from './transferDialogs.module.css';

export function TransferHistoryButton({ Button, transfer, english, onOpen }) {
  if (!transfer.events?.length) return null;
  return (
    <div className={styles.historyAction}>
      <Button variant="outline" size="sm" icon={History} aria-haspopup="dialog" onClick={() => onOpen(transfer.id)}>
        {english ? 'Movement history' : 'سجل الحركة'} ({transfer.events.length})
      </Button>
    </div>
  );
}

export function TransferHistoryDialog({ Modal, transfer, english, onClose }) {
  return (
    <Modal
      isOpen={Boolean(transfer)} onClose={onClose} size="lg" variant="approved-restock"
      title={<>{english ? 'Movement history' : 'سجل الحركة'} <bdi dir="ltr">{transfer?.reference}</bdi></>}
      dir={english ? 'ltr' : 'rtl'} closeLabel={english ? 'Close' : 'إغلاق'}
    >
      <ul className={styles.history}>
        {transfer?.events.map((event, index) => (
          <li key={`${event.type}:${index}`}>
            <strong><bdi>{event.actor_name || (english ? 'User' : 'المستخدم')}</bdi></strong>
            <span>{transferEventText(event, english)}</span>
            <time dateTime={event.at}>{transferTime(event.at, english)}</time>
          </li>
        ))}
      </ul>
    </Modal>
  );
}

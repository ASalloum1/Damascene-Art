import { transferEventText, transferTime } from './StockTransferParts.jsx';
import t from './stockTransfers.module.css';

/** Every step of a transfer, who took it and when, the first on top. */
export default function TransferHistory({ events, english }) {
  if (!events?.length) return null;
  return (
    <section className={t.history} aria-label={english ? 'Movement history' : 'سجل الحركة'}>
      <h3>{english ? 'Movement history' : 'سجل الحركة'}</h3>
      <ol>
        {events.map((event, index) => (
          <li key={`${event.type}:${index}`}>
            <strong>{transferEventText(event, english)}</strong>
            <time dateTime={event.at}>{transferTime(event.at, english)}</time>
            <bdi>{event.actor_name || (english ? 'User' : 'المستخدم')}</bdi>
          </li>
        ))}
      </ol>
    </section>
  );
}

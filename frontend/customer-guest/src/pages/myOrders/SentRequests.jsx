// The notes under a custom order or wholesale request on «طلباتي» (#261, spec #245): the
// rejection reason, the closed line, or how to cancel, each «تواصل معنا» opening the messages
// (prototype round 3 at 98790447). OrdersC renders them inside each request card (#253).

import { PolicyLink } from '../../components/PolicyLink.jsx';
import { cancelsByMessage } from './sentRequestsModel.js';
import styles from './SentRequests.module.css';

export function RequestNotes({ request, t, onNavigate }) {
  const contactLink = (text) => (
    <PolicyLink page="contact" onNavigate={onNavigate} className={styles.contactLink}>
      {text}
    </PolicyLink>
  );

  return (
    <>
      {request.customer_status === 'rejected' && request.rejection_reason ? (
        <p className={styles.note} data-tone="error">
          <strong>{t.rejectedReason}</strong>
          {' '}
          <span dir="auto">{request.rejection_reason}</span>
        </p>
      ) : null}
      {request.customer_status === 'closed' ? (
        <p className={styles.note}>
          {t.closedLine}
          {' '}
          {contactLink(t.closedContact)}
        </p>
      ) : null}
      {cancelsByMessage(request) ? (
        <p className={styles.note}>
          {t.cancelLine}
          {' '}
          {contactLink(t.contactUs)}
          {t.cancelEnd}
        </p>
      ) : null}
    </>
  );
}

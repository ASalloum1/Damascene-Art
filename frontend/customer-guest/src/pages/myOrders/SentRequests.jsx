// The notes under a custom order or wholesale request on «طلباتي» (#261, spec #245): the
// rejection reason, the closed line, or how to cancel, each «تواصل معنا» opening the messages
// (prototype round 3 at 98790447). OrdersC renders them inside each request card (#253).

import { buildStorefrontUrl } from '../../router/storefrontRoutes.js';
import { cancelsByMessage } from './sentRequestsModel.js';
import styles from './SentRequests.module.css';

const CONTACT_HREF = buildStorefrontUrl('contact');

export function RequestNotes({ request, t, onNavigate }) {
  const contactLink = (text) => (
    <a
      href={CONTACT_HREF}
      className={styles.contactLink}
      onClick={(event) => {
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;
        event.preventDefault();
        onNavigate?.('contact');
      }}
    >
      {text}
    </a>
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

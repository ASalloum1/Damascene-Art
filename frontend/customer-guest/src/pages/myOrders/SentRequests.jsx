// The customer's custom orders and wholesale requests on «طلباتي» (#261, spec #245):
// ported from the approved prototype block SentRequestsPrototype.jsx (#244 design C,
// `/orders?variant=C` at 59788eac), reading GET /api/customers/special-orders instead of
// the prototype's sessionStorage. The prototype tag, hint and switcher bar are left out.
// A row adds the agreed price and «عرض التفاصيل», as the online order rows do.
// After the decision a row adds the prototype's round-3 lines (98790447): the rejection
// reason, the closed line, or how to cancel, each «تواصل معنا» opening the messages.

import { useEffect, useState } from 'react';
import { Building2, Gem } from 'lucide-react';
import { customerFetch } from '../../api/customerAuth.js';
import { useApi } from '../../context/apiContext.js';
import { Badge } from '../../components/Badge.jsx';
import { Button } from '../../components/Button.jsx';
import { Skeleton } from '../../components/Skeleton.jsx';
import { buildStorefrontUrl } from '../../router/storefrontRoutes.js';
import {
  cancelsByMessage,
  formatAmount,
  formatSentDate,
  requestLabel,
  requestStatus,
} from './sentRequestsModel.js';
import styles from './SentRequests.module.css';

function useSentRequests() {
  const { baseUrl, buildRequestInit } = useApi();
  const [state, setState] = useState({ requests: [], loading: true, failed: false });

  useEffect(() => {
    const controller = new AbortController();
    (async () => {
      try {
        const response = await customerFetch(
          `${baseUrl}/api/customers/special-orders`,
          buildRequestInit({ method: 'GET', signal: controller.signal }),
        );
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const data = await response.json().catch(() => ({}));
        // { data: { special_orders: [...] } }, newest first.
        const requests = Array.isArray(data?.data?.special_orders) ? data.data.special_orders : [];
        setState({ requests, loading: false, failed: false });
      } catch (error) {
        if (error.name === 'AbortError') return;
        console.error('useSentRequests: special orders request failed', error);
        setState({ requests: [], loading: false, failed: true });
      }
    })();
    return () => controller.abort();
  }, [baseUrl, buildRequestInit]);

  return state;
}

const CONTACT_HREF = buildStorefrontUrl('contact');

function RequestRow({ request, t, english, onOpen, onNavigate }) {
  const wholesale = request.type === 'wholesale';
  const Icon = wholesale ? Building2 : Gem;
  const label = requestLabel(request, t);
  const status = requestStatus(request, t);
  const price = request.agreed_price != null ? formatAmount(request.agreed_price) : '';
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
    <li className={styles.item}>
      <span className={styles.icon} aria-hidden="true"><Icon size={20} /></span>
      <div className={styles.main}>
        <div className={styles.itemHead}>
          <span className={styles.number}>{label}</span>
          <Badge text={status.label} variant={status.variant} />
        </div>
        <p className={styles.meta}>
          <span>{`${t.sentOn} `}<time dateTime={request.created_at}>{formatSentDate(request.created_at, english)}</time></span>
          <span aria-hidden="true">·</span>
          <span>{t.products(request.items?.length ?? 0)}</span>
          {/* A wholesale request adds its organization (#259), as the prototype does. */}
          {wholesale && request.organization?.name ? (
            <>
              <span aria-hidden="true">·</span>
              <bdi>{request.organization.name}</bdi>
            </>
          ) : null}
        </p>
        {price ? <p className={styles.price}>{t.agreedPriceInline(price)}</p> : null}
        {request.customer_status === 'rejected' && request.rejection_reason ? (
          <p className={styles.note} data-tone="error">
            <strong>{t.rejectedReason}</strong>
            {' '}
            <bdi>{request.rejection_reason}</bdi>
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
      </div>
      <Button
        variant="outline"
        size="sm"
        className={styles.action}
        ariaLabel={t.viewDetailsOf(label)}
        onClick={() => onOpen(request.id)}
      >
        {t.viewDetails}
      </Button>
    </li>
  );
}

export function SentRequests({ t, english, onNavigate }) {
  const { requests, loading, failed } = useSentRequests();
  const openRequest = (requestId) => onNavigate?.('my-orders', { requestId });

  let body;
  if (loading) {
    body = <Skeleton variant="row" count={2} />;
  } else if (failed) {
    body = <p className={styles.error} role="alert">{t.loadError}</p>;
  } else if (!requests.length) {
    body = (
      <div className={styles.empty}>
        <p>{t.empty}</p>
        <Button variant="outline" size="sm" className={styles.action} onClick={() => onNavigate?.('custom')}>
          {t.sendRequest}
        </Button>
      </div>
    );
  } else {
    body = (
      <ul className={styles.list}>
        {requests.map((request) => (
          <RequestRow key={request.id} request={request} t={t} english={english} onOpen={openRequest} onNavigate={onNavigate} />
        ))}
      </ul>
    );
  }

  return (
    <section
      className={styles.block}
      dir={english ? 'ltr' : 'rtl'}
      lang={english ? 'en' : 'ar'}
      aria-labelledby="sent-requests-title"
    >
      <h3 id="sent-requests-title" className={styles.title}>{t.blockTitle}</h3>
      {body}
    </section>
  );
}

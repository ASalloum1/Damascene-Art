// One custom order or wholesale request on «طلباتي» (#261). The prototype (#244 design C)
// shows no details view, so this follows the online order details on the same page
// (MyOrdersPage.jsx `OrderDetails`): heading and status, facts, the product lines, then
// the reference photo and «العودة إلى الطلبات». Read from GET /api/customers/special-orders/{id},
// which answers 404 for a request that is not the customer's.

import { useEffect, useState } from 'react';
import { customerFetch } from '../../api/customerAuth.js';
import { useApi } from '../../context/apiContext.js';
import { Badge } from '../../components/Badge.jsx';
import { Button } from '../../components/Button.jsx';
import { Skeleton } from '../../components/Skeleton.jsx';
import {
  formatAmount,
  formatSentDate,
  lineName,
  requestLabel,
  requestStatus,
} from './sentRequestsModel.js';
import styles from './SentRequests.module.css';

function useRequest(requestId) {
  const { baseUrl, buildRequestInit } = useApi();
  const [state, setState] = useState({ request: null, loading: true, missing: false, failed: false });

  useEffect(() => {
    // MyOrdersPage keys this view by request id, so a new id starts from the loading state.
    const controller = new AbortController();
    (async () => {
      try {
        const response = await customerFetch(
          `${baseUrl}/api/customers/special-orders/${requestId}`,
          buildRequestInit({ method: 'GET', signal: controller.signal }),
        );
        if (response.status === 404) {
          setState({ request: null, loading: false, missing: true, failed: false });
          return;
        }
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const data = await response.json().catch(() => ({}));
        setState({ request: data?.data?.special_order ?? null, loading: false, missing: false, failed: false });
      } catch (error) {
        if (error.name === 'AbortError') return;
        console.error(`useRequest: special order ${requestId} request failed`, error);
        setState({ request: null, loading: false, missing: false, failed: true });
      }
    })();
    return () => controller.abort();
  }, [baseUrl, buildRequestInit, requestId]);

  return state;
}

function ReferencePhoto({ src, alt }) {
  // A request sent before #258 may name a photo that is no longer stored.
  const [broken, setBroken] = useState(false);
  if (!src || broken) return null;
  return (
    <figure className={styles.photo}>
      <img src={src} alt={alt} loading="lazy" onError={() => setBroken(true)} />
    </figure>
  );
}

export function RequestDetails({ requestId, t, english, onBack }) {
  const { request, loading, missing, failed } = useRequest(requestId);
  const backButton = (
    <Button variant="outline" size="sm" onClick={onBack}>{t.back}</Button>
  );

  if (loading) {
    return (
      <div className={styles.block}>
        <Skeleton variant="row" count={4} />
      </div>
    );
  }
  if (!request) {
    return (
      <div className={styles.block} dir={english ? 'ltr' : 'rtl'} lang={english ? 'en' : 'ar'}>
        <p className={styles.error} role="alert">{missing || !failed ? t.notFound : t.detailsError}</p>
        <div className={styles.actions}>{backButton}</div>
      </div>
    );
  }

  const label = requestLabel(request, t);
  const status = requestStatus(request, t);
  const lines = request.items ?? [];

  return (
    <section
      className={`${styles.block} ${styles.details}`}
      dir={english ? 'ltr' : 'rtl'}
      lang={english ? 'en' : 'ar'}
      aria-labelledby="request-details-heading"
    >
      <div className={styles.itemHead}>
        <h3 id="request-details-heading" className={styles.title}>{label}</h3>
        <Badge text={status.label} variant={status.variant} />
      </div>

      <dl className={styles.facts}>
        <div>
          <dt>{t.sentOn}</dt>
          <dd><time dateTime={request.created_at}>{formatSentDate(request.created_at, english)}</time></dd>
        </div>
        {request.budget != null ? (
          <div>
            <dt>{t.budget}</dt>
            <dd>{formatAmount(request.budget)}</dd>
          </div>
        ) : null}
        {request.agreed_price != null ? (
          <div>
            <dt>{t.agreedPrice}</dt>
            <dd className={styles.strong}>{formatAmount(request.agreed_price)}</dd>
          </div>
        ) : null}
      </dl>

      <ul className={styles.lines} aria-label={t.productsList}>
        {lines.map((line) => (
          <li key={line.position} className={styles.line}>
            <div className={styles.lineHead}>
              <span className={styles.lineName}>{lineName(line, t)}</span>
              <span className={styles.lineQuantity}>{t.quantity(line.quantity)}</span>
            </div>
            {line.description ? <p className={styles.lineDescription}>{line.description}</p> : null}
          </li>
        ))}
      </ul>

      <ReferencePhoto src={request.photo_url} alt={t.photo} />

      <div className={styles.actions}>{backButton}</div>
    </section>
  );
}

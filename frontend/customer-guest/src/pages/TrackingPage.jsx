import { AR_LOCALE } from '../utils/locale.js';
import { customerFetch } from '../api/customerAuth.js';
import { useEffect, useState } from 'react';
import { SectionHeader } from '../components/SectionHeader.jsx';
import { TrackingStep } from '../components/TrackingStep.jsx';
import { Skeleton } from '../components/Skeleton.jsx';
import { useApi } from '../context/apiContext.js';
import styles from './TrackingPage.module.css';


// ApiPresenter::trackingSteps states → TrackingStep statuses.
const STEP_STATUS = { completed: 'done', current: 'active', upcoming: 'pending' };

function formatDate(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString(AR_LOCALE, { year: 'numeric', month: 'long', day: 'numeric' });
}

async function getJson(url, init) {
  const res = await customerFetch(url, init);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.message || `HTTP ${res.status}`);
  return data;
}

// Tracks params.orderId (from My orders). Without one (e.g. from the account
// page or the order confirmation), it tracks the customer's most recent order.
export function TrackingPage({ params }) {
  const { baseUrl, buildRequestInit } = useApi();
  const orderId = params?.orderId ?? null;
  const [order, setOrder] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    const init = buildRequestInit({ method: 'GET', signal: controller.signal });
    (async () => {
      try {
        let id = orderId;
        if (!id) {
          const list = await getJson(`${baseUrl}/api/customers/orders`, init);
          id = list?.data?.orders?.[0]?.id ?? null;
        }
        if (!id) {
          setError('لا توجد طلبات لتتبّعها بعد.');
          return;
        }
        const data = await getJson(`${baseUrl}/api/customers/orders/${id}/tracking`, init);
        setOrder(data?.data?.order ?? null);
      } catch (err) {
        if (err.name === 'AbortError') return;
        console.error(`TrackingPage: tracking request failed for order ${orderId ?? 'latest'}`, err);
        setError('تعذّر تحميل حالة الطلب. حاول مرة أخرى.');
      } finally {
        if (!controller.signal.aborted) setIsLoading(false);
      }
    })();
    return () => controller.abort();
  }, [baseUrl, buildRequestInit, orderId]);

  const steps = order?.tracking_steps ?? [];

  return (
    <div className={styles.container}>
      <SectionHeader
        title="تتبع الطلب"
        subtitle={order ? `رقم الطلب: ${order.order_number}` : undefined}
      />
      <div className={styles.card}>
        {isLoading ? (
          <Skeleton variant="row" count={4} />
        ) : error ? (
          <p className={styles.errorMsg}>{error}</p>
        ) : (
          <ol className={styles.steps} aria-label="مراحل الطلب">
            {steps.map((step, i, arr) => (
              <li key={step.key ?? i}>
                <TrackingStep
                  label={step.label}
                  date={step.state === 'upcoming' ? '' : formatDate(step.date)}
                  stepNumber={i + 1}
                  status={STEP_STATUS[step.state] ?? 'pending'}
                  isLast={i === arr.length - 1}
                />
              </li>
            ))}
          </ol>
        )}
      </div>
    </div>
  );
}

export default TrackingPage;

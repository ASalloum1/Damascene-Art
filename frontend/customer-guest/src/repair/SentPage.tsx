import { useRef } from 'react';
import { Navigate, useParams } from 'react-router';
import { useLang } from '../lib/lang';
import { useTitle } from '../lib/title';
import { Help } from '../parts/Help';
import { Failed, Waiting } from '../parts/States';
import { useSentRequests } from '../requests/sentRequests';
import { Sent } from './parts';
import { useTable } from './table';

/** After a photo went straight to the store. The server keeps it as a request only, not among the photos of this page. */
export function SentPage() {
  const { t } = useLang(), id = Number(useParams().request), { data, failed, retry } = useSentRequests(), repair = data?.find((one) => one.id === id)?.repair, head = useRef<HTMLHeadingElement>(null);
  useTitle(t('رمّم صندوقك', 'Repair your box'));
  useTable();
  if (data && !repair) return <Navigate to="/orders" replace />;
  return (
    <div className="easy rp">
      {repair ? <Sent request={id} src={repair.marked ?? repair.photo} head={head} /> : <div className="rp-pad">{failed ? <Failed onRetry={retry}>{t('لم نستطع تحميل طلبك.', 'We could not load your request.')}</Failed> : <Waiting />}</div>}
      <Help about={t('مرحباً، عندي سؤال عن ترميم صندوق موزاييك', 'Hello, I have a question about repairing a mosaic box')} />
    </div>
  );
}

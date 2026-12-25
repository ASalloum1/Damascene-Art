import { Image as Picture } from 'lucide-react';
import { Link } from 'react-router';
import { errorText } from '../lib/answer';
import { photo } from '../lib/api';
import { counted, PIECES } from '../lib/count';
import { dayOf } from '../lib/date';
import { nameOf, useLang } from '../lib/lang';
import { Money } from '../lib/money';
import { hideBroken } from '../lib/picture';
import { Stages } from '../orders/Stages';
import { usePictures } from '../parts/Pictures';
import { Failed, Waiting } from '../parts/States';
import '../styles/orders.css';
import '../styles/requests.css';
import { requestContact, useSentRequests, type CustomerRequest, type SentItem } from './sentRequests';
import { REQUEST_COPY } from './words/request';
import { SENT_COPY } from './words/sent';

/** The custom orders and wholesale requests on the orders page. See sentRequests.ts. */
export function SentRequests() {
  const { lang } = useLang();
  const words = SENT_COPY[lang];
  const { data: requests, failed, error, retry } = useSentRequests();
  return (
    <section className="orders-group" aria-labelledby="requests">
      <h2 id="requests">{words.blockTitle} {requests && <bdi className="orders-count">{requests.length}</bdi>}</h2>
      {requests ? requests.length ? <ul className="orders-now">{requests.map((request) => <Request key={request.id} request={request} />)}</ul> : <p>{words.empty}</p>
        : failed ? <Failed onRetry={retry}><strong>{words.loadError}</strong> {errorText(error, lang)}</Failed> : <Waiting rows={2} />}
    </section>
  );
}

const STEPS = ['pending', 'processing', 'shipped', 'completed'];

function Request({ request }: { request: CustomerRequest }) {
  const { t, lang } = useLang();
  const words = SENT_COPY[lang], { customer_status: status, items } = request;
  const step = STEPS.indexOf(status), name = `${words.types[request.type]} #${request.id}`;
  const [viewer, open] = usePictures(request.photo_url ? [photo(request.photo_url)] : [], REQUEST_COPY[lang].photoLabel);
  const photos = items.flatMap((item) => (item.product?.image_url ? [photo(item.product.image_url)] : [])).slice(0, 3);
  return (
    <li className="panel order-now" aria-label={name}>
      <div className="order-top">
        <div className="order-photos" aria-hidden="true">{photos.map((address, at) => <img key={at} src={address} alt="" onError={hideBroken} width={88} height={110} loading="lazy" />)}</div>
        <div className="order-words">
          <p className="order-number">{words.types[request.type]} <bdi dir="ltr">#{request.id}</bdi>{step < 0 && <span className="badge" data-tone={status === 'closed' ? undefined : 'bad'}>{words.statuses[status]}</span>}</p>
          {items.map((item) => <Item key={item.position} item={item} />)}
          <p className="fine">{dayOf(request.created_at, lang)} · {counted(items.length, lang, PIECES, ['product', 'products'])}{request.organization?.name && <> · <bdi>{request.organization.name}</bdi></>}</p>
          {request.photo_url && <button type="button" className="link rq-sent-photo" onClick={() => open(0)}><Picture aria-hidden /> {REQUEST_COPY[lang].photoLabel}</button>}
        </div>
        {request.agreed_price !== null && <div className="order-end"><p className="order-amount">{words.agreedPriceInline} <strong><Money amount={request.agreed_price} /></strong></p></div>}
      </div>
      {step >= 0 && <Stages step={step} days={{ new: request.created_at, ...request.stage_dates }} first={words.statuses.pending} label={`${t('مراحل الطلب', 'Order stages')}: ${words.statuses[status]}`} />}
      {status === 'rejected' && request.rejection_reason && <p><strong>{words.rejectedReason}</strong> <bdi>{request.rejection_reason}</bdi></p>}
      {status === 'closed' && <p>{words.closedLine} <Link to={requestContact(request.id)}>{words.closedContact}</Link></p>}
      {(status === 'processing' || status === 'shipped') && <p>{words.cancelLine} <Link to={requestContact(request.id)}>{words.contactUs}</Link>{words.cancelEnd}</p>}
      {viewer}
    </li>
  );
}

/** One product and the customer's wish for it. "Other" has no name: the wish is all there is. */
function Item({ item }: { item: SentItem }) {
  const { lang } = useLang();
  const name = item.product ? nameOf(item.product, lang) : item.product_name;
  if (!name) return item.description && <p className="order-name rq-wish" dir="auto">{item.description}{item.quantity > 1 && ` × ${item.quantity}`}</p>;
  return <><p className="order-name"><bdi>{name}</bdi>{item.quantity > 1 && ` × ${item.quantity}`}</p>{item.description && <p className="rq-wish rq-sent-wish" dir="auto">{item.description}</p>}</>;
}

import { Image as Picture } from 'lucide-react';
import { Link } from 'react-router';
import { errorText } from '../lib/answer';
import { counted, PIECES } from '../lib/count';
import { dayOf } from '../lib/date';
import { useLang } from '../lib/lang';
import { Money } from '../lib/money';
import { hideBroken } from '../lib/picture';
import { Stages } from '../orders/Stages';
import { ORDER_WORDS } from '../orders/words';
import { usePictures } from '../parts/Pictures';
import { Failed, Waiting } from '../parts/States';
import '../styles/orders.css';
import '../styles/requests.css';
import { requestFacts, type RequestFacts } from './requestFacts';
import { useSentRequests, type CustomerRequest } from './sentRequests';
import { REQUEST_COPY } from './words/request';
import { SENT_COPY } from './words/sent';

/** The custom orders and wholesale requests on the orders page. See sentRequests.ts and requestFacts.ts. */
export function SentRequests() {
  const { lang } = useLang();
  const words = SENT_COPY[lang];
  const { data: requests, failed, error, retry } = useSentRequests();
  return (
    <section className="orders-group" aria-labelledby="requests">
      <h2 id="requests">{words.title} {requests && <bdi className="orders-count">{requests.length}</bdi>}</h2>
      {requests ? requests.length ? <ul className="orders-now">{requests.map((request) => <Request key={request.id} request={request} />)}</ul> : <p>{words.empty}</p>
        : failed ? <Failed onRetry={retry}><strong>{words.loadError}</strong> {errorText(error, lang)}</Failed> : <Waiting rows={2} />}
    </section>
  );
}

function Request({ request }: { request: CustomerRequest }) {
  const { lang } = useLang();
  const words = SENT_COPY[lang], facts = requestFacts(request, lang), { status, products, contact } = facts;
  const [viewer, open] = usePictures(facts.photo ? [facts.photo] : [], REQUEST_COPY[lang].photoLabel);
  const photos = products.flatMap(({ picture }) => picture ?? []).slice(0, 3);
  return (
    <li className="panel order-now" aria-label={facts.name}>
      <div className="order-top">
        <div className="order-photos" aria-hidden="true">{photos.map((address, at) => <img key={at} src={address} alt="" onError={hideBroken} width={88} height={110} loading="lazy" />)}</div>
        <div className="order-words">
          <p className="order-number">{facts.kindText} <bdi dir="ltr">#{facts.id}</bdi>{facts.stopped && <span className="badge" data-tone={status.key === 'closed' ? undefined : 'bad'}>{status.text}</span>}</p>
          {products.map((product) => <Item key={product.position} {...product} />)}
          <p className="fine">{dayOf(facts.sentOn, lang)} · {counted(products.length, lang, PIECES, ['product', 'products'])}{facts.organization && <> · <bdi>{facts.organization}</bdi></>}</p>
          {facts.photo && <button type="button" className="link rq-sent-photo" onClick={() => open(0)}><Picture aria-hidden /> {REQUEST_COPY[lang].photoLabel}</button>}
        </div>
        {facts.agreedPrice !== null && <div className="order-end"><p className="order-amount">{words.agreedPrice} <strong><Money amount={facts.agreedPrice} /></strong></p></div>}
      </div>
      {!facts.stopped && <Stages stages={facts.stages} label={ORDER_WORDS[lang].stagesNow(status.text)} />}
      {facts.reason && <p><strong>{words.rejectedReason}</strong> <bdi>{facts.reason}</bdi></p>}
      {status.key === 'closed' && <p>{words.closedLine} <Link to={contact}>{words.closedContact}</Link></p>}
      {facts.canAskToCancel && <p>{words.cancelLine} <Link to={contact}>{words.contactUs}</Link>{words.cancelEnd}</p>}
      {viewer}
    </li>
  );
}

/** One product and the customer's wish for it. "Other" has no name: the wish is all there is. */
function Item({ name, quantity, wish }: RequestFacts['products'][number]) {
  if (!name) return wish && <p className="order-name rq-wish" dir="auto">{wish}{quantity > 1 && ` × ${quantity}`}</p>;
  return <><p className="order-name"><bdi>{name}</bdi>{quantity > 1 && ` × ${quantity}`}</p>{wish && <p className="rq-wish rq-sent-wish" dir="auto">{wish}</p>}</>;
}

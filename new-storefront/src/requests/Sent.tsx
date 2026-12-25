import { useEffect, useRef } from 'react';
import { Link } from 'react-router';
import { useLang } from '../lib/lang';
import type { SentRequest } from './lines';
import { REQUEST_COPY } from './words/request';

/** After sending: the request's number, where it stands, and the way to follow it. */
export function Sent({ request, onAgain }: { request: SentRequest; onAgain: () => void }) {
  const { lang } = useLang();
  const words = REQUEST_COPY[lang], wholesale = request.type === 'wholesale';
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => { title.current?.focus({ preventScroll: true }); }, []);
  return (
    <div className="panel rq-sent" role="status">
      <h2 ref={title} tabIndex={-1}>{wholesale ? words.sentWholesaleTitle : words.sentCustomTitle}</h2>
      <dl>
        <dt>{words.requestNumber}</dt><dd>{wholesale ? words.wholesaleType : words.customType} <bdi dir="ltr">#{request.id}</bdi></dd>
        <dt>{words.sentStatusLabel}</dt><dd><span className="badge">{words.statusPending}</span></dd>
      </dl>
      <p>{words.sentInOrders}</p>
      <div className="rq-do">
        <Link className="solid" to="/orders">{words.goToOrders}</Link>
        <button type="button" className="outline" onClick={onAgain}>{words.newRequest}</button>
        <Link className="link" to="/shop">{words.keepShopping}</Link>
      </div>
    </div>
  );
}

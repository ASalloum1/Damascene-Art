import type { RefObject } from 'react';
import { Link } from 'react-router';
import { useLang } from '../lib/lang';
import { Pieces, type Shown } from '../my-orders/Pieces';
import type { SentRequest } from '../requests/lines';
import { REQUEST_COPY } from '../requests/words/request';
import '../styles/my-orders.css';

/** The wish is with the store: what was only carved takes its first ink, a quarter, as in "My orders". */
export function Sent({ sent, said, title, again }: { sent: SentRequest; said: Shown[]; title: RefObject<HTMLHeadingElement | null>; again: () => void }) {
  const { t, lang } = useLang();
  const words = REQUEST_COPY[lang], wholesale = sent.type === 'wholesale';
  return (
    <section className="mo-now wr-sent">
      <div className="mo-now-words">
        <p className="mo-name" role="status">{words.requestNumber} <bdi dir="ltr">#{sent.id}</bdi>{t('، ', ', ')}{words.statusPending}</p>
        <div className="mo-road"><h1 ref={title} tabIndex={-1}>{wholesale ? words.sentWholesaleTitle : words.sentCustomTitle}</h1><p className="mo-say">{words.sentInOrders}</p>
          <div className="wr-do"><Link className="solid" to={`/orders?request=${sent.id}`}>{t('افتح طلبي', 'Open my request')}</Link><button className="outline" onClick={again}>{words.newRequest}</button></div>
          <Link className="link" to="/shop">{words.keepShopping}</Link></div>
      </div>
      {said.length > 0 && <Pieces of={said} share={0.25} eager />}
    </section>
  );
}

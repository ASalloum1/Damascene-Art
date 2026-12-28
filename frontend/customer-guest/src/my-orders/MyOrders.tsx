import { useMemo } from 'react';
import { countWords } from '@shared/countWords.mjs';
import { Link, useParams, useSearchParams } from 'react-router';
import { shop } from '../lib/api';
import { shortDay } from '../lib/date';
import { nameOf, useLang } from '../lib/lang';
import { useLoad } from '../lib/load';
import { useNoQuestions } from '../account/storeRating';
import { Money } from '../lib/money';
import { surfaceStyle, useSurface } from '../lib/surface';
import { useMyOrders, type MyOrders as All } from '../orders/useMyOrders';
import { ORDER_WORDS } from '../orders/words';
import { SENT_COPY } from '../requests/words/sent';
import { Help } from '../parts/Help';
import { Failed } from '../parts/States';
import { Relief } from '../parts/Relief';
import { OneOrder, OneRequest } from './OneOrder';
import { namesOf, ofOrder, ofRequest, type Item } from './items';
import { Pieces, type Shown } from './Pieces';
import '../styles/my-orders.css';
import { nextOf, nowOf, shareOf, WORDS } from './words';

export function MyOrders() {
  const { id } = useParams();
  useNoQuestions(); // an order has its own button to rate the store
  return id === undefined ? <div className="easy"><List /><Help /></div> : <OneOrder key={id} id={Number(id)} />;
}

function List() {
  const { t, lang } = useLang();
  const mine = useMyOrders(), [query] = useSearchParams(), asked = Number(query.get('request'));
  const items = useMemo(() => [...mine.orders.all.map((one) => ofOrder(one, lang)), ...mine.requests.all.map((one) => ofRequest(one, lang))].sort((a, b) => Date.parse(b.day) - Date.parse(a.day)), [mine.orders.all, mine.requests.all, lang]);
  const request = asked ? mine.requests.all.find((one) => one.id === asked) : undefined;

  const { orders, requests } = mine, title = WORDS[lang].title;
  if (!items.length && (orders.state === 'loading' || requests.state === 'loading')) return <div className="mo-alone" aria-busy="true"><h1>{title}</h1><p role="status">{t('جارٍ تحميل طلباتك…', 'Loading your orders…')}</p></div>;
  if (!items.length && orders.state === 'ready' && requests.state === 'ready') return <Nothing title={title} />;
  const others = request ? items.filter((one) => one.key !== `r${request.id}`) : items, going = others.filter((one) => one.going), past = others.filter((one) => !one.going), Title = request ? 'h2' : 'h1';
  return (
    <div className="mo-all">
      {request && <OneRequest key={request.id} request={request} />}
      <Trouble of={mine} />
      {going.length > 0 && <><header className="mo-top"><Title className="mo-title">{request ? t('طلباتك الجارية', 'Your other orders on their way') : title}</Title>{!request && <p>{t('هنا ترى أين وصل كل طلب، وما الخطوة التالية.', 'See where each order is now, and what comes next.')}</p>}</header>
        <ul className="mo-going" data-count={Math.min(7, going.length)}>{going.map((one, i) => <Going key={one.key} of={one} alone={going.length === 1} first={i === 0} />)}</ul></>}
      {!request && !going.length && past.length > 0 && <header className="mo-quiet"><p className="mo-title">{title}</p><h1>{past.every((one) => one.status.key === 'completed') ? t('وصلت كل طلباتك', 'Everything has arrived') : t('لا شيء في الطريق الآن', 'Nothing is on its way now')}</h1><p>{t('طلباتك السابقة تحت. اضغط على أي طلب لترى تفاصيله.', 'Your past orders are below. Press an order to see its details.')}</p><Link className="solid" to="/shop">{t('تسوّق المنتجات', 'Shop the products')}</Link></header>}
      {past.length > 0 && <Past of={past} />}
    </div>
  );
}

/** One of the two answers did not come. The other one still shows. */
function Trouble({ of: { orders, requests } }: { of: All }) {
  const { lang } = useLang();
  const failed = [{ ...orders, name: ORDER_WORDS[lang].failedAll }, { ...requests, name: SENT_COPY[lang].loadError }].filter((one) => one.state === 'failed');
  return failed.length ? <div className="mo-trouble">{failed.map((one, i) => <Failed key={i} onRetry={one.retry}><strong>{one.name}</strong> {one.problem}</Failed>)}</div> : null;
}

/** What it costs, and what is paid to the courier apart from that. */
function Costs({ of: { amount, courier, abroad } }: { of: Item }) {
  const { t } = useLang();
  if (amount === null) return null;
  return <span className="mo-costs"><Money amount={amount} />{courier !== null && <>{abroad ? t('، والشحن ', ', and shipping ') : t('، وللمندوب ', ', and ')}<Money amount={courier} />{!abroad && t('', ' to the courier')}</>}</span>;
}

const surfaceFrom = (pieces: Shown[]) => pieces.find((one) => one.picture)?.picture ?? undefined;

/** An order that is on its way: where it is and what comes next, then its products on the wall, coloured as far as it has come. */
function Going({ of, alone, first }: { of: Item; alone: boolean; first: boolean }) {
  const { t, lang } = useLang();
  const surface = useSurface(surfaceFrom(of.pieces)), words = WORDS[lang][of.kind ? 'request' : 'stage'], names = namesOf(of);
  const now = nowOf(of.stages)!, next = nextOf(of.stages, words), open = t('افتح الطلب', 'Open the order');
  return (
    <li className="mo-way ground" style={surfaceStyle(surface)} data-alone={alone || undefined}>
      <div className="mo-way-words">
        <h2>{words[now.key].name}</h2>
        {next && <p className="mo-next">{t('الخطوة التالية: ', 'Next step: ')}<strong>{next}</strong></p>}
        <p className="mo-which">{of.kind ?? t('الطلب', 'Order')} <bdi dir="ltr">{of.number}</bdi>{names.length > 0 && <>{t('، ', ', ')}<bdi>{names.join(t('، ', ', '))}</bdi></>}</p>
        <p>{of.units > 0 && countWords('product', of.units, lang)}{of.units > 0 && now.day && t('، ', ', ')}{now.day && <time dateTime={now.day}>{shortDay(now.day, lang)}</time>}{of.amount !== null && <>{t('، ', ', ')}<Costs of={of} /></>}</p>
        <Link className={first ? 'solid' : 'outline'} to={of.to} aria-label={`${open} ${of.number}`}>{open}</Link>
      </div>
      <Pieces of={of.pieces} share={shareOf(of.stages)} eager />
    </li>
  );
}

/** Orders that are over, along their months. What was delivered hangs in its colours; what was not left only its carving. */
function Past({ of }: { of: Item[] }) {
  const { t, lang } = useLang();
  const months = new Map<string, Item[]>(), month = new Intl.DateTimeFormat(lang === 'ar' ? 'ar-SY-u-nu-latn' : 'en-GB', { month: 'long', year: 'numeric', timeZone: 'Asia/Damascus' });
  for (const one of of) { const key = month.format(new Date(one.day)); months.set(key, [...(months.get(key) ?? []), one]); }
  return (
    <section className="mo-past" aria-label={t('طلبات سابقة', 'Past orders')}>{[...months].map(([name, items]) => (
      <section key={name}>
        <h2>{name.replace(/\s*\d{4}$/, '')} <small><bdi dir="ltr">{name.match(/\d{4}/)?.[0]}</bdi></small></h2>
        <ul>{items.map((one) => {
          const [first] = one.pieces, whole = one.status.key === 'completed', [name] = namesOf(one);
          return (
            <li key={one.key}><Link className="spot" to={one.to}>
              <Relief small src={first?.picture} shown={whole ? 1 : 0} words={first?.wish || first?.name} />
              <strong>{one.kind ? <>{one.kind}{name && <>: <bdi>{name}</bdi></>}</> : <bdi>{first?.name}</bdi>}</strong>
              <span>{one.status.text}{{ delivered: t(' في ', ' on '), ordered: t('، طُلب في ', ', ordered on '), sent: t('، أُرسل في ', ', sent on ') }[one.when]}<time dateTime={one.day}>{shortDay(one.day, lang)}</time></span>
              <span><bdi dir="ltr">{one.number}</bdi>{one.pieces.length > 1 && <>{t('، ', ', ')}{countWords('product', one.units, lang)}</>}</span>
              <Costs of={one} />
            </Link></li>
          );
        })}</ul>
      </section>
    ))}</section>
  );
}

/** No order yet: a product of the shop that is still only carved. */
function Nothing({ title }: { title: string }) {
  const { t, lang } = useLang();
  const { data } = useLoad('pieces', shop.all), piece = data?.find((one) => one.images[0]);
  return (
    <section className="mo-now mo-nothing">
      <div className="mo-now-words"><p className="mo-title">{title}</p><h1>{t('لا طلبات بعد', 'No orders yet')}</h1><p className="mo-say">{t('حين تطلب من المتجر، ترى هنا أين وصل طلبك وما الخطوة التالية.', 'When you order from the shop, you see here where your order is and what comes next.')}</p><Link className="solid" to="/shop">{t('تسوّق المنتجات', 'Shop the products')}</Link></div>
      {piece && <Link className="mo-pieces" data-count="1" to={`/products/${piece.id}`} aria-label={nameOf(piece, lang)}><Relief src={piece.images[0]} className="mo-piece" eager /></Link>}
    </section>
  );
}

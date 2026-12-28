import { MessageCircle } from 'lucide-react';
import { useState, type ReactNode, type RefObject } from 'react';
import { Link } from 'react-router';
import { RATE } from '../account/words/rate';
import { useOrderRating } from '../account/storeRating';
import { calendarDay, dayOf } from '../lib/date';
import { useLang } from '../lib/lang';
import { Money } from '../lib/money';
import { photoProps } from '../lib/picture';
import { usePageSurface, useSurface } from '../lib/surface';
import type { OrderFacts } from '../orders/orderFacts';
import type { Order as Ordered } from '../orders/orders';
import { useOneOrder } from '../orders/useOneOrder';
import { useReturnRequest } from '../orders/useReturnRequest';
import { requestFacts, type RequestFacts } from '../requests/requestFacts';
import type { CustomerRequest } from '../requests/sentRequests';
import { Help, whatsappFor } from '../parts/Help';
import { usePictures } from '../parts/Pictures';
import { Stars } from '../parts/Stars';
import { Failed } from '../parts/States';
import { SentPictures } from '../repair/SentPictures';
import { Pieces, type Shown } from './Pieces';
import { Paper, Receipt } from './Receipt';
import { ReturnForm } from './ReturnForm';
import { RoadWords, useRoad } from './Road';
import { WORDS } from './words';

type Head = Pick<OrderFacts, 'stages' | 'stopped' | 'status'> | Pick<RequestFacts, 'stages' | 'stopped' | 'status'>;

/** The first screen of an order: its products on the wall, coloured as far as it has come, and where it is now. */
function Now({ of, pieces, name, custom, reason, about }: { of: Head; pieces: Shown[]; name: ReactNode; custom?: boolean; reason?: ReactNode; about: string }) {
  const { t, lang } = useLang();
  const road = useRoad(of.stages), over = WORDS[lang].over[of.status.key as keyof typeof WORDS.ar.over];
  const surface = useSurface(pieces.find((one) => one.picture)?.picture ?? undefined);
  usePageSurface(of.stopped ? null : surface);
  const ask = <a className="solid" href={whatsappFor(about)} target="_blank" rel="noreferrer"><MessageCircle aria-hidden /> {t('اسأل عن هذا الطلب على واتساب', 'Ask about this order on WhatsApp')}</a>;
  return (
    <section className="mo-now" data-over={of.stopped || undefined}>
      <div className="mo-now-words">
        <p className="mo-name"><Link to="/orders">{t('كل طلباتي', 'All my orders')}</Link> <span aria-hidden="true">/</span> {name}</p>
        {of.stopped ? <div className="mo-road"><h1>{over?.name ?? of.status.text}</h1><p className="mo-say">{reason ?? over?.line}</p>{ask}</div> : <RoadWords stages={of.stages} road={road} custom={custom}>{ask}</RoadWords>}
      </div>
      <Pieces of={pieces} share={of.stopped ? 0 : road.share} eager />
    </section>
  );
}

const Says = ({ about, children }: { about: ReactNode; children: ReactNode }) => <div className="mo-says"><h2>{about}</h2><div>{children}</div></div>;

export const OneOrder = ({ id }: { id: number }) => <div className="easy"><Order id={id} /></div>;

function Order({ id }: { id: number }) {
  const { t } = useLang();
  const { state, order, facts, problem, retry } = useOneOrder(id);
  if (state === 'missing') return <><div className="mo-alone"><h1>{t('لم نجد هذا الطلب', 'We could not find this order')}</h1><p>{t('ربما حُذف أو لا يخص حسابك.', 'It may have been removed or belong to another account.')}</p><Link className="solid" to="/orders">{t('افتح كل طلباتي', 'Open all my orders')}</Link></div><Help /></>;
  if (state === 'failed') return <><div className="mo-alone"><h1>{t('تعذّر تحميل الطلب', 'The order did not load')}</h1><Failed onRetry={retry}>{problem}</Failed></div><Help /></>;
  if (!order || !facts) return <div className="mo-alone" aria-busy="true"><p role="status">{t('جارٍ تحميل الطلب…', 'Loading the order…')}</p></div>;
  return <Opened order={order} facts={facts} />;
}

function Opened({ order, facts }: { order: Ordered; facts: OrderFacts }) {
  const { t, lang } = useLang(), { shipping } = order, about = t(`مرحباً، عندي سؤال عن الطلب ${facts.number}`, `Hello, I have a question about order ${facts.number}`);
  const { received, rating, ask } = useOrderRating(order), { place, form, first, ...back } = useReturnRequest(order);
  return (
    <article className="mo-order">
      <Now of={facts} about={about} name={<bdi dir="ltr">{facts.number}</bdi>} pieces={facts.products.map((one) => ({ key: one.id, name: one.name, picture: one.picture }))} />
      <div className="mo-rest">
        <Receipt facts={facts} />
        <div className="mo-all-says">
          {facts.address && <Says about={facts.status.key === 'completed' ? t('وصل إلى', 'It arrived at') : facts.stopped ? t('كان متجهاً إلى', 'It was going to') : t('يصل إلى', 'It goes to')}><p className="mo-big"><bdi>{facts.address}</bdi></p>{(shipping?.recipient_name || shipping?.recipient_phone) && <p>{shipping.recipient_name && <bdi>{shipping.recipient_name}</bdi>}{shipping.recipient_name && shipping.recipient_phone && t('، ', ', ')}{shipping.recipient_phone && <bdi dir="ltr">{shipping.recipient_phone}</bdi>}</p>}</Says>}
          {facts.payment && <Says about={t('الدفع', 'Payment')}><p className={facts.abroad ? undefined : 'mo-big'}>{facts.payment}</p></Says>}
          {order.note && <Says about={t('ملاحظتك', 'Your note')}><p dir="auto">{order.note}</p></Says>}
          {(facts.status.key === 'new' || facts.status.key === 'processing') && <Says about={t('تريد الإلغاء أو تغيير شيء؟', 'To cancel or change something')}><p>{t('راسلنا أو اتصل بنا قبل أن يخرج الطلب من المتجر، واذكر رقمه.', 'Message us or call us before the order leaves the shop, and give its number.')}</p><Link className="outline" to="/contact">{t('اكتب لنا رسالة من الموقع', 'Write to us on this site')}</Link></Says>}
          {received && <Says about={t('كيف كان تعاملك معنا؟', 'How was the store?')}>
            {rating ? <p className="mo-rated"><Stars value={rating.rating} /> {RATE[lang].states[rating.status]}</p> : <button className="outline" onClick={ask}>{RATE[lang].ask}</button>}
          </Says>}
          {facts.returns && (back.asked || back.offered || back.ended) && <Says about={t('الإرجاع', 'Returns')}><div ref={place as RefObject<HTMLDivElement>} tabIndex={-1} className="mo-back">
            {back.asked && <><p>{back.asked.text} <bdi dir="ltr">{back.asked.reference}</bdi></p><ul>{back.asked.units.map((unit) => (
              <li key={unit.id}>
                <span><bdi>{unit.name}</bdi>{unit.label && <> {unit.label}</>}</span>
                <span>{unit.text}</span>
              </li>
            ))}</ul></>}
            {back.offered && !back.open && <><p>{back.lastDay ? t(`تستطيع أن تطلب الإرجاع حتى ${back.lastDay}.`, `You can ask for a return until ${back.lastDay}.`) : t('تستطيع أن تطلب الإرجاع.', 'You can ask for a return.')}</p><button className="outline" onClick={back.start}>{t('أريد أن أُرجع شيئاً', 'I want to return something')}</button></>}
            {back.ended && <p>{back.ended}</p>}
          </div></Says>}
        </div>
      </div>
      {back.offered && back.open && <ReturnForm of={back} form={form} first={first} />}
      <Help about={about} />
    </article>
  );
}

/** The picture a customer sent. Its file can be gone: then nothing is said about it. */
function OwnPhoto({ src }: { src: string }) {
  const { t } = useLang();
  const [gone, setGone] = useState(false), name = t('الصورة التي أرسلتها', 'The picture you sent'), [viewer, open] = usePictures([src], name);
  return gone ? null : <Says about={name}><button onClick={() => open(0)} aria-label={t('كبّر الصورة', 'Enlarge the picture')}><img className="mo-own-photo" src={src} alt="" loading="lazy" onError={() => setGone(true)} /></button>{viewer}</Says>;
}

/** A custom order or a wholesale request, on the same wall. Without a picture, the customer's own words are carved there. */
export function OneRequest({ request }: { request: CustomerRequest }) {
  const { t, lang } = useLang();
  const facts = requestFacts(request, lang), about = t(`مرحباً، عندي سؤال عن ${facts.kindText} رقم ${facts.id}`, `Hello, I have a question about request number ${facts.id}`);
  const details = ([
    [t('الجهة', 'Organization'), facts.organization && <><bdi>{facts.organization}</bdi>{facts.organizationType && `، ${facts.organizationType}`}</>], [t('الهاتف', 'Phone'), facts.phone && <bdi dir="ltr">{facts.phone}</bdi>],
    [t('مدينة التسليم', 'Delivery city'), facts.city && <bdi>{facts.city}</bdi>], [t('موعد التسليم', 'Delivery date'), facts.date && calendarDay(facts.date, lang)], [t('إضافات', 'Extras'), facts.extras.join(lang === 'ar' ? '، ' : ', ')],
  ] as [string, ReactNode][]).filter(([, value]) => value);
  return (
    <article className="mo-order">
      <Now of={facts} about={about} name={<>{facts.kindText} <bdi dir="ltr">#{facts.id}</bdi></>} custom reason={facts.reason && <span dir="auto">{facts.reason}</span>}
        pieces={facts.products.map((one) => ({ key: one.position, name: one.name ?? facts.kindText, picture: one.picture ?? facts.repair?.photo ?? (facts.products.length === 1 ? facts.photo : null), wish: one.wish }))} />
      <div className="mo-rest">
        <Paper label={facts.name}>
          <header><p>{facts.kindText} <bdi dir="ltr">#{facts.id}</bdi></p><time dateTime={facts.sentOn}>{dayOf(facts.sentOn, lang)}</time></header>
          <ul className="mo-bought">{facts.products.map((one) => <li key={one.position}><div>{one.picture && <img {...photoProps(one.picture, '64px')} alt="" width={112} height={140} loading="lazy" />}<span>{one.name && <bdi>{one.name}</bdi>}{one.wish && <em dir="auto">{one.wish}</em>}</span><bdi dir="ltr">× {one.quantity}</bdi></div></li>)}</ul>
          <dl>
            {facts.budget && <div><dt>{facts.budget.perUnit ? t('ميزانيتك لكل منتج', 'Your budget for each') : t('ميزانيتك', 'Your budget')}</dt><dd><Money amount={facts.budget.amount} /></dd></div>}
            {facts.agreedPrice !== null && <div className="mo-total"><dt>{t('السعر المتفق عليه', 'The agreed price')}</dt><dd><Money amount={facts.agreedPrice} /></dd></div>}
          </dl>
        </Paper>
        <div className="mo-all-says">
          {details.map(([name, value]) => <Says key={name} about={name}><p className="mo-big">{value}</p></Says>)}
          {facts.note && <Says about={t('ما كتبته', 'What you wrote')}><p dir="auto">{facts.note}</p></Says>}
          {facts.repair && <Says about={t('ما أرسلته إلى المتجر', 'What you sent to the store')}><SentPictures of={facts.repair} /></Says>}
          {facts.photo && <OwnPhoto src={facts.photo} />}
          <Says about={facts.canAskToCancel ? t('سؤال، أو تريد الإلغاء؟', 'A question, or to cancel it') : t('عندك سؤال؟', 'A question?')}><Link className="outline" to={facts.contact}>{t('اكتب لنا رسالة من الموقع', 'Write to us on this site')}</Link></Says>
        </div>
      </div>
    </article>
  );
}

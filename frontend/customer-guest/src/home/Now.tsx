import { Link } from 'react-router';
import { useLatestOrders } from '../account/useLatestOrders';
import { ACCOUNT_COPY } from '../account/words/account';
import { counted } from '../lib/count';
import { shortDay } from '../lib/date';
import { useLang } from '../lib/lang';
import { nextOf, nowOf, shareOf, WORDS } from '../my-orders/words';
import { Relief } from '../parts/Relief';
import { Failed } from '../parts/States';
import { usePicture } from './usePicture';

const ORDERS_LEFT = { one: 'طلب آخر لم يصل بعد', two: 'طلبان آخران لم يصلا بعد', few: 'طلبات أخرى لم تصل بعد', many: 'طلباً آخر لم يصل بعد', other: 'طلب آخر لم يصل بعد' };
const WITH_IT = { one: 'ومعه منتج آخر', two: 'ومعه منتجان آخران', few: 'منتجات أخرى', many: 'منتجاً آخر', other: 'منتج آخر' };

/** What the customer comes for most: the order that is on its way, with its product coloured as far as it has come. */
export function Now({ orders, requests }: { orders: Parameters<typeof useLatestOrders>[0]; requests: Parameters<typeof useLatestOrders>[1] }) {
  const { t, lang } = useLang();
  const { state, problem, retry, first, others } = useLatestOrders(orders, requests), words = ACCOUNT_COPY[lang];
  const seen = usePicture(first?.pieces ?? []);
  const shop = <Link className="solid" to="/shop">{t('تسوّق المنتجات', 'Shop the products')}</Link>;
  if (state === 'loading') return <section className="hm-now" aria-busy="true"><p role="status">{words.ordersLoading}…</p></section>;
  if (state === 'failed') return <section className="hm-now"><div className="hm-now-words"><Failed onRetry={retry}><strong>{words.ordersError}.</strong> {problem}</Failed></div></section>;
  if (!first) return <section className="hm-now"><div className="hm-now-words"><h2>{t('لا طلبات بعد', 'No orders yet')}</h2><p>{words.ordersEmptyHint}</p>{shop}</div></section>;
  const { going, stages, kind, pieces } = first, stage = WORDS[lang][kind ? 'request' : 'stage'], now = going ? nowOf(stages) : undefined, next = going ? nextOf(stages, stage) : null;
  const shown = seen ?? pieces[0], more = pieces.length - 1, arrived = first.status.key === 'completed', open = t('افتح الطلب', 'Open the order');
  return (
    <section className="hm-now" aria-label={going ? t('طلبك الآن', 'Your order now') : t('آخر طلب', 'Your last order')}>
      <div className="hm-now-words">
        <h2>{now ? stage[now.key].name : t('لا شيء في الطريق الآن', 'Nothing is on its way now')}</h2>
        <p><bdi>{shown?.name}</bdi>{more > 0 && <>{t('، ', ', ')}{more > 2 && t('ومعه ', '')}{counted(more, lang, WITH_IT, ['more product', 'more products'])}</>}</p>
        {next && <p>{t('الخطوة التالية: ', 'Next step: ')}<strong>{next}</strong></p>}
        {!going && <p>{arrived ? t('وصلك آخر طلب في ', 'Your last order arrived on ') : t('آخر طلب: ', 'Your last order: ')}{!arrived && <>{first.status.text}{first.when === 'sent' ? t('، أُرسل في ', ', sent on ') : t('، طُلب في ', ', ordered on ')}</>}<time dateTime={first.day}>{shortDay(first.day, lang)}</time></p>}
        <div className="hm-do">{!going && shop}<Link className={going ? 'solid' : 'outline'} to={first.to} aria-label={`${open} ${first.number}`}>{going ? open : t('افتح آخر طلب', 'Open the last order')}</Link></div>
        {problem && <Failed onRetry={retry}><strong>{words.ordersError}.</strong> {problem}</Failed>}
        {others > 0 && <Link className="link" to="/orders">{t('وعندك ', '')}{counted(others, lang, ORDERS_LEFT, ['more order has not arrived yet', 'more orders have not arrived yet'])}</Link>}
      </div>
      {seen !== undefined && shown && <Relief key={first.key} src={shown.picture} words={shown.wish || shown.name} alt={shown.name} shown={going ? shareOf(stages) : arrived ? 1 : 0} ratio={0.8} eager className="hm-now-piece" />}
    </section>
  );
}

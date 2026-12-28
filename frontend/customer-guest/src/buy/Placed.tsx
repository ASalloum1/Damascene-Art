import { useEffect, useRef } from 'react';
import { Link } from 'react-router';
import { useLang } from '../lib/lang';
import { Money } from '../lib/money';
import { photoProps } from '../lib/picture';
import { usePageSurface, useSurface } from '../lib/surface';
import { Pieces } from '../my-orders/Pieces';
import { nextOf, WORDS } from '../my-orders/words';
import { PLACED } from '../orders/checkoutWords';
import { usePlacedOrder } from '../orders/usePlacedOrder';
import { Help } from '../parts/Help';
import '../styles/buy.css';
import '../styles/my-orders.css';

/** The order is with the store: its products are half photo and half carving, and the three things that come are carved below, each with who does it. */
export function Placed() {
  const { t, lang } = useLang();
  const order = usePlacedOrder(), words = PLACED[lang], stages = WORDS[lang].stage;
  // The ground of the order's own page, which opens from here.
  usePageSurface(useSurface(order?.products.find((one) => one.picture)?.picture ?? undefined));
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => title.current?.focus({ preventScroll: true }), []);
  if (!order) {
    return (
      <div className="easy"><div className="cart by"><h1>{words.none}</h1><div className="notice"><p>{words.noneHow}</p><Link className="solid" to="/orders">{t('افتح طلباتي', 'Open my orders')}</Link><Link className="outline" to="/shop">{t('تصفّح المنتجات', 'Browse the products')}</Link></div></div><Help /></div>
    );
  }
  const { number, amounts, address, abroad, payment, invoice, products, to } = order;
  const next: [string, string][] = [
    [stages.processing.name, t('نحن نحضّر منتجاتك للشحن. ليس عليك شيء الآن.', 'We make your products ready to ship. There is nothing for you to do now.')],
    [stages.shipped.name, abroad ? t('نتواصل معك قبل ذلك لنتفق على الشحن والدفع، ثم نشحنه.', 'Before that we contact you to agree on the shipping and the payment. Then we ship it.') : t('نسلّم طلبك للمندوب، ويتصل بك.', 'We hand your order to the courier, who calls you.')],
    [stages.completed.ahead!, abroad ? t('تستلمه على العنوان الذي اخترته.', 'You receive it at the address you chose.') : t('أنت تدفع للمندوب نقداً: ثمن المنتجات، ثم أجرة التوصيل.', 'You pay the courier in cash: the price of the products, then the delivery.')],
  ];
  return (
    <div className="easy">
      <section className="mo-now by-placed">
        <div className="mo-now-words">
          <p className="mo-name" role="status">{words.thanks}. <span className="by-number">{words.number} <bdi dir="ltr">{number}</bdi></span></p>
          <div className="mo-road">
            <h1 ref={title} tabIndex={-1}>{stages.new.name}</h1>
            <p className="mo-say">{t('الخطوة التالية:', 'Next step:')} <strong>{nextOf(order.stages, stages)}</strong>. {t('ترى أين وصل طلبك في أي وقت من صفحته.', 'You can see where your order is at any time on its page.')}</p>
            <div className="by-do"><Link className="solid" to={to}>{t('افتح طلبي', 'Open my order')}</Link><Link className="link" to="/shop">{t('تابع التسوق', 'Continue shopping')}</Link></div>
          </div>
        </div>
        <Pieces of={products.map(({ id, name, picture }) => ({ key: id, name, picture }))} share={0.5} eager />
      </section>
      <section className="by-after" aria-labelledby="by-after">
        <h2 id="by-after">{t('ماذا يحدث بعد ذلك؟', 'What happens after that?')}</h2>
        <ol>{next.map(([name, line]) => <li key={name}><p className="carved">{name}</p><p>{line}</p></li>)}</ol>
        <dl>
          <div><dt>{t('طلبت', 'You ordered')}</dt><dd><ul className="by-bought">{products.map((one) => (
            <li key={one.id}>{one.picture ? <img {...photoProps(one.picture, '56px')} alt="" width={112} height={128} loading="lazy" /> : <span />}<span><bdi>{one.name}</bdi>{one.quantity > 1 && <> <b><bdi dir="ltr">× {one.quantity}</bdi></b></>}</span><Money amount={one.sum} /></li>
          ))}</ul></dd></div>
          <div className="by-sums">
            {amounts.discount && <div><dt>{words.discount}</dt><dd><Money amount={-amounts.discount} /></dd></div>}
            <div className="by-total"><dt>{words.total}</dt><dd><Money amount={amounts.total} /></dd></div>
            <dd className="by-pays">{abroad ? payment : t('تدفعه عند الاستلام، بالإضافة إلى أجرة توصيل المندوب.', "You pay it when it arrives, plus the courier's delivery fee.")}</dd>
          </div>
          {address && <div><dt>{t('يصل إلى', 'It goes to')}</dt><dd><bdi>{address}</bdi></dd></div>}
          {invoice && <div><dt>{t('الفاتورة', 'The invoice')}</dt><dd className="by-letter">{invoice.split(/(\S+@\S+)/).map((part, at) => (at % 2 ? <bdi key={at} dir="ltr">{part}</bdi> : part))}</dd></div>}
        </dl>
      </section>
      <Help />
    </div>
  );
}

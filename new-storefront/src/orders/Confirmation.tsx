import { Check } from 'lucide-react';
import { Link } from 'react-router';
import { useLang } from '../lib/lang';
import { Money } from '../lib/money';
import { hideBroken } from '../lib/picture';
import { PageHead } from '../parts/States';
import { PLACED } from './checkoutWords';
import { usePlacedOrder } from './usePlacedOrder';
import { SHIPPING } from './words';
import '../styles/orders.css';

export function Confirmation() {
  const { lang } = useLang();
  const words = PLACED[lang], order = usePlacedOrder();
  if (!order) {
    return (
      <div className="page">
        <PageHead title={words.none}><p>{words.noneHow}</p></PageHead>
        <div className="placed-do"><Link className="solid" to="/orders">{words.myOrders}</Link><Link className="outline" to="/shop">{words.shop}</Link></div>
      </div>
    );
  }
  const { number, invoice, to, products, shipping, abroad, payment, address, amounts } = order;
  return (
    <div className="page placed">
      <header className="placed-head">
        <span className="placed-mark" aria-hidden="true"><Check /></span>
        <h1>{words.thanks}</h1>
        <p>{words.number}: <strong><bdi dir="ltr">{number}</bdi></strong></p>
        {invoice && <p>{invoice}</p>}
        <div className="placed-do"><Link className="solid" to={to}>{words.view}</Link><Link className="outline" to="/shop">{words.shop}</Link></div>
      </header>
      <section className="bill placed-bill" aria-labelledby="placed-bill">
        <h2 id="placed-bill">{words.details}</h2>
        <ul aria-label={words.products}>
          {products.map(({ id, productId, name, picture, quantity, sum }) => (
            <li key={id} className="bill-line">
              <span className="bill-picture">{picture && <img src={picture} alt="" onError={hideBroken} width={64} height={80} />}</span>
              <p className="bill-name"><bdi>{name || `#${productId}`}</bdi> × <bdi>{quantity}</bdi></p>
              <strong><Money amount={sum} /></strong>
            </li>
          ))}
        </ul>
        <dl>
          {shipping && <div><dt>{SHIPPING[lang].label}</dt><dd>{shipping}</dd></div>}
          {amounts.discount !== null && <div><dt>{words.discount}</dt><dd><Money amount={-amounts.discount} /></dd></div>}
          {!abroad && payment && <div><dt>{words.payment}</dt><dd><bdi>{payment}</bdi></dd></div>}
          {address && <div><dt>{words.address}</dt><dd><bdi>{address}</bdi></dd></div>}
          <div className="bill-total"><dt>{words.total}</dt><dd><Money amount={amounts.total} /></dd></div>
        </dl>
        {abroad && payment && <p>{payment}</p>}
      </section>
    </div>
  );
}

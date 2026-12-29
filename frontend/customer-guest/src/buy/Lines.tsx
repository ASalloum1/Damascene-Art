import { useLang } from '../lib/lang';
import { Money } from '../lib/money';
import { photoProps } from '../lib/picture';
import type { ProductToOrder } from '../orders/checkoutFacts';
import { Linked } from '../orders/limits';

/** The lines of the cart, as they were there. Quantities are changed in the cart. */
export function Lines({ of }: { of: ProductToOrder[] }) {
  const { t } = useLang();
  return (
    <ul className="lines">{of.map(({ id, name, picture, quantity, each, sum, soldOut, overLimit, atLimit }) => (
      <li key={id} className="line" data-problem={Boolean(soldOut || overLimit) || undefined}>
        <div className="line-picture">{picture && <img {...photoProps(picture, '112px')} alt="" width={112} height={140} loading="lazy" />}</div>
        <div className="line-words"><p className="by-name"><bdi>{name}</bdi></p>{each !== null && <p className="fine"><Money amount={each} /> {t('للواحد', 'each')}</p>}<p className="line-note">{soldOut ?? overLimit}{atLimit && <>{overLimit && ' '}<Linked of={atLimit} /></>}</p></div>
        <div className="line-end">{sum !== null && <strong><Money amount={sum} /></strong>}<p>{t('الكمية', 'Quantity')} {quantity}</p></div>
      </li>
    ))}</ul>
  );
}

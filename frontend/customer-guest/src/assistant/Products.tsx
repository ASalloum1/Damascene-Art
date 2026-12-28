import { Link } from 'react-router';
import { shop, type Piece } from '../lib/api';
import { nameOf, useLang } from '../lib/lang';
import { useLoad } from '../lib/load';
import { Money } from '../lib/money';
import { hideBroken, photoProps } from '../lib/picture';
import type { Shown } from './chat';
import '../styles/assistant-products.css';

/**
 * The products of an answer, a row each, with the assistant's reason under the name. The shop's own lists say what a product is
 * called and what it costs today, so a conversation opened again days later shows no old price.
 */
export function Products({ shown }: { shown: Shown[] }) {
  const { t } = useLang(), onSale = useLoad('pieces', shop.all), all = onSale.data;
  const soldOut = useLoad(all && shown.some(({ id }) => !all.some((one) => one.id === id)) ? 'sold-out' : null, shop.soldOut);
  const failed = all ? soldOut.failed && !soldOut.data && soldOut : onSale.failed && onSale;
  if (failed) return <p className="as-products" role="alert">{t('لم تصل المنتجات من الخادم.', 'The products did not arrive from the server.')} <button type="button" className="link" onClick={failed.retry}>{t('حاول مجدداً', 'Try again')}</button></p>;
  return (
    <ul className="as-products">
      {shown.map(({ id, reason }) => {
        const piece = all?.find((one) => one.id === id) ?? soldOut.data?.find((one) => one.id === id);
        if (piece) return <li key={id}><Row piece={piece} reason={reason} /></li>;
        if (all && soldOut.data) return <li key={id} className="as-gone">{t('هذا المنتج لم يعد في المتجر', 'This product is no longer in the shop')}</li>;
        return <li key={id}><span className="as-product" aria-hidden="true"><i /><span><small>{reason}</small></span></span></li>;
      })}
    </ul>
  );
}

function Row({ piece, reason }: { piece: Piece; reason: string }) {
  const { t, lang } = useLang(), [first] = piece.images;
  return (
    <Link className="as-product" to={`/products/${piece.id}`}>
      <i>{first && <img {...photoProps(first, '76px', hideBroken)} alt="" width={76} height={84} />}</i>
      <span>{nameOf(piece, lang)}{reason && <small>{reason}</small>}</span>
      {piece.in_stock ? <strong><Money amount={piece.price} />{piece.was && <s aria-label={t('السعر السابق', 'Price before')}><Money amount={piece.was} /></s>}</strong> : <em>{t('غير متوفر حالياً', 'Not available right now')}</em>}
    </Link>
  );
}

import { Link, useLocation } from 'react-router';
import type { Piece } from '../lib/api';
import { nameOf, useLang } from '../lib/lang';
import { Money } from '../lib/money';

/** The piece's name and its price, together the way to it, under each demonstration. Its own page already says all that. */
export function PieceLine({ piece }: { piece: Piece }) {
  const { t, lang } = useLang();
  const page = `/products/${piece.id}`;
  if (useLocation().pathname === page) return null;
  return (
    <p className="piece-line">
      <Link className="piece-way" to={page}><span>{nameOf(piece, lang)}</span>{piece.in_stock && <> <span className="piece-price"><Money amount={piece.price} /> {piece.was && <s><span className="sr">{t('السعر السابق', 'Price before')}</span> <Money amount={piece.was} /></s>}</span></>}</Link>
      {!piece.in_stock && <><span className="piece-away">{t('غير متوفر حالياً', 'Not available right now')}</span> <Link to={`/custom-order?product=${piece.id}`}>{t('اطلبه كطلب مخصص', 'Ask for it as a custom order')}</Link></>}
    </p>
  );
}

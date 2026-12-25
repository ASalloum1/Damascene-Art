import { Link, useLocation } from 'react-router';
import type { Piece } from '../lib/api';
import { nameOf, useLang } from '../lib/lang';
import { Money } from '../lib/money';

/** The piece's name, its price and the way to it, under each demonstration. Its own page already says all that. */
export function PieceLine({ piece }: { piece: Piece }) {
  const { t, lang } = useLang();
  const page = `/products/${piece.id}`;
  if (useLocation().pathname === page) return null;
  return (
    <p className="piece-line">
      <Link to={page}>{nameOf(piece, lang)}</Link>
      {piece.in_stock ? <span><Money amount={piece.price} /> {piece.was && <s aria-label={t('السعر السابق', 'Price before')}><Money amount={piece.was} /></s>}</span>
        : <><span className="piece-away">{t('غير متوفر حالياً', 'Not available right now')}</span> <Link to={`/custom-order?product=${piece.id}`}>{t('اطلبه كطلب مخصص', 'Ask for it as a custom order')}</Link></>}
    </p>
  );
}

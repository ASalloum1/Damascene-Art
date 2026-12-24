import { Link } from 'react-router';
import type { Piece } from '../lib/api';
import { nameOf, useLang } from '../lib/lang';
import { Money } from '../lib/money';

/** The piece's name, its price and the way to it, under each demonstration. */
export function PieceLine({ piece }: { piece: Piece }) {
  const { t, lang } = useLang();
  return (
    <p className="piece-line">
      <Link to={`/piece/${piece.id}`}>{nameOf(piece, lang)}</Link>
      {piece.in_stock ? <span><Money amount={piece.price} /> {piece.was && <s aria-label={t('السعر السابق', 'Price before')}><Money amount={piece.was} /></s>}</span> : <span>{t('غير متوفر حالياً', 'Not available right now')}</span>}
    </p>
  );
}

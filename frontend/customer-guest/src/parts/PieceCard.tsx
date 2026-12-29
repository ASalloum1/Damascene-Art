import { Star } from 'lucide-react';
import { memo, useState } from 'react';
import { Link, useViewTransitionState } from 'react-router';
import { Heart } from '../account/Heart';
import type { Piece } from '../lib/api';
import { nameOf, useLang } from '../lib/lang';
import { Money } from '../lib/money';
import { photoProps } from '../lib/picture';
import { averageOf } from '../lib/rate';
import { surfaceStyle, useSurface } from '../lib/surface';

// A finger cannot hover, so a phone does not fetch the second pictures. A mouse or the keyboard fetches one when it reaches the card,
// and the wipe waits until the picture is here.
const hovers = matchMedia('(hover: hover) and (pointer: fine)').matches;

const CARD = '(max-width: 900px) 46vw, 23vw';

/** A piece on its own surface: the card takes its colour from the table the piece was photographed on. Its second picture comes in behind a cut edge. */
export const PieceCard = memo(function PieceCard({ piece, eager = false }: { piece: Piece; eager?: boolean }) {
  const { t, lang } = useLang();
  const [first, second] = piece.images;
  const [reached, setReached] = useState(false);
  const surface = useSurface(first);
  const opening = useViewTransitionState(`/products/${piece.id}`); // its photo becomes the photo of its page
  const focus = surface ? `${Math.round(surface.x * 100)}% ${Math.round(surface.y * 100)}%` : undefined;
  return (
    <Link className="card ground" to={`/products/${piece.id}`} viewTransition onPointerEnter={() => setReached(true)} onFocus={() => setReached(true)} style={surfaceStyle(surface)} data-ready={surface ? true : undefined}>
      <span className="card-picture" style={opening ? { viewTransitionName: 'piece-photo' } : undefined}>
        {first && <img {...photoProps(first, CARD)} alt="" width={1120} height={1400} loading={eager ? 'eager' : 'lazy'} style={{ objectPosition: focus }} />}
        {!first && <span className="no-picture">{t('لا توجد صورة بعد', 'No picture yet')}</span>}
        {hovers && reached && second && <img className="next" {...photoProps(second, CARD)} alt="" width={1120} height={1400} onLoad={(event) => { event.currentTarget.dataset.here = ''; }} />}
      </span>
      <span className="card-name">{nameOf(piece, lang)}</span>
      <span className="card-price">
        {piece.in_stock ? <span><Money amount={piece.price} />{piece.was && <s aria-label={t('السعر السابق', 'Price before')}><Money amount={piece.was} /></s>}</span> : <span>{t('غير متوفر حالياً', 'Not available right now')}</span>}
        {piece.rate !== null && <span className="card-rate"><Star aria-hidden /><bdi>{averageOf(piece.rate)}</bdi><span className="sr"> {t('من 5', 'out of 5')}</span></span>}
      </span>
    </Link>
  );
});

/** A card in a list, with the heart beside its link: one control never stands inside another. */
export const PieceItem = ({ piece, eager }: { piece: Piece; eager?: boolean }) => <li className="card-item"><PieceCard piece={piece} eager={eager} /><Heart piece={piece} /></li>;

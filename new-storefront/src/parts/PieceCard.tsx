import { memo } from 'react';
import { Link, useViewTransitionState } from 'react-router';
import type { Piece } from '../lib/api';
import { nameOf, useLang } from '../lib/lang';
import { Money } from '../lib/money';
import { surfaceStyle, useSurface } from '../lib/surface';

/** A piece on its own surface: the card takes its colour from the table the piece was photographed on. */
export const PieceCard = memo(function PieceCard({ piece, eager = false }: { piece: Piece; eager?: boolean }) {
  const { t, lang } = useLang();
  const surface = useSurface(piece.images[0]);
  const opening = useViewTransitionState(`/piece/${piece.id}`); // its photo becomes the photo of its page
  const focus = surface ? `${Math.round(surface.x * 100)}% ${Math.round(surface.y * 100)}%` : undefined;
  return (
    <Link className="card ground" to={`/piece/${piece.id}`} viewTransition style={surfaceStyle(surface)} data-ready={surface ? true : undefined}>
      <span className="card-picture" style={opening ? { viewTransitionName: 'piece-photo' } : undefined}>{piece.images[0] && <img src={piece.images[0]} alt="" width={1120} height={1400} loading={eager ? 'eager' : 'lazy'} style={{ objectPosition: focus }} />}</span>
      <span className="card-name">{nameOf(piece, lang)}</span>
      <span className="card-price">
        {piece.in_stock ? <><Money amount={piece.price} />{piece.was && <s aria-label={t('السعر السابق', 'Price before')}><Money amount={piece.was} /></s>}</> : t('غير متوفر حالياً', 'Not available right now')}
      </span>
    </Link>
  );
});

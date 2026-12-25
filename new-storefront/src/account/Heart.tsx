import { Heart as Icon } from 'lucide-react';
import type { Piece } from '../lib/api';
import { nameOf, useLang } from '../lib/lang';
import '../styles/heart.css';
import { useHeart } from './useHeart';

type Props = { piece: Piece; className?: string };

/**
 * Saves a product to the wishlist, or takes it out. A sold-out product can only be taken out. It is a control of its
 * own: on a card it stands beside the card's link, not inside it.
 */
export function Heart({ piece, className = '' }: Props) {
  const { t, lang } = useLang();
  const { saved, busy, press } = useHeart(piece);
  if (!piece.in_stock && !saved) return null;
  const name = nameOf(piece, lang);
  return (
    <button type="button" className={`heart ${className}`} aria-pressed={saved} aria-busy={busy || undefined} onClick={() => void press()} aria-label={t(`إضافة ${name} إلى المفضلة`, `Add ${name} to your wishlist`)}>
      <Icon aria-hidden />
    </button>
  );
}

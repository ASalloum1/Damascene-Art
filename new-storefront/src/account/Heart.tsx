import { Heart as Icon } from 'lucide-react';
import type { Piece } from '../lib/api';
import '../styles/heart.css';
import { useHeart } from './useHeart';

/** Saves a product to the wishlist, or takes it out. It is a control of its own: on a card it stands beside the card's link, not inside it. */
export function Heart({ piece, className = '' }: { piece: Piece; className?: string }) {
  const { saved, busy, press, offered, label } = useHeart(piece);
  if (!offered) return null;
  return (
    <button type="button" className={`heart ${className}`} aria-pressed={saved} aria-busy={busy || undefined} onClick={() => void press()} aria-label={label}>
      <Icon aria-hidden />
    </button>
  );
}

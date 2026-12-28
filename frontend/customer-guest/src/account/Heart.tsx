import { Heart as Icon } from 'lucide-react';
import type { Piece } from '../lib/api';
import { useLang } from '../lib/lang';
import '../styles/heart.css';
import { useHeart } from './useHeart';

/** Saves a product to the wishlist, or takes it out. It is a control of its own: on a card it stands beside the card's link, not inside it. `word`: on a phone it says in a word what it is. */
export function Heart({ piece, className = '', word }: { piece: Piece; className?: string; word?: boolean }) {
  const { t } = useLang();
  const { saved, busy, press, offered, label } = useHeart(piece);
  if (!offered) return null;
  return (
    <button type="button" className={`heart ${className}`} aria-pressed={saved} aria-busy={busy || undefined} onClick={() => void press()} aria-label={label}>
      <Icon aria-hidden />{word && <span>{t('المفضلة', 'Wishlist')}</span>}
    </button>
  );
}

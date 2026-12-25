import { Heart } from 'lucide-react';
import { useRef, type MouseEvent } from 'react';
import { Link } from 'react-router';
import { errorText } from '../lib/answer';
import type { Piece } from '../lib/api';
import { nameOf, useLang } from '../lib/lang';
import { useTitle } from '../lib/title';
import { PieceCard } from '../parts/PieceCard';
import { Empty, Failed, PageHead } from '../parts/States';
import '../styles/heart.css';
import '../styles/account-pages.css';
import '../styles/wishlist.css';
import { useHeart } from './useHeart';
import { useSettle } from './useSettle';
import { useWishes } from './wishlist';
import { WISHLIST_COPY } from './words/wishlist';

/** The saved products on their own grounds, as in the shop. The newest one stands first and large. */
export function Wishlist() {
  const { lang } = useLang();
  const words = WISHLIST_COPY[lang];
  useTitle(words.title);
  const { wishes, error, retry } = useWishes();
  const page = useRef<HTMLDivElement>(null);
  const list = useSettle<HTMLUListElement>(`${wishes?.map((wish) => wish.piece.id)}`);

  // The pressed heart leaves with its product, so the keyboard goes on from the next heart, or from the way to the shop.
  const goOn = (event: MouseEvent, at: number) => {
    if (event.detail > 0) return;
    requestAnimationFrame(() => {
      const hearts = page.current?.querySelectorAll<HTMLElement>('.heart') ?? [];
      (hearts[Math.min(at, hearts.length - 1)] ?? page.current?.querySelector<HTMLElement>('.notice a'))?.focus();
    });
  };
  return (
    <div className="page acct-page" ref={page}>
      <PageHead title={words.title}>{words.subtitle} {wishes && wishes.length > 0 && <strong>{words.count(wishes.length)}</strong>}</PageHead>
      {!wishes ? (error ? <Failed onRetry={retry}><strong>{words.errorTitle}</strong><br />{errorText(error, lang)}</Failed>
        : <div role="status" aria-label={words.loading}><ul className="grid wishes" aria-hidden="true">{Array.from({ length: 3 }, (_, i) => <li key={i} className="card-wait" />)}</ul></div>)
        : wishes.length === 0 ? <Empty action={<Link className="solid" to="/shop">{words.emptyAction}</Link>}><strong>{words.emptyTitle}</strong><p>{words.emptyText}</p></Empty>
          : <ul className="grid wishes" ref={list}>{wishes.map(({ piece }, at) => <li key={piece.id}><PieceCard piece={piece} eager={at < 3} /><Remove piece={piece} label={words.removeLabel(nameOf(piece, lang))} onGone={(event) => goOn(event, at)} />{at === 0 && piece.category && <Link className="wishes-kind" to={`/shop?category=${piece.category.id}`}>{nameOf(piece.category, lang)}</Link>}</li>)}</ul>}
    </div>
  );
}

function Remove({ piece, label, onGone }: { piece: Piece; label: string; onGone: (event: MouseEvent) => void }) {
  const { press } = useHeart(piece);
  return <button type="button" className="heart" data-on onClick={(event) => { void press(); onGone(event); }} aria-label={label}><Heart aria-hidden /></button>;
}

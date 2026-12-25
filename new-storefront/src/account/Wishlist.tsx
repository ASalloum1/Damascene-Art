import { Heart } from 'lucide-react';
import { Link } from 'react-router';
import { useLang } from '../lib/lang';
import { PieceCard } from '../parts/PieceCard';
import { Empty, Failed, PageHead } from '../parts/States';
import '../styles/heart.css';
import '../styles/account-pages.css';
import '../styles/wishlist.css';
import { useSettle } from './useSettle';
import { useWishlist } from './useWishlist';
import { WISHLIST_COPY } from './words/wishlist';

/** The saved products on their own grounds, as in the shop. The newest one stands first and large. */
export function Wishlist() {
  const { lang } = useLang();
  const words = WISHLIST_COPY[lang];
  const { state, problem, retry, count, wishes, shopLink } = useWishlist();
  const list = useSettle<HTMLUListElement>(`${wishes.map(({ piece }) => piece.id)}`);
  return (
    <div className="page acct-page">
      <PageHead title={words.title}>{words.subtitle} {count && <strong>{count}</strong>}</PageHead>
      {state === 'failed' ? <Failed onRetry={retry}><strong>{words.errorTitle}</strong><br />{problem}</Failed>
        : state === 'loading' ? <div role="status" aria-label={words.loading}><ul className="grid wishes" aria-hidden="true">{Array.from({ length: 3 }, (_, i) => <li key={i} className="card-wait" />)}</ul></div>
          : state === 'none' ? <Empty action={<Link className="solid" to="/shop" ref={shopLink}>{words.emptyAction}</Link>}><strong>{words.emptyTitle}</strong><p>{words.emptyText}</p></Empty>
            : <ul className="grid wishes" ref={list}>{wishes.map(({ piece, kind, removeLabel, removeControl, remove }, at) => <li key={piece.id}><PieceCard piece={piece} eager={at < 3} /><button type="button" className="heart" data-on ref={removeControl} onClick={remove} aria-label={removeLabel}><Heart aria-hidden /></button>{at === 0 && kind && <Link className="wishes-kind" to={kind.to}>{kind.name}</Link>}</li>)}</ul>}
    </div>
  );
}

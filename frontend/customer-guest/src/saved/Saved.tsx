import { Link } from 'react-router';
import { useWishlist, useWishPlace } from '../account/useWishlist';
import { WISHLIST_COPY } from '../account/words/wishlist';
import { usePicture } from '../home/usePicture';
import { shop, type Piece } from '../lib/api';
import { useLang } from '../lib/lang';
import { useLoad } from '../lib/load';
import { Money } from '../lib/money';
import { Help } from '../parts/Help';
import { Relief } from '../parts/Relief';
import { Failed } from '../parts/States';
import '../styles/saved.css';

/** The saved products hang on the customer's own wall. One that is taken away leaves its place carved, and that place brings it back. */
export function Saved() {
  const { t, lang } = useLang();
  const { state, problem, retry, count, places, keepPlace } = useWishlist(), words = WISHLIST_COPY[lang];
  return (
    <div className="easy">
      <div className="sv" data-state={state}>
        <header className="sv-head">
          <h1>{words.title}</h1>
          {state === 'loading' && <p role="status" aria-busy="true">{words.loading}</p>}
          {state === 'failed' && <Failed onRetry={retry}><strong>{words.errorTitle}.</strong> {problem}</Failed>}
          {state === 'some' && <><p>{count}. {t('اضغط على منتج لترى تفاصيله وتضيفه إلى السلة.', 'Press a product to see its details and add it to your cart.')}</p><Link className="link" to="/shop">{t('إلى المتجر', 'To the shop')}</Link></>}
          {state === 'none' && <><p><strong>{words.emptyTitle}.</strong> {words.emptyText}</p><Link className="solid" to="/shop">{t('تصفّح المنتجات', 'Browse the products')}</Link></>}
        </header>
        {state === 'none' && <Bare />}
        {places.length > 0 && <ul role="list">{places.map((piece, at) => <Place key={piece.id} piece={piece} first={at < 2} keepPlace={keepPlace} />)}</ul>}
      </div>
      <Help />
    </div>
  );
}

function Place({ piece, first, keepPlace }: { piece: Piece; first: boolean; keepPlace: (id: number) => void }) {
  const { t, lang } = useLang();
  const { name, saved, busy, label, longLabel, press } = useWishPlace(piece, keepPlace);
  return (
    <li data-taken={!saved || undefined}>
      <div className={saved ? 'sv-piece spot' : 'sv-piece'}>
        <Relief src={piece.images[0]} words={name} shown={saved ? 1 : 0} eager={first} />
        <h2>{saved ? <Link to={`/products/${piece.id}`}>{name}</Link> : <span className="carved">{name}</span>}</h2>
        <p>{!saved ? WISHLIST_COPY[lang].taken : !piece.in_stock ? t('غير متوفر حالياً', 'Not available right now') : <><Money amount={piece.price} />{piece.was && <s aria-label={t('السعر السابق', 'Price before')}><Money amount={piece.was} /></s>}</>}</p>
      </div>
      {/* The same control in both states, so the focus stays on it. Taken away: it covers the carved place too. */}
      <button type="button" className={saved ? 'link' : 'outline'} onClick={press} aria-label={longLabel} aria-busy={busy || undefined}>{label}</button>
    </li>
  );
}

/** Nothing is saved yet: a place where a product could hang, carved from a real one. */
function Bare() {
  const { data } = useLoad('pieces', shop.all), one = usePicture((data ?? []).slice(0, 6).map(({ images }) => ({ picture: images[0] ?? null })));
  return <div className="sv-bare" aria-hidden="true">{one && <Relief src={one.picture} eager />}</div>;
}

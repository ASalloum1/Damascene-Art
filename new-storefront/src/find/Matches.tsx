import { ArrowLeft, ArrowRight, ChevronLeft, ChevronRight, Maximize2 } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { photo } from '../lib/api';
import { nameOf, useLang } from '../lib/lang';
import { Money } from '../lib/money';
import { usePictures } from '../parts/Pictures';
import type { Match, Pages } from './usePhotoSearch';
import { PHOTO } from './words/photo';

const pictureOf = ({ matched_image_url, product }: Match) => { const address = matched_image_url ?? product.thumbnail_url; return address ? photo(address) : null; };
type Shown = { match: Match; name: string; onOpen: (match: Match) => void };

/** Every press is told once, also the one that opens the product in a new tab. */
const MatchLink = ({ match, onOpen, className, children }: { match: Match; onOpen: (match: Match) => void; className: string; children: ReactNode }) => (
  <Link className={className} to={`/products/${match.product.id}`} onClick={() => onOpen(match)} onAuxClick={(event) => { if (event.button === 1) onOpen(match); }}>{children}</Link>
);

/** How close it is, as a bar and a number. Under one half it says nothing. */
function Closeness({ score }: { score: number }) {
  const { lang } = useLang();
  if (!Number.isFinite(score) || score < 0.5) return null;
  const percent = Math.round(score * 100);
  return <span className="match-close" role="img" aria-label={PHOTO[lang].matchLabel(percent)}><i style={{ '--share': percent / 100 } as React.CSSProperties} /><bdi>{percent}%</bdi></span>;
}

const Price = ({ match: { product } }: { match: Match }) => {
  const { lang } = useLang();
  return product.in_stock ? <strong><Money amount={product.price} /></strong> : <span className="match-out">{PHOTO[lang].outOfStock}</span>;
};

/** The closest product, large, to be seen beside the customer's own photo. */
export function Best({ match, name, onOpen }: Shown) {
  const { lang, dir } = useLang();
  const words = PHOTO[lang], src = pictureOf(match), Arrow = dir === 'rtl' ? ArrowLeft : ArrowRight;
  return (
    <MatchLink className="match-best" match={match} onOpen={onOpen}>
      <span className="match-picture">{src && <img src={src} alt="" />}</span>
      <span className="match-words">
        <b><bdi>{name}</bdi></b>
        {match.product.category && <span><bdi>{nameOf(match.product.category, lang)}</bdi></span>}
        <Closeness score={match.similarity_score} />
        <Price match={match} />
        <span className="solid">{words.openProduct} <Arrow aria-hidden /></span>
      </span>
    </MatchLink>
  );
}

/** The other close products in their order. A press on a photo shows it large, a press on the row opens the product. */
export function Others({ matches, nameFor, onOpen }: { matches: Match[]; nameFor: (match: Match) => string; onOpen: (match: Match) => void }) {
  const { lang, dir } = useLang();
  const words = PHOTO[lang], Forward = dir === 'rtl' ? ChevronLeft : ChevronRight;
  const [pressed, setPressed] = useState<Match | null>(null);
  // The viewer has to be on the page before the first press opens it.
  const large = pressed ?? matches.find(pictureOf), src = large && pictureOf(large);
  const [viewer, view] = usePictures(src ? [src] : [], large ? nameFor(large) : '');
  return (
    <>
      <ol className="match-rows">
        {matches.map((match) => {
          const src = pictureOf(match), name = nameFor(match), { category } = match.product;
          return (
            <li key={`${match.product.id}-${match.product_image_id}`}>
              <span className="match-rank" aria-hidden="true">{match.rank}</span>
              {src ? <button onClick={() => { setPressed(match); view(0); }} aria-label={words.enlargePhoto(name)}><img src={src} alt="" width={1120} height={1400} loading="lazy" /><Maximize2 aria-hidden /></button> : <span />}
              <MatchLink className="match-row" match={match} onOpen={onOpen}>
                <span className="match-name"><b><span className="sr">{words.viewProduct('')}</span><bdi>{name}</bdi></b>{category && <span><bdi>{nameOf(category, lang)}</bdi></span>}</span>
                <Closeness score={match.similarity_score} />
                <Price match={match} />
                <Forward aria-hidden />
              </MatchLink>
            </li>
          );
        })}
      </ol>
      {src && viewer}
    </>
  );
}

/** Up to five pages all show. Of more, the first, the last and those around the page that is open. */
function strip(page: number, total: number) {
  const near = [1, page - 2, page - 1, page, page + 1, page + 2, total];
  return Array.from({ length: total }, (_, i) => i + 1).filter((n) => total <= 5 || near.includes(n));
}

export function PageStrip({ pages: { page, total_pages: total }, onTurn }: { pages: Pages; onTurn: (page: number) => void }) {
  const { lang, dir } = useLang();
  const words = PHOTO[lang];
  if (total <= 1) return null;
  const [Back, Forward] = dir === 'rtl' ? [ChevronRight, ChevronLeft] : [ChevronLeft, ChevronRight];
  const shown = strip(page, total);
  return (
    <nav className="match-pages" aria-label={words.pagination}>
      <button onClick={() => onTurn(page - 1)} disabled={page <= 1} aria-label={words.previousPage}><Back aria-hidden /></button>
      {shown.map((n, i) => (
        <span key={n}>{i > 0 && n - shown[i - 1] > 1 && <i aria-hidden="true">…</i>}<button onClick={() => onTurn(n)} aria-current={n === page ? 'page' : undefined} aria-label={words.pageLabel(n)}>{n}</button></span>
      ))}
      <button onClick={() => onTurn(page + 1)} disabled={page >= total} aria-label={words.nextPage}><Forward aria-hidden /></button>
    </nav>
  );
}

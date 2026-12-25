import { ArrowLeft, ArrowRight, ChevronLeft, ChevronRight, Maximize2 } from 'lucide-react';
import { useState, type CSSProperties } from 'react';
import { Link } from 'react-router';
import { useLang } from '../lib/lang';
import { Money } from '../lib/money';
import { usePictures } from '../parts/Pictures';
import type { FoundProduct } from './useVisualSearch';
import { PHOTO } from './words/photo';

/** How close it is, as a bar and a number. */
function Closeness({ percent }: { percent: number | null }) {
  const { lang } = useLang();
  if (percent === null) return null;
  return <span className="match-close" role="img" aria-label={PHOTO[lang].matchLabel(percent)}><i style={{ '--share': percent / 100 } as CSSProperties} /><bdi>{percent}%</bdi></span>;
}

const Price = ({ of }: { of: FoundProduct }) => {
  const { lang } = useLang();
  return of.inStock ? <strong><Money amount={of.price} /></strong> : <span className="match-out">{PHOTO[lang].outOfStock}</span>;
};

/** The closest product, large, to be seen beside the customer's own photo. */
export function Best({ match }: { match: FoundProduct }) {
  const { lang, dir } = useLang();
  const Arrow = dir === 'rtl' ? ArrowLeft : ArrowRight;
  return (
    <Link className="match-best" to={match.to} {...match.link}>
      <span className="match-picture">{match.picture && <img src={match.picture} alt="" />}</span>
      <span className="match-words">
        <b><bdi>{match.name}</bdi></b>
        {match.kind && <span><bdi>{match.kind}</bdi></span>}
        <Closeness percent={match.percent} />
        <Price of={match} />
        <span className="solid">{PHOTO[lang].openProduct} <Arrow aria-hidden /></span>
      </span>
    </Link>
  );
}

/** The other close products in their order. A press on a photo shows it large, a press on the row opens the product. */
export function Others({ matches }: { matches: FoundProduct[] }) {
  const { lang, dir } = useLang();
  const words = PHOTO[lang], Forward = dir === 'rtl' ? ChevronLeft : ChevronRight;
  const [pressed, setPressed] = useState<FoundProduct | null>(null);
  // The viewer has to be on the page before the first press opens it.
  const large = pressed ?? matches.find(({ picture }) => picture);
  const [viewer, view] = usePictures(large?.picture ? [large.picture] : [], large?.name ?? '');
  return (
    <>
      <ol className="match-rows">
        {matches.map((match) => (
          <li key={match.key}>
            <span className="match-rank" aria-hidden="true">{match.place}</span>
            {match.picture ? <button onClick={() => { setPressed(match); view(0); }} aria-label={words.enlargePhoto(match.name)}><img src={match.picture} alt="" width={1120} height={1400} loading="lazy" /><Maximize2 aria-hidden /></button> : <span />}
            <Link className="match-row" to={match.to} {...match.link}>
              <span className="match-name"><b><span className="sr">{words.viewProduct('')}</span><bdi>{match.name}</bdi></b>{match.kind && <span><bdi>{match.kind}</bdi></span>}</span>
              <Closeness percent={match.percent} />
              <Price of={match} />
              <Forward aria-hidden />
            </Link>
          </li>
        ))}
      </ol>
      {large?.picture && viewer}
    </>
  );
}

/** Up to five pages all show. Of more, the first, the last and those around the page that is open. */
function strip(page: number, total: number) {
  const near = [1, page - 2, page - 1, page, page + 1, page + 2, total];
  return Array.from({ length: total }, (_, i) => i + 1).filter((n) => total <= 5 || near.includes(n));
}

export function PageStrip({ page, total, onTurn }: { page: number; total: number; onTurn: (page: number) => void }) {
  const { lang, dir } = useLang();
  const words = PHOTO[lang];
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

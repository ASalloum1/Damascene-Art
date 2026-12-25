import { Camera, Search as Lens, X } from 'lucide-react';
import { useEffect, useRef, useState, type SyntheticEvent } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router';
import { shop } from '../lib/api';
import { useLang } from '../lib/lang';
import { useLoad } from '../lib/load';
import { useTitle } from '../lib/title';
import { PageHead } from '../parts/States';
import { PieceItem } from '../parts/PieceCard';
import { Note } from './Note';
import { SEARCH } from './words/search';
import '../styles/find.css';

/** Searches when the customer sends the words. The address keeps them, without an entry in the history for each search. */
export function Search() {
  const { t, lang } = useLang();
  const words = SEARCH[lang];
  const [query, setQuery] = useSearchParams();
  const asked = (query.get('q') ?? '').trim();
  // The address arrives a while after it is sent, on a slow phone after the next one is sent. A search of this page carries its time,
  // so its late address leaves the words typed since. An address from elsewhere (Back, a link) reaches the field.
  const { key, state } = useLocation() as { key: string; state: { sent?: number } | null };
  const sent = state?.sent ?? 0;
  // Two states: a key pressed while a new address is being drawn must not build on what that drawing had set.
  const [typed, setTyped] = useState(asked);
  const [seen, setSeen] = useState({ asked, sent });
  if (seen.asked !== asked) {
    setSeen({ asked, sent: Math.max(sent, seen.sent) });
    if (sent <= seen.sent) setTyped(asked);
  }
  const input = useRef<HTMLInputElement>(null);
  // The page opened empty is ready to type in, also when the header's link empties it.
  useEffect(() => { if (!asked) input.current?.focus({ preventScroll: true }); }, [asked, key]);
  const { data: found, failed, retry } = useLoad(asked ? `search:${asked}` : null, () => shop.find(asked), 0);
  useTitle(t('البحث', 'Search'));

  const send = (event: SyntheticEvent) => {
    event.preventDefault();
    const next = typed.trim();
    setTyped(next);
    setQuery(next ? { q: next } : {}, { replace: true, preventScrollReset: true, state: { sent: Date.now() } });
    if (next && next === asked) retry(); // the same words again
  };

  return (
    <div className="page seek" data-idle={asked ? undefined : true}>
      <div className="seek-top">
        <PageHead title={words.title} />
        <form role="search" className="seek-form" onSubmit={send}>
          <div className="seek-field">
            <Lens aria-hidden />
            <input ref={input} type="search" dir={typed ? 'auto' : undefined} enterKeyHint="search" autoComplete="off" aria-label={words.label} placeholder={words.placeholder}
              value={typed} onChange={(event) => setTyped(event.target.value)} />
            {typed && <button type="button" onClick={() => { setTyped(''); input.current?.focus(); }} aria-label={t('امسح البحث', 'Clear the search')}><X aria-hidden /></button>}
          </div>
          <button className="solid">{words.submit}</button>
          <Link className="outline" to="/visual-search"><Camera aria-hidden /> {t('البحث بالصورة', 'Search by photo')}</Link>
        </form>
        <div className="seek-said" aria-live="polite">
          {!asked ? <p>{words.hint}</p>
            : failed ? null
              : !found ? <p className="sr">{words.searching}</p>
                : found.length ? <p>{words.results(found.length)} <span>{words.quote[0]}<bdi>{asked}</bdi>{words.quote[1]}</span></p>
                  : <Note title={words.emptyTitle} actions={<Link className="outline" to="/shop">{words.browse}</Link>}>{words.emptyText(asked)}</Note>}
        </div>
      </div>
      {/* The mirror of the home page, which finds products by a photo. The link in the form says it in words. */}
      {!asked && <Link className="seek-mirror" to="/visual-search" aria-hidden="true" tabIndex={-1}><img src="/mirror/mirror-whole.webp" alt="" width={640} height={885} /></Link>}

      {failed ? <Note role="alert" title={words.errorTitle} actions={<button className="outline" onClick={retry}>{t('إعادة المحاولة', 'Try again')}</button>}>{words.errorText}</Note>
        : asked && (!found || found.length > 0) && (
          <section aria-labelledby="found" aria-busy={!found}>
            <h2 className="sr" id="found">{words.resultsTitle}</h2>
            <ul className="grid">{found ? found.map((piece, i) => <PieceItem key={piece.id} piece={piece} eager={i < 4} />) : Array.from({ length: 8 }, (_, i) => <li key={i} className="card-wait" aria-hidden="true" />)}</ul>
          </section>
        )}
    </div>
  );
}

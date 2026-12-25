import { Camera, Search as Lens, X } from 'lucide-react';
import { Link } from 'react-router';
import { useLang } from '../lib/lang';
import { PageHead } from '../parts/States';
import { PieceItem } from '../parts/PieceCard';
import { Note } from './Note';
import { useSearch } from './useSearch';
import { PHOTO } from './words/photo';
import { SEARCH } from './words/search';
import '../styles/find.css';

export function Search() {
  const { lang } = useLang();
  const words = SEARCH[lang];
  const { asked, state, found, retry, said, send, input, field, canClear, clear } = useSearch();
  return (
    <div className="page seek" data-idle={asked ? undefined : true}>
      <div className="seek-top">
        <PageHead title={words.title} />
        <form role="search" className="seek-form" onSubmit={send}>
          <div className="seek-field">
            <Lens aria-hidden />
            <input ref={input} {...field} />
            {canClear && <button type="button" onClick={clear} aria-label={words.clear}><X aria-hidden /></button>}
          </div>
          <button className="solid">{words.submit}</button>
          <Link className="outline" to="/visual-search"><Camera aria-hidden /> {PHOTO[lang].title}</Link>
        </form>
        <div className="seek-said" aria-live="polite">
          {state === 'idle' ? <p>{words.hint}</p> : state === 'none' ? <Note title={words.emptyTitle} actions={<Link className="outline" to="/shop">{words.browse}</Link>}>{words.emptyText(asked)}</Note>
            : said && <p className={state === 'loading' ? 'sr' : undefined}>{said}</p>}
        </div>
      </div>
      {/* The mirror of the home page, which finds products by a photo. The link in the form says it in words. */}
      {state === 'idle' && <Link className="seek-mirror" to="/visual-search" aria-hidden="true" tabIndex={-1}><img src="/mirror/mirror-whole.webp" alt="" width={640} height={885} /></Link>}

      {state === 'failed' ? <Note role="alert" title={words.errorTitle} actions={<button className="outline" onClick={retry}>{words.retry}</button>}>{words.errorText}</Note>
        : (state === 'loading' || state === 'some') && (
          <section aria-labelledby="found" aria-busy={state === 'loading'}>
            <h2 className="sr" id="found">{words.resultsTitle}</h2>
            <ul className="grid">{state === 'some' ? found.map((piece, i) => <PieceItem key={piece.id} piece={piece} eager={i < 4} />) : Array.from({ length: 8 }, (_, i) => <li key={i} className="card-wait" aria-hidden="true" />)}</ul>
          </section>
        )}
    </div>
  );
}

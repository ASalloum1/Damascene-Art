import { Camera, ImagePlus, ImageUp, RotateCcw, X } from 'lucide-react';
import { useEffect, useRef, useState, type ChangeEvent, type DragEvent } from 'react';
import { Link } from 'react-router';
import { shop } from '../lib/api';
import { useLang } from '../lib/lang';
import { useLoad } from '../lib/load';
import { useTitle } from '../lib/title';
import { useToast } from '../lib/toast';
import { Best, Others, PageStrip } from './Matches';
import { Note } from './Note';
import { PHOTO_TYPES, usePhotoSearch, useSlow, type Match } from './usePhotoSearch';
import { PHOTO } from './words/photo';
import '../styles/find.css';

// A search takes 7 seconds or less on our own hardware (NFR-P02). Past this the page says that it is still looking.
const SLOW = 6000;

/** The mirror of the home page takes the customer's photo into its glass and shows the closest products beside it. */
export function VisualSearch() {
  const { t, lang } = useLang();
  const words = PHOTO[lang];
  const say = useToast();
  const { state: { status, photo, results, pages, trouble, best }, search, retry, turnTo, startAgain, opened } = usePhotoSearch();
  const idle = status === 'idle', searching = status === 'searching';
  const slow = useSlow(searching, SLOW);
  const [over, setOver] = useState(false);
  const device = useRef<HTMLInputElement>(null), camera = useRef<HTMLInputElement>(null);
  const choose = useRef<HTMLButtonElement>(null), answer = useRef<HTMLHeadingElement>(null), list = useRef<HTMLHeadingElement>(null);
  useTitle(t('البحث بالصورة', 'Search by Photo'));

  // The search sends a product's Arabic name only. Its English name is in the shop's lists.
  const english = lang === 'en' && results.length > 0;
  const { data: pieces } = useLoad(english ? 'pieces' : null, shop.all);
  const { data: soldOut } = useLoad(english && results.some(({ product }) => !product.in_stock) ? 'sold-out' : null, shop.soldOut);
  const nameFor = ({ product }: Match) => (english && [...(pieces ?? []), ...(soldOut ?? [])].find((piece) => piece.id === product.id)?.english_name) || product.name;

  // The control that was pressed leaves with its state, so the focus goes to what took its place.
  const before = useRef(idle);
  useEffect(() => {
    if (before.current === idle) return;
    before.current = idle;
    (idle ? choose : answer).current?.focus();
  }, [idle]);
  // Another page of matches is read from its beginning.
  const turned = useRef(false);
  useEffect(() => {
    if (searching || !turned.current) return;
    turned.current = false;
    list.current?.focus({ preventScroll: true });
    list.current?.scrollIntoView();
  }, [searching]);

  const take = (event: ChangeEvent<HTMLInputElement>) => { const file = event.target.files?.[0]; event.target.value = ''; if (file) search(file); };
  const drop = {
    onDragOver: (event: DragEvent) => { event.preventDefault(); setOver(true); },
    onDragLeave: (event: DragEvent) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOver(false); },
    onDrop: (event: DragEvent) => { event.preventDefault(); setOver(false); const file = event.dataTransfer.files[0]; if (file) search(file); },
  };
  const leave = () => { startAgain(); if (searching) say({ text: words.cancelled, kind: 'info', lasts: 2500 }); };

  const others = results.filter((match) => match !== best);
  const byName = <Link className="outline" to="/search">{words.textSearch}</Link>;
  const again = <button className="solid" onClick={retry}><RotateCcw aria-hidden /> {words.retry}</button>;
  const another = <button className="outline" onClick={startAgain}>{words.chooseAnother}</button>;
  return (
    <div className="glass" data-idle={idle || undefined}>
      <section className="glass-top" {...drop}>
        <div className="glass-mirror">
          <img src="/mirror/mirror-whole.webp" alt="" width={640} height={885} />
          <div className="glass-round" data-over={over || undefined} aria-busy={searching}>
            {photo ? <img src={photo} alt={words.previewAlt} />
              : <button onClick={() => device.current?.click()} aria-label={words.dropZoneLabel}><ImageUp aria-hidden /><span>{over ? words.dropHere : words.dropHelper}</span></button>}
          </div>
          <img src="/mirror/mirror.webp" alt="" width={940} height={1300} />
        </div>

        <div className="glass-words">
          <h1>{words.title}</h1>
          <input ref={device} type="file" accept={PHOTO_TYPES} hidden onChange={take} />
          <input ref={camera} type="file" accept={PHOTO_TYPES} capture="environment" hidden onChange={take} />
          {idle ? (
            <>
              <p className="glass-lead">{words.heroLead}</p>
              <div className="glass-ways">
                <button ref={choose} className="solid" onClick={() => device.current?.click()}><ImageUp aria-hidden /> {words.chooseFromDevice}</button>
                <button className="outline phone-only" onClick={() => camera.current?.click()}><Camera aria-hidden /> {words.takePhoto}</button>
              </div>
              <p>{words.dropFormats}</p>
            </>
          ) : (
            <>
              <div className="glass-ways">
                <button className="outline" onClick={() => device.current?.click()}><ImagePlus aria-hidden /> {words.searchAnother}</button>
                <button className={searching ? 'outline' : 'round'} onClick={leave} aria-label={searching ? undefined : words.removeImage}><X aria-hidden /> {searching && words.cancel}</button>
              </div>
              <section className="glass-answer" aria-labelledby="closest" aria-busy={searching}>
                <h2 id="closest" className={best || searching ? undefined : 'sr'} ref={answer} tabIndex={-1}>{words.bestMatch}</h2>
                {best ? <Best match={best} name={nameFor(best)} onOpen={opened} />
                  : searching ? <div className="match-best" aria-hidden="true"><span className="match-picture" /><span className="match-words"><b>{words.searchingShort}</b></span></div>
                    : status === 'unavailable' ? <Note role="alert" title={words.unavailableTitle} actions={<>{again}{byName}</>}>{words.unavailableHint}</Note>
                      : status === 'error' ? <Note role="alert" title={trouble === 'rate_limited' ? words.limitTitle : words.errorTitle} actions={<>{again}{another}</>}>{words.errors[trouble ?? 'generic']}</Note>
                        : <Note title={words.noMatchTitle} actions={<><Link className="solid" to="/search">{words.textSearch}</Link>{another}</>}>{words.noMatchHint}</Note>}
                {slow && <p className="glass-slow">{words.slow}</p>}
              </section>
            </>
          )}
          <p className="sr" role="status">
            {searching ? (slow ? words.slow : words.searchingShort) : status !== 'results' ? '' : best ? `${words.bestMatch}: ${nameFor(best)}. ${words.count(pages?.total_results ?? results.length)}` : `${words.noMatchTitle}. ${words.noMatchHint}`}
          </p>
        </div>
      </section>

      {idle && (
        <section className="glass-how" aria-labelledby="how">
          <h2 id="how">{words.howTitle}</h2>
          <ol>{words.how.map(([title, text], i) => <li key={title}><span aria-hidden="true">{i + 1}</span><p><b>{title}</b> {text}</p></li>)}</ol>
        </section>
      )}
      {others.length > 0 && (
        <section className="glass-others" aria-labelledby="others" aria-busy={searching}>
          <header><h2 id="others" ref={list} tabIndex={-1}>{words.otherMatches}</h2><p>{words.count(pages?.total_results ?? results.length)}</p></header>
          <Others matches={others} nameFor={nameFor} onOpen={opened} />
          {pages && <PageStrip pages={pages} onTurn={(page) => { turned.current = true; turnTo(page); }} />}
        </section>
      )}
    </div>
  );
}

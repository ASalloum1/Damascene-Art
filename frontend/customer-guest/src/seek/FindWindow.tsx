import { ArrowLeft, ArrowRight, Camera, ScanSearch, Search, X } from 'lucide-react';
import { useCallback, useEffect, useRef, type KeyboardEvent, type MouseEvent, type ReactNode, type RefObject } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { closeFind, useFindKey, useFindOpen } from '../find/open';
import { useFindWindow, type Row } from '../find/useFindWindow';
import { PHOTO } from '../find/words/photo';
import { FIND } from '../find/words/window';
import { useLang } from '../lib/lang';
import { Money } from '../lib/money';
import { photoProps } from '../lib/picture';
import '../styles/find-window.css';

/** The search window over every page, by words and by a photo. */
export function FindWindow() {
  useFindKey();
  return useFindOpen() ? <Open /> : null;
}

/** The dialog while it is open. The focus goes back to where it was, or to the button of the header; after a way to another page it goes to that page. */
function useOpenDialog(field: RefObject<HTMLInputElement | null>) {
  const box = useRef<HTMLDialogElement>(null), gone = useRef(false);
  useEffect(() => {
    const dialog = box.current, before = document.activeElement;
    if (!dialog) return;
    if (!dialog.open) dialog.showModal();
    field.current?.focus();
    return () => {
      dialog.close();
      const back = gone.current ? document.getElementById('main') : before instanceof HTMLElement && before !== document.body && before.isConnected ? before : document.querySelector<HTMLElement>('.hr-search');
      back?.focus({ preventScroll: true });
    };
  }, [field]);
  const go = useCallback(() => { gone.current = true; closeFind(); }, []);
  // Back, and every other way to another page.
  const { key } = useLocation(), first = useRef(key);
  useEffect(() => { if (first.current !== key) go(); }, [key, go]);
  return { box, go };
}

/** The arrow keys go from the field through the list, and a letter goes back to the field. */
function useArrows(field: RefObject<HTMLInputElement | null>) {
  return (event: KeyboardEvent<HTMLDialogElement>) => {
    // The assistant listens to it on the whole page, and stays open behind the window.
    if (event.key === 'Escape') event.stopPropagation();
    if (event.nativeEvent.isComposing) return;
    const rows = [...event.currentTarget.querySelectorAll<HTMLElement>('.fw-row, .fw-all')], at = rows.indexOf(document.activeElement as HTMLElement);
    if (event.key === 'ArrowDown') { event.preventDefault(); rows[at + 1]?.focus(); }
    else if (event.key === 'ArrowUp' && at >= 0) { event.preventDefault(); (rows[at - 1] ?? field.current ?? event.currentTarget).focus(); }
    else if (at >= 0 && (event.key === 'Backspace' || (event.key.length === 1 && event.key !== ' ')) && !event.ctrlKey && !event.metaKey && !event.altKey) field.current?.focus();
  };
}

function Open() {
  const { t, lang } = useLang(), words = FIND[lang];
  const { pathname } = useLocation(), navigate = useNavigate();
  const field = useRef<HTMLInputElement>(null);
  const { box, go } = useOpenDialog(field), arrows = useArrows(field);
  const { typed, setTyped, wanted, results, byWords, byPhoto, device, fileInput, choosePhoto, dropPlace, over, paste } = useFindWindow();

  // The field leaves when a photo comes, and comes back when the photo is taken away.
  const own = byPhoto !== null, before = useRef(own);
  useEffect(() => {
    if (before.current === own) return;
    before.current = own;
    (own ? box : field).current?.focus();
  }, [own, box]);

  /** `marking`: the page opens the photo at once, to mark the piece on it. */
  const showAll = (marking = false) => { byPhoto?.handOver(marking); void navigate('/visual-search', { replace: pathname === '/visual-search' }); go(); };
  // A link that opens here closes the window at once, also when its page takes a while. In a new tab the window stays.
  const followed = (event: MouseEvent) => { if (event.defaultPrevented && (event.target as Element).closest('a')) go(); };
  // A press beside the window closes it. Not at the first touch, which would go on to what lies under it; and the page may not take the focus with it.
  const pressed = (event: MouseEvent) => { if (event.target === box.current) { event.preventDefault(); closeFind(); } };
  const nothing = !own && byWords.state === 'none';
  return (
    <dialog ref={box} className="fw" tabIndex={-1} aria-label={words.title} {...dropPlace} onPaste={paste} onKeyDown={arrows} onClick={followed}
      onCancel={(event) => { if (event.target !== box.current) return; event.preventDefault(); closeFind(); }} onMouseDown={pressed}>
      <div className="fw-in">
        <form className="fw-top" role="search" onSubmit={(event) => { event.preventDefault(); if (!own && wanted) { void navigate(results); go(); } }}>
          {own
            ? <p className="fw-own"><img src={byPhoto.photo ?? undefined} alt="" draggable={false} /> {PHOTO[lang].previewAlt}</p>
            : <><Search aria-hidden /><input ref={field} type="text" value={typed} onChange={(event) => setTyped(event.target.value)} aria-label={words.title} placeholder={words.placeholder} enterKeyHint="search" autoComplete="off" dir={typed ? 'auto' : undefined} /></>}
          <button key="photo" type="button" className="outline fw-photo" onClick={choosePhoto}><Camera aria-hidden /> <span>{own ? words.otherPhoto : words.byPhoto}</span></button>
          <button key="close" type="button" className="icon close-x" onClick={closeFind} aria-label={t('إغلاق', 'Close')}><X aria-hidden /></button>
          <input key="file" ref={device} {...fileInput} />
        </form>
        <p className="sr" role="status">{own ? byPhoto.said : byWords.said}</p>
        <div className="fw-body">
          {own ? (
            <>
              <div className="fw-head"><h2>{byPhoto.title}</h2><button type="button" className="link" onClick={byPhoto.startAgain}>{words.byWords}</button></div>
              {byPhoto.rows.length > 0 ? <Rows rows={byPhoto.rows} waits={byPhoto.searching} /> : byPhoto.searching ? <Blank /> : (
                <Say alert={byPhoto.problem !== null}>
                  <p>{byPhoto.problem?.text ?? byPhoto.hint}</p>
                  {!byPhoto.problem && <button type="button" className="outline" onClick={() => showAll(true)}><ScanSearch aria-hidden /> {PHOTO[lang].markInPhoto}</button>}
                  {byPhoto.problem?.helps.retry && <button type="button" className="outline" onClick={byPhoto.retry}>{PHOTO[lang].retry}</button>}
                </Say>
              )}
              {byPhoto.searching ? <p className="fw-slow">{byPhoto.slow && PHOTO[lang].slow}</p> : byPhoto.rows.length > 0 && <button type="button" className="fw-all" onClick={() => showAll()}><All text={words.allResults} /></button>}
            </>
          ) : (
            <>
              <div className="fw-head">{(byWords.state === 'some' || byWords.state === 'loading') && <h2>{words.products}</h2>}</div>
              {byWords.state === 'some' && <Rows rows={byWords.rows} />}
              {byWords.state === 'loading' && <Blank />}
              {nothing && <Say><p>{byWords.text}</p><button type="button" className="outline" onClick={choosePhoto}><Camera aria-hidden /> {words.byPhoto}</button></Say>}
              {byWords.state === 'failed' && <Say alert><p>{byWords.text}</p><button type="button" className="outline" onClick={byWords.retry}>{PHOTO[lang].retry}</button></Say>}
              {wanted && !nothing ? <Link className="fw-all" to={results}><All text={words.allResults} /></Link> : <Link className="fw-all" to="/shop"><All text={words.allProducts} /></Link>}
            </>
          )}
        </div>
        {over && <p className="fw-over">{PHOTO[lang].dropHere}</p>}
      </div>
    </dialog>
  );
}

function Rows({ rows, waits = false }: { rows: Row[]; waits?: boolean }) {
  const { lang } = useLang();
  return (
    <ul className="fw-rows" data-waits={waits || undefined}>
      {rows.map(({ key, to, name, picture, price, inStock, link }) => (
        <li key={key}>
          <Link className="fw-row" to={to} {...link}>
            {picture ? <img {...photoProps(picture, '56px')} alt="" width={56} height={56} draggable={false} /> : <span className="fw-blank" />}
            <strong><bdi>{name}</bdi></strong> <span>{inStock ? <Money amount={price} /> : PHOTO[lang].outOfStock}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** The shape of the list until it is here. */
const Blank = () => <ul className="fw-rows fw-wait" aria-hidden="true">{[0, 1, 2, 3].map((i) => <li key={i}><span /></li>)}</ul>;
const Say = ({ children, alert = false }: { children: ReactNode; alert?: boolean }) => <div className="fw-say" role={alert ? 'alert' : undefined}>{children}</div>;
function All({ text }: { text: string }) {
  const { lang } = useLang();
  return <><span>{text}</span>{lang === 'ar' ? <ArrowLeft aria-hidden /> : <ArrowRight aria-hidden />}</>;
}

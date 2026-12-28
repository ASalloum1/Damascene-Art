import { Camera, ImageUp, Maximize2, ScanSearch } from 'lucide-react';
import { Fragment, lazy, Suspense, useState, type CSSProperties, type ReactNode } from 'react';
import { Link } from 'react-router';
import { useVisualSearch, type FoundProduct } from '../find/useVisualSearch';
import { PHOTO } from '../find/words/photo';
import { shop } from '../lib/api';
import { useLang } from '../lib/lang';
import { useLoad } from '../lib/load';
import { Money } from '../lib/money';
import { photoProps } from '../lib/picture';
import { Help } from '../parts/Help';
import { usePictures } from '../parts/Pictures';
import { Relief } from '../parts/Relief';
import { FrameMarks } from './FrameMarks';
import '../styles/photo-search.css';

/** Few customers mark a piece, so the large view comes when it is asked for. */
const MarkPiece = lazy(() => import('./MarkPiece'));

/** The customer's photo and the closest product of the shop, joined along the cut edge. Until there is one, its half is only carved. */
export function PhotoSearch() {
  const { t, lang } = useLang(), words = PHOTO[lang];
  const { device, camera, startPlace, answerPlace, othersPlace, ...search } = useVisualSearch();
  const { state, photo, marked, closest, others, problem, pages } = search, idle = state === 'idle';
  const { data } = useLoad('pieces', shop.all), ours = closest?.picture ?? data?.find((one) => one.images.length)?.images[0] ?? null;
  const sameKind = others.filter(({ group }) => group === 'same_kind');
  const groups = [{ title: words.sameKind, ones: sameKind }, { title: words.otherMatches, ones: others.filter((one) => !sameKind.includes(one)) }].filter(({ ones }) => ones.length);
  // One picture at a time: the next one in the viewer would be another product under the same name.
  const [seen, setSeen] = useState<FoundProduct | null>(null), [viewer, openViewer] = usePictures(seen?.picture ? [seen.picture] : [], seen?.name ?? '');
  const enlarge = (one: FoundProduct) => { setSeen(one); openViewer(0); };
  const trySample = async () => { const answer = await fetch('/search/try-this.jpg'); search.searchWith(new File([await answer.blob()], 'try-this.jpg', { type: 'image/jpeg' })); };
  return (
    <div className="easy">
      <div className="ph" data-is={state} data-over={search.over || undefined} {...search.dropPlace}>
        <input ref={device} {...search.fileInput} /><input ref={camera} {...search.fileInput} {...search.cameraInput} />
        <div className="ph-pair" aria-hidden={idle || undefined}>
          <div className="ph-ours"><Relief key={closest?.key ?? 'none'} src={ours} shown={closest ? 1 : 0} eager alt={closest ? closest.name : ''} />{search.searching && <span className="ph-light" />}{closest?.picture && <Enlarge one={closest} onPress={enlarge} />}</div>
          <div className="ph-own" data-marked={marked ? true : undefined} style={marked ? ({ '--left': marked.frame[0], '--top': marked.frame[1], '--wide': marked.frame[2] - marked.frame[0], '--high': marked.frame[3] - marked.frame[1], '--low': marked.low } as CSSProperties) : undefined}>
            {photo ? <img src={photo} alt={marked ? words.markedAlt : words.previewAlt} /> : <span className="carved">{words.previewAlt}</span>}
            {marked && <FrameMarks />}
            {(closest || (marked && !search.searching)) && <button type="button" className="ph-mark" onClick={() => search.setMarking(true)}><ScanSearch aria-hidden /> {marked ? words.markAgain : words.mark}</button>}
          </div>
        </div>
        <div className="ph-words">
          <p className="sr" role="status">{search.said}</p>
          {idle ? (
            <>
              <h1>{t('ابحث بصورة', 'Search with a photo')}</h1>
              <p className="ph-lead">{words.purpose}</p>
              <p className="ph-do"><button type="button" ref={startPlace} className="solid" onClick={search.chooseFromDevice}><ImageUp aria-hidden /> {words.chooseFromDevice}</button><button type="button" className="outline ph-camera" onClick={search.takePhoto}><Camera aria-hidden /> {words.takePhoto}</button></p>
              <p>{t('أفضل صورة: منتج واحد يملأ الصورة، بإضاءة واضحة. نستعملها للبحث فقط ولا نحفظها.', 'In the best photo one product fills the picture, in clear light. We use it only to search and do not keep it.')} <button type="button" className="link" onClick={() => void trySample()}>{t('ليس عندك صورة؟ جرّب بصورة منّا', 'No photo at hand? Try with one of ours')}</button></p>
            </>
          ) : (
            <>
              <h1 ref={answerPlace} tabIndex={-1}>{search.searching ? words.searching : closest ? words.bestMatch : problem ? problem.title : words.noMatchTitle}</h1>
              {search.searching && <>{search.slow && <p className="ph-lead">{words.slow}</p>}<p className="ph-do"><button type="button" className="outline" onClick={search.startAgain}>{words.cancel}</button></p></>}
              {problem && <p className="ph-lead" role="alert">{problem.text}</p>}
              {state === 'none' && <p className="ph-lead">{search.hint}</p>}
              {closest && (
                <div className="ph-closest">
                  <p className="ph-name"><bdi>{closest.name}</bdi></p>
                  <p className="ph-facts"><strong>{closest.inStock ? <Money amount={closest.price} /> : words.outOfStock}</strong>{closest.percent !== null && <span>{words.matchLabel(closest.percent)}</span>}</p>
                </div>
              )}
              {!search.searching && (
                <p className="ph-do">
                  {closest && <Link className="solid" to={closest.to} {...closest.link}>{t('افتح صفحة المنتج', 'Open the product')}</Link>}
                  {problem?.helps.retry && <button type="button" className="solid" onClick={search.retry}>{words.retry}</button>}
                  {state === 'none' && !marked && <button type="button" className="solid" onClick={() => search.setMarking(true)}><ScanSearch aria-hidden /> {words.markInPhoto}</button>}
                  {(!problem || problem.helps.another) && <button type="button" className={closest || (state === 'none' && !marked) ? 'outline' : 'solid'} onClick={search.chooseFromDevice}><ImageUp aria-hidden /> {problem || state === 'none' ? words.chooseAnother : words.searchAnother}</button>}
                  {(problem?.helps.words || state === 'none') && <Link className="outline" to="/search">{words.textSearch}</Link>}
                  <button type="button" className="link" onClick={search.startAgain}>{words.removeImage}</button>
                </p>
              )}
            </>
          )}
        </div>
      </div>
      {others.length > 0 && (
        <section className="ph-others">
          {groups.map(({ title, ones }, i) => (
            <Fragment key={title}>
              <h2 ref={i ? undefined : othersPlace} tabIndex={-1}>{title}</h2>
              <ul data-wait={search.searching || undefined}>{ones.map((one) => <li key={one.key} style={{ '--far': Math.min(8, (one.place - 2) % 10) } as CSSProperties}><Other one={one} onEnlarge={enlarge} /></li>)}</ul>
            </Fragment>
          ))}
          {pages && (
            <nav aria-label={t('صفحات النتائج', 'Pages of results')}>
              <button type="button" className="outline" disabled={pages.page <= 1 || search.searching} onClick={() => search.turnTo(pages.page - 1)}>{words.previousPage}</button>
              <span aria-current="page">{t(`الصفحة ${pages.page} من ${pages.total}`, `Page ${pages.page} of ${pages.total}`)}</span>
              <button type="button" className="outline" disabled={pages.page >= pages.total || search.searching} onClick={() => search.turnTo(pages.page + 1)}>{words.nextPage}</button>
            </nav>
          )}
        </section>
      )}
      <Help>{t('أرسل لنا الصورة على واتساب، ونخبرك إن كان عندنا مثله.', 'Send us the photo on WhatsApp, and we tell you whether we have one like it.')}</Help>
      {viewer}
      {search.marking && photo && <Suspense fallback={null}><MarkPiece photo={photo} start={marked} onClose={() => search.setMarking(false)} onDone={search.searchPiece} /></Suspense>}
    </div>
  );
}

/** The picture of a match is a button that shows it large, and the customer keeps the results (#252). Its product's page opens from the words beside it. */
function Enlarge({ one, onPress, children }: { one: FoundProduct; onPress: (one: FoundProduct) => void; children?: ReactNode }) {
  const { lang } = useLang();
  // Safari gives a pressed button no focus, and closing the viewer gives it back to what had it.
  return <button type="button" className="ph-large" onClick={(event) => { event.currentTarget.focus({ preventScroll: true }); onPress(one); }} aria-label={PHOTO[lang].enlargePhoto(one.name)}>{children}<span><Maximize2 aria-hidden /></span></button>;
}

/** The closer a product is to the photo, the larger it stands. */
function Other({ one, onEnlarge }: { one: FoundProduct; onEnlarge: (one: FoundProduct) => void }) {
  const { lang } = useLang(), words = PHOTO[lang];
  return (
    <>
      {one.picture && <Enlarge one={one} onPress={onEnlarge}><img {...photoProps(one.picture, '(max-width: 900px) 46vw, 20vw')} alt="" width={1120} height={1400} loading="lazy" /></Enlarge>}
      <Link className="spot" to={one.to} {...one.link}>
        <strong><bdi>{one.name}</bdi></strong>
        <span>{one.inStock ? <Money amount={one.price} /> : words.outOfStock}</span>
        {one.percent !== null && <small>{words.matchLabel(one.percent)}</small>}
      </Link>
    </>
  );
}

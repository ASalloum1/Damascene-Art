import { MessageCircleQuestionMark, Minus, PenLine, Plus, ShoppingBag, Sofa, Star } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { countWords } from '@shared/countWords.mjs';
import { Heart, HeartLost } from '../account/Heart';
import { openAssistant } from '../assistant/open';
import { wordsOf } from '../assistant/words';
import { NotFound } from '../edges/NotFound';
import { ApiError, shop, type Piece } from '../lib/api';
import { errorText } from '../lib/answer';
import { customerSession, isSignedIn } from '../lib/customer';
import { nameOf, useLang } from '../lib/lang';
import { put, reload, useLoad } from '../lib/load';
import { Money } from '../lib/money';
import { calm } from '../lib/near';
import { photoProps } from '../lib/picture';
import { useSession } from '../lib/session';
import { usePageSurface, useSurface } from '../lib/surface';
import { useTitle } from '../lib/title';
import { contactPlace } from '../orders/checkoutFacts';
import { LimitHint, StockRefusal } from '../orders/limits';
import { CART_ERRORS } from '../orders/words';
import { PieceItem } from '../parts/PieceCard';
import { usePictures } from '../parts/Pictures';
import { ProductReviews } from '../parts/Reviews';
import { copyUnder, turned, useSwipe } from '../parts/swipe';
import { scenesOf } from '../pieces/scenes';

export function PiecePage() {
  const id = Number(useParams().id);
  const { t, lang } = useLang();
  const known = useLoad('pieces', shop.all).data?.find((one) => one.id === id);
  const full = useLoad(Number.isInteger(id) ? `piece:${id}` : null, () => shop.piece(id));
  useLoad(Number.isInteger(id) ? `similar:${id}` : null, () => shop.similar(id));
  useLoad(Number.isInteger(id) ? `reviews:${id}` : null, () => shop.reviews(id));
  // Hidden products answer 404, and a number that no product has is refused as a field.
  const gone = !Number.isInteger(id) || (full.error instanceof ApiError && [404, 422].includes(full.error.status));
  const piece = gone ? undefined : full.data ?? known;
  usePageSurface(useSurface(piece?.images[0]));
  useTitle(gone ? null : piece ? nameOf(piece, lang) : t('منتج', 'Product')); // «not found» names itself

  if (!piece) {
    if (full.failed && !gone) return <div className="plain"><h1>{t('تعذّر تحميل المنتج', 'Could not load the product')}</h1><p role="alert">{errorText(full.error, lang)}</p><button className="solid" onClick={full.retry}>{t('إعادة المحاولة', 'Try again')}</button></div>;
    return gone
      ? <NotFound what="product" />
      : <div className="piece piece-wait" aria-busy="true"><h1 className="sr">{t('يصل المنتج…', 'The product is on its way…')}</h1><div className="piece-top" aria-hidden="true"><div className="piece-pictures"><span className="piece-main wait-block" /></div><div className="piece-buy"><span className="wait-line" /><span className="wait-line" /><span className="wait-line" /></div></div></div>;
  }
  return <Page key={piece.id} piece={piece} whole={Boolean(full.data)} />;
}

function Page({ piece, whole }: { piece: Piece; whole: boolean }) {
  const { t, lang } = useLang();
  const name = nameOf(piece, lang);
  // Not every product has an English description: then the Arabic one stays.
  const english = lang === 'en' && Boolean(piece.details_en), details = english ? piece.details_en : piece.details;
  const [at, setAt] = useState(0);
  const [viewer, openPicture] = usePictures(piece.images, name, setAt);
  const { track, frame, slides, on } = useSwipe(piece.images.length, at, (by) => setAt((now) => turned(now, by, piece.images.length)));
  // On a phone the row of small photos can be wider than the screen: the pressed one comes into it, and the page stays where it is.
  const thumbs = useRef<HTMLUListElement>(null);
  useEffect(() => {
    const row = thumbs.current, one = row?.children[at];
    if (!row || !one) return;
    const all = row.getBoundingClientRect(), it = one.getBoundingClientRect(), left = Math.min(0, it.left - all.left - 16), right = Math.max(0, it.right - all.right + 16);
    if (left || right) row.scrollBy({ left: left || right, behavior: calm() ? 'auto' : 'smooth' });
  }, [at]);
  const { data: similar } = useLoad(`similar:${piece.id}`, () => shop.similar(piece.id));
  const { data: reviews } = useLoad(`reviews:${piece.id}`, () => shop.reviews(piece.id));

  return (
    <div className="piece" data-gone={!piece.in_stock || undefined}>
      <div className="piece-top">
        <div className="piece-pictures">
          {piece.images.length > 0 ? (
            <button className="piece-main" {...on} onClick={() => openPicture(at)} aria-label={t('كبّر الصورة', 'Enlarge the picture')}>
              <span className="slides" {...frame}><span ref={track}>
                {slides.map(({ index, style }) => { const url = piece.images[index], shown = index === at; return <img key={url} {...photoProps(url, '(max-width: 900px) 100vw, 44vw')} alt={shown ? name : ''} fetchPriority={shown ? 'high' : undefined} style={{ ...(piece.images.length > 1 && copyUnder(url)), ...style, viewTransitionName: shown ? 'piece-photo' : undefined }} />; })}
              </span></span>
            </button>
          ) : <span className="piece-main piece-no-picture">{t('لا توجد صورة لهذا المنتج بعد', 'No picture of this product yet')}</span>}
          {piece.images.length > 1 && (
            <ul ref={thumbs} className="piece-thumbs">
              {piece.images.map((url, i) => <li key={url}><button aria-pressed={i === at} onClick={() => setAt(i)} aria-label={t(`الصورة ${i + 1} من ${piece.images.length}`, `Picture ${i + 1} of ${piece.images.length}`)}><img {...photoProps(url, '80px')} alt="" width={80} height={80} /></button></li>)}
            </ul>
          )}
        </div>
        <div className="piece-buy">
          {piece.category && <Link className="piece-kind" to={`/categories/${piece.category.id}`}>{nameOf(piece.category, lang)}</Link>}
          <h1 dir="auto" data-long={name.length > 34 || undefined}>{name}</h1>
          {reviews && reviews.summary.count > 0 && reviews.summary.average !== null && (
            <a className="piece-rate" href="#reviews"><Star aria-hidden /> <bdi>{reviews.summary.average}</bdi> {t('من 5', 'out of 5')} <span>({countWords('review', reviews.summary.count, lang)})</span></a>
          )}
          <Buy piece={piece} whole={whole} />
          {details && <div className="piece-details" lang={english ? 'en' : 'ar'} dir="auto">{details.split('\n').map((line) => <p key={line}>{line}</p>)}</div>}
        </div>
      </div>

      {viewer}

      {scenesOf(piece).map(({ name: scene, View }) => <View key={scene} piece={piece} />)}

      <ProductReviews product={piece.id} />

      {similar && similar.length > 0 && (
        <section className="similar">
          <h2>{t('منتجات مشابهة', 'Similar products')}</h2>
          <ul className="grid">{similar.map((one) => <PieceItem key={one.id} piece={one} />)}</ul>
        </section>
      )}
    </div>
  );
}

/** Beside buying: a question about the product, for which the assistant opens with its name, the product in a photo of the customer's own place, and the same product with a name or a change. A sold-out one has its own button for that. */
function Asides({ piece }: { piece: Piece }) {
  const { t, lang } = useLang();
  return (
    <div className="buy-asides">
      <button type="button" className="link" onClick={() => openAssistant(true, nameOf(piece, lang))}><MessageCircleQuestionMark aria-hidden /> {wordsOf(lang).askAbout}</button>
      <Link className="link" to={`/scene-editor?product=${piece.id}`}><Sofa aria-hidden /> {t('شاهده في غرفتك', 'See it in your room')}</Link>
      {piece.in_stock && <Link className="link" to={`/custom-order?product=${piece.id}`}><PenLine aria-hidden /> {t('اطلبه باسمك أو بتعديل تريده', 'Order it with your name or a change')}</Link>}
    </div>
  );
}

function Buy({ piece, whole }: { piece: Piece; whole: boolean }) {
  const { t, lang } = useLang();
  const { add: addToCart } = useSession();
  const go = useNavigate();
  const [count, setCount] = useState(1);
  const [step, setStep] = useState<'ready' | 'busy' | 'added'>('ready');
  const running = useRef(false); // a second press before the answer does nothing, even in the same moment
  const [refusal, setRefusal] = useState<unknown>(null);
  const most = piece.max_quantity;
  // It sold out while the customer was adding it: the focus moves from the button that is gone to the news.
  const news = useRef<HTMLParagraphElement>(null), [soldOut, setSoldOut] = useState(false);
  useEffect(() => { if (soldOut) news.current?.focus(); }, [soldOut]);

  if (!piece.in_stock) {
    return (
      <div className="piece-gone">
        <p ref={news} tabIndex={-1}><strong>{t('غير متوفر حالياً', 'Not available right now')}</strong></p>
        <p>{t('نصنع لك مثله حسب الطلب، وقد يستغرق ذلك حتى شهر.', 'We can make one like it for you, and that can take up to a month.')}</p>
        <div className="buy-row"><Link className="solid" to={`/custom-order?product=${piece.id}`}>{t('اطلبه كطلب مخصص', 'Ask for it as a custom order')}</Link><Heart piece={piece} className="buy-heart" word /></div>
        <HeartLost />
        <Asides piece={piece} />
      </div>
    );
  }
  const change = (part: Partial<Piece>) => { put<Piece>(`piece:${piece.id}`, (now) => ({ ...now, ...part })); put<Piece[]>('pieces', (all) => all.map((one) => (one.id === piece.id ? { ...one, ...part } : one))); };
  const send = async () => {
    setRefusal(null);
    const signIn = () => void go('/login', { state: { from: `/products/${piece.id}`, add: { product: piece.id, count } } });
    setStep('busy');
    // A press right after the page opened comes before the server has said who is signed in.
    if (!(await isSignedIn())) { if (customerSession().status === 'ready') signIn(); else { setStep('ready'); setRefusal('nobody knows'); } return; }
    try {
      await addToCart(piece.id, count);
      setStep('added'); setCount(1);
      return;
    } catch (error) {
      setStep('ready');
      const { code, status, body } = error instanceof ApiError ? error : { code: null, status: 0, body: {} };
      if (status === 401) { signIn(); return; }
      setRefusal(error);
      if (code === 'sold_out') { change({ in_stock: false }); setSoldOut(true); }
      if (code === 'product_unavailable') void reload(`piece:${piece.id}`); // the store hid it: the page says so
      if (code === 'cart_quantity_limit' && Number.isInteger(body.max_quantity)) { const limit = body.max_quantity as number; change({ max_quantity: limit }); setCount((now) => Math.min(now, limit)); }
    }
  };
  const add = async () => {
    if (running.current || step === 'busy') return;
    running.current = true;
    await send();
    running.current = false;
  };
  const choose = (next: number) => { setCount(next); setStep('ready'); setRefusal(null); };
  const { code, body } = refusal instanceof ApiError ? refusal : { code: null, body: {} };
  return (
    <div className="buy">
      <p className="buy-price"><Money amount={piece.price} />{piece.was && <s aria-label={t('السعر السابق', 'Price before')}><Money amount={piece.was} /></s>}</p>
      <div className="buy-row">
        {whole && most > 1 && (
          <div className="stepper" role="group" aria-label={t('الكمية', 'Quantity')}>
            <button onClick={() => { if (count > 1) choose(count - 1); }} aria-disabled={count === 1 || undefined} aria-label={t('أقل', 'Fewer')}><Minus aria-hidden /></button>
            <output aria-live="polite">{count}</output>
            <button onClick={() => { if (count < most) choose(count + 1); }} aria-disabled={count === most || undefined} aria-label={t('أكثر', 'More')}><Plus aria-hidden /></button>
          </div>
        )}
        <button className="solid buy-add" onClick={add} aria-disabled={step === 'busy' || undefined}><ShoppingBag aria-hidden /> {step === 'busy' ? t('تُضاف…', 'Adding…') : t('أضف إلى السلة', 'Add to cart')}</button>
        <Heart piece={piece} className="buy-heart" word />
      </div>
      <p className="buy-said" aria-live="polite">
        {code === 'cart_quantity_limit' ? <>{t(`أقصى كمية في الطلب الواحد ${body.max_quantity}، وفي سلتك منه ${body.cart_count}.`, `The most in one order is ${body.max_quantity}, and your cart has ${body.cart_count}.`)} <Link to={contactPlace(piece.id)}>{t('تواصل معنا', 'Contact us')}</Link></>
          : code === 'insufficient_stock' ? <StockRefusal product={piece.id} />
            : refusal ? errorText(refusal, lang, CART_ERRORS.add)
              : step === 'added' ? <>{t('صار في سلتك.', 'It is in your cart.')} <Link to="/cart">{t('افتح السلة', 'Open the cart')}</Link></>
                : count > 1 ? <>{t('مجموع المنتجات', 'Subtotal')}: <strong><Money amount={Math.round(piece.price * 100) * count / 100} /></strong>{count === most && <>. <LimitHint product={piece.id} limit={most} /></>}</>
                  : <>{t('الدفع عند الاستلام.', 'You pay when it arrives.')}{whole && most === 1 && <> <LimitHint product={piece.id} limit={most} /></>}</>}
      </p>
      <HeartLost />
      <Asides piece={piece} />
    </div>
  );
}

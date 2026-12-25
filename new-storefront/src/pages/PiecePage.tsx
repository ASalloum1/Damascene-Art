import { Minus, Plus, ShoppingBag, Star } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { ApiError, shop, type Piece } from '../lib/api';
import { counted, REVIEWS } from '../lib/count';
import { nameOf, useLang } from '../lib/lang';
import { useLoad } from '../lib/load';
import { Money } from '../lib/money';
import { addLater, useSession } from '../lib/session';
import { usePageSurface, useSurface } from '../lib/surface';
import { useTitle } from '../lib/title';
import { PieceCard } from '../parts/PieceCard';
import { usePictures } from '../parts/Pictures';
import { ProductReviews } from '../parts/Reviews';
import { scenesOf } from '../pieces/scenes';

export function PiecePage() {
  const id = Number(useParams().id);
  const { t, lang } = useLang();
  const known = useLoad('pieces', shop.all).data?.find((one) => one.id === id);
  const full = useLoad(Number.isInteger(id) ? `piece:${id}` : null, () => shop.piece(id));
  useLoad(Number.isInteger(id) ? `similar:${id}` : null, () => shop.similar(id));
  useLoad(Number.isInteger(id) ? `reviews:${id}` : null, () => shop.reviews(id));
  const piece = full.data ?? known;
  usePageSurface(useSurface(piece?.images[0]));
  useTitle(piece ? nameOf(piece, lang) : t('منتج', 'Product'));

  if (!piece) {
    return full.failed || !Number.isInteger(id)
      ? <div className="plain"><h1>{t('لم نجد هذا المنتج', 'This product was not found')}</h1><p>{t('ربما أُزيل من المتجر، أو أن الرابط غير صحيح.', 'It may have left the shop, or the link is wrong.')}</p><Link className="solid" to="/shop">{t('إلى المتجر', 'To the shop')}</Link></div>
      : <div className="piece piece-wait" aria-busy="true"><h1 className="sr">{t('يصل المنتج…', 'The product is on its way…')}</h1><div className="piece-top" aria-hidden="true"><span className="piece-main wait-block" /><div className="piece-buy"><span className="wait-line" /><span className="wait-line" /><span className="wait-line" /></div></div></div>;
  }
  return <Page key={piece.id} piece={piece} whole={Boolean(full.data)} />;
}

function Page({ piece, whole }: { piece: Piece; whole: boolean }) {
  const { t, lang } = useLang();
  const name = nameOf(piece, lang);
  const [viewer, openPicture] = usePictures(piece.images, name);
  const [at, setAt] = useState(0);
  const shown = piece.images[at];
  const focus = useSurface(shown);
  const { data: similar } = useLoad(`similar:${piece.id}`, () => shop.similar(piece.id));
  const { data: reviews } = useLoad(`reviews:${piece.id}`, () => shop.reviews(piece.id));

  return (
    <div className="piece" data-gone={!piece.in_stock || undefined}>
      <div className="piece-top">
        <div className="piece-pictures">
          {shown ? (
            <button className="piece-main" onClick={() => openPicture(at)} aria-label={t('كبّر الصورة', 'Enlarge the picture')}>
              <img key={shown} src={shown} alt={name} width={1120} height={1400} fetchPriority="high" style={{ viewTransitionName: 'piece-photo', objectPosition: focus ? `${Math.round(focus.x * 100)}% ${Math.round(focus.y * 100)}%` : undefined }} />
            </button>
          ) : <span className="piece-main piece-no-picture">{t('لا توجد صورة لهذا المنتج بعد', 'No picture of this product yet')}</span>}
          {piece.images.length > 1 && (
            <ul className="piece-thumbs">
              {piece.images.map((url, i) => <li key={url}><button aria-pressed={i === at} onClick={() => setAt(i)} aria-label={t(`الصورة ${i + 1} من ${piece.images.length}`, `Picture ${i + 1} of ${piece.images.length}`)}><img src={url} alt="" width={80} height={80} /></button></li>)}
            </ul>
          )}
        </div>
        <div className="piece-buy">
          {piece.category && <Link className="piece-kind" to={`/shop?category=${piece.category.id}`}>{nameOf(piece.category, lang)}</Link>}
          <h1 dir="auto" data-long={name.length > 34 || undefined}>{name}</h1>
          {reviews && reviews.summary.count > 0 && reviews.summary.average !== null && (
            <a className="piece-rate" href="#reviews"><Star aria-hidden /> <bdi>{reviews.summary.average}</bdi> {t('من 5', 'out of 5')} <span>({counted(reviews.summary.count, lang, REVIEWS, ['review', 'reviews'])})</span></a>
          )}
          <Buy piece={piece} whole={whole} />
          {piece.details && <div className="piece-details" lang="ar" dir="auto">{piece.details.split('\n').map((line) => <p key={line}>{line}</p>)}</div>}
        </div>
      </div>

      {viewer}

      {scenesOf(piece.id).map(({ name: scene, View }) => <View key={scene} piece={piece} />)}

      {reviews && <ProductReviews reviews={reviews} />}

      {similar && similar.length > 0 && (
        <section className="similar">
          <h2>{t('منتجات مشابهة', 'Similar products')}</h2>
          <ul className="grid">{similar.map((one) => <li key={one.id}><PieceCard piece={one} /></li>)}</ul>
        </section>
      )}
    </div>
  );
}

function Buy({ piece, whole }: { piece: Piece; whole: boolean }) {
  const { t } = useLang();
  const { state, add } = useSession();
  const go = useNavigate();
  const [count, setCount] = useState(1);
  const [step, setStep] = useState<'ready' | 'busy' | 'added'>('ready');
  const [refusal, setRefusal] = useState<{ text: string; contact: boolean } | null>(null);
  const most = piece.max_quantity;

  if (!piece.in_stock) {
    return (
      <div className="piece-gone">
        <p><strong>{t('غير متوفر حالياً', 'Not available right now')}</strong></p>
        <p>{t('نصنع لك مثله حسب الطلب، وقد يستغرق ذلك حتى شهر.', 'We can make one like it for you, and that can take up to a month.')}</p>
        <Link className="solid" to={`/custom?product=${piece.id}`}>{t('اطلبه كطلب مخصص', 'Ask for it as a custom order')}</Link>
      </div>
    );
  }
  const put = async () => {
    setRefusal(null);
    if (state !== 'in') { addLater.keep(piece.id, count); void go('/sign-in', { state: { from: `/piece/${piece.id}` } }); return; }
    setStep('busy');
    try {
      await add(piece.id, count);
      setStep('added');
    } catch (error) {
      setStep('ready');
      const code = error instanceof ApiError ? error.code : null, body = error instanceof ApiError ? error.body : {};
      if (error instanceof ApiError && error.status === 401) { addLater.keep(piece.id, count); void go('/sign-in', { state: { from: `/piece/${piece.id}` } }); return; }
      setRefusal(code === 'cart_quantity_limit' ? { text: t(`أقصى كمية في الطلب الواحد ${body.max_quantity}، وفي سلتك منه ${body.cart_count}.`, `The most in one order is ${body.max_quantity}, and your cart has ${body.cart_count}.`), contact: true }
        : code === 'insufficient_stock' ? { text: t('هذه الكمية غير متوفرة الآن. اختر كمية أقل أو', 'That quantity is not available now. Choose fewer, or'), contact: true }
          : code === 'sold_out' || code === 'product_unavailable' ? { text: t('لم يعد هذا المنتج متوفراً.', 'This product is no longer available.'), contact: false }
            : { text: t('لم يُضف المنتج. تحقق من الاتصال ثم حاول مجدداً.', 'The product was not added. Check your connection, then try again.'), contact: false });
    }
  };
  return (
    <div className="buy">
      <p className="buy-price"><Money amount={piece.price} />{piece.was && <s aria-label={t('السعر السابق', 'Price before')}><Money amount={piece.was} /></s>}</p>
      <div className="buy-row">
        {whole && most > 1 && (
          <div className="stepper" role="group" aria-label={t('الكمية', 'Quantity')}>
            <button onClick={() => { setCount((n) => Math.max(1, n - 1)); setStep('ready'); }} disabled={count === 1} aria-label={t('أقل', 'Fewer')}><Minus aria-hidden /></button>
            <output aria-live="polite">{count}</output>
            <button onClick={() => { setCount((n) => Math.min(most, n + 1)); setStep('ready'); }} disabled={count === most} aria-label={t('أكثر', 'More')}><Plus aria-hidden /></button>
          </div>
        )}
        <button className="solid buy-add" onClick={put} disabled={step === 'busy'}><ShoppingBag aria-hidden /> {step === 'busy' ? t('تُضاف…', 'Adding…') : t('أضف إلى السلة', 'Add to cart')}</button>
      </div>
      <p className="buy-said" aria-live="polite">
        {refusal ? <>{refusal.text} {refusal.contact && <Link to="/contact">{t('تواصل معنا', 'contact us')}</Link>}</>
          : step === 'added' ? <>{t('صار في سلتك.', 'It is in your cart.')} <Link to="/cart">{t('افتح السلة', 'Open the cart')}</Link></>
            : count === most && most > 1 ? <>{t(`تحتاج أكثر من ${most}؟`, `Need more than ${most}?`)} <Link to="/contact">{t('تواصل معنا', 'Contact us')}</Link></>
              : t('الدفع عند الاستلام.', 'You pay when it arrives.')}
      </p>
    </div>
  );
}

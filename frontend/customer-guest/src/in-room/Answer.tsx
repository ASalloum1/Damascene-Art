import { useEffect, type RefObject } from 'react';
import { Download, ShoppingBag } from 'lucide-react';
import { Link } from 'react-router';
import { ApiError, shop } from '../lib/api';
import { nameOf, useLang } from '../lib/lang';
import { useLoad } from '../lib/load';
import { Money } from '../lib/money';
import { calm } from '../lib/near';
import { hideBroken, photoProps } from '../lib/picture';
import { CartAnswer } from '../orders/limits';
import { useAddToCart } from '../orders/useAddToCart';
import { Clock } from '../parts/Clock';
import { Relief } from '../parts/Relief';
import { Failed } from '../parts/States';
import { sceneName, type Scene } from '../room/scenes';
import type { SceneMaking } from '../room/useScene';
import { SCENE } from '../room/words';

type Making = Omit<SceneMaking, 'chooser' | 'taker' | 'field' | 'answer'>;
/** Wider or narrower than this, the server gives the nearest shape that the model can draw. */
const drawn = (shape: number) => Math.min(21 / 9, Math.max(9 / 16, shape));

/** The picture. While it is made, the customer's place is carved in the wall, and then it takes its colour. `shape`: its width by its height. */
export function Answer({ making, place, picture, shape }: { making: Making; place: RefObject<HTMLElement | null>; picture: string | null; shape: number }) {
  const { t, lang } = useLang(), words = SCENE[lang], { scene, busy, arriving, piece } = making;
  useLoad(busy && piece ? `piece:${piece.id}` : null, () => shop.piece(piece!.id)); // it is here by the time its picture is
  // Its place opens under the button that was pressed, which on a phone is at the end of the screen.
  useEffect(() => { if (busy) place.current?.scrollIntoView({ block: 'start', behavior: calm() ? 'auto' : 'smooth' }); }, [busy, place]);
  return (
    <section ref={place} className="rm-answer" aria-label={words.result} data-is={busy ? 'busy' : scene ? 'here' : undefined}>
      <div className="rm-told"><p className={busy || arriving ? 'rm-news' : 'sr'} role="status">{making.news}</p>{busy && <Clock className="rm-clock" />}</div>
      {busy ? (
        <><Relief className="relief-coming rm-coming" src={picture} ratio={drawn(shape)} eager /><p className="rm-may">{words.mayLeave}</p></>
      ) : scene && (
        <figure key={scene.id}>
          <img className="takes-colour" src={scene.address} alt={sceneName(scene, lang)} width={Math.round(896 * drawn(shape))} height={896} />
          <figcaption>
            {scene.prompt.trim() ? <blockquote dir="auto">{scene.prompt}</blockquote> : <p className="rm-name">{words.scene}</p>}
            <Ways making={making} scene={scene} />
            <p className="rm-true">{t('صورة تقريبية من صنع الذكاء الاصطناعي. قد يختلف فيها قياس المنتج أو تفاصيله عن الحقيقة.', 'An approximate picture made by AI. The size of the product or its details can differ from the real one.')}</p>
          </figcaption>
        </figure>
      )}
    </section>
  );
}

/** What can be done with a picture: its product is bought first of all, whichever one the page has chosen since. */
function Ways({ making, scene: { product } }: { making: Making; scene: Scene }) {
  const { t, lang } = useLang(), words = SCENE[lang];
  const { data, error, failed } = useLoad(product ? `piece:${product}` : null, () => shop.piece(product!));
  // As on its own page: the shop does not show it any more.
  const gone = error instanceof ApiError && [404, 422].includes(error.status), piece = gone ? null : data ?? null, coming = product !== null && !data && !failed, [photo] = piece?.images ?? [];
  const { step, add, refusal, news } = useAddToCart(product ?? 0, '/scene-editor');
  return (
    <>
      {piece ? (
        <Link className="rm-product spot" to={`/products/${piece.id}`}>
          {photo && <img {...photoProps(photo, '72px', hideBroken)} alt="" width={72} height={72} />}<span>{nameOf(piece, lang)}</span>
          {piece.in_stock ? <strong><Money amount={piece.price} />{piece.was && <> <s aria-label={t('السعر السابق', 'Price before')}><Money amount={piece.was} /></s></>}</strong> : <em>{t('غير متوفر حالياً', 'Not available right now')}</em>}
        </Link>
      ) : coming && <span className="rm-product" aria-hidden="true" />}
      <div className="rm-ways">
        {piece?.in_stock && <button type="button" className="solid rm-add" onClick={add} aria-disabled={step === 'busy' || undefined}><ShoppingBag aria-hidden /> {step === 'busy' ? t('تُضاف…', 'Adding…') : t('أضف إلى السلة', 'Add to cart')}</button>}
        {coming && <span className="rm-add" aria-hidden="true" />}
        <p ref={news} tabIndex={-1} aria-live="polite"><CartAnswer product={product ?? 0} of={{ step, refusal }} /></p>
        <button type="button" className="outline" onClick={making.save}><Download aria-hidden /> {words.save}</button>
        {product && <button type="button" className="outline" onClick={() => making.another(piece)}>{words.another}</button>}
      </div>
      {product && !gone && <Link className="link" to={`/custom-order?product=${product}`} onClick={making.order}>{piece?.lettering === 'none' ? words.orderChange : words.order}</Link>}
    </>
  );
}

/** The last pictures of this customer, the newest first. */
export function Last({ making: { last, scene, show } }: { making: Making }) {
  const { lang } = useLang(), words = SCENE[lang];
  if (last.state === 'loading' || (last.state === 'ready' && !last.all.length)) return null;
  return (
    <section className="rm-last" aria-labelledby="rm-last">
      <h2 id="rm-last">{words.last}</h2>
      {last.problem ? <Failed onRetry={last.retry}>{last.problem}</Failed> : (
        <ul>{last.all.map((one, at) => (
          <li key={one.id}><button type="button" aria-pressed={one.id === scene?.id} aria-label={words.showAgain(sceneName(one, lang), one.prompt.trim() ? undefined : at + 1)} onClick={() => show(one)}>
            <img src={one.address} alt="" loading="lazy" /><span dir="auto">{sceneName(one, lang)}</span>{one.id === scene?.id && <small>{words.shownNow}</small>}
          </button></li>
        ))}</ul>
      )}
    </section>
  );
}

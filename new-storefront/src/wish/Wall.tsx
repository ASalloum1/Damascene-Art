import { Minus, Plus, Trash2, Undo2 } from 'lucide-react';
import { useId, type CSSProperties } from 'react';
import { useLang } from '../lib/lang';
import { Relief } from '../parts/Relief';
import { enterStays, TEXT_MAX } from '../requests/lines';
import type { CustomOrdering } from '../requests/useCustomOrder';
import type { RequestProduct } from '../requests/useRequestProducts';
import { REQUEST_COPY } from '../requests/words/request';
import { isLong, sizeOf } from './size';

/** The products of the request: each one is a slab in the wall to write on, with the product it starts from beside it. */
export function Wall({ products, wholesale, busy, missing }: { products: CustomOrdering['products']; wholesale: boolean; busy: boolean; missing: CustomOrdering['missing'] }) {
  const { lang } = useLang();
  const words = REQUEST_COPY[lang], { all, removed } = products;
  const gone = removed && <div className="wr-gone" role="status"><p>{words.lineRemoved(removed.number)}</p><button type="button" className="outline" onClick={removed.restore} disabled={busy}><Undo2 aria-hidden /> {words.restoreLine}</button></div>;
  return (
    <>
      {missing && <div className="trouble wr-trouble" role="alert"><p><strong>{words.productsFailed(missing.count)}</strong> {words.productsFailedHint}</p>{missing.askAgain && <button type="button" className="outline" onClick={missing.askAgain}>{words.tryAgain}</button>}</div>}
      {all.map((one, i) => <div key={one.id} className="wr-place">{removed?.number === i + 1 && gone}<Slab one={one} alone={all.length === 1} wholesale={wholesale} busy={busy} awaited={missing !== null} /></div>)}
      {removed && removed.number > all.length && gone}
      <div className="wr-more">
        {products.canAdd && <button type="button" className="outline" onClick={products.add} disabled={busy}><Plus aria-hidden /> {words.addLine}</button>}
        {all.length > 1 && <p role="status">{words.linesTotal(products.total)}</p>}
      </div>
    </>
  );
}

/** `awaited`: a product that a link asked for has not arrived. */
function Slab({ one: { control, wishField, ...one }, alone, wholesale, busy, awaited }: { one: RequestProduct; alone: boolean; wholesale: boolean; busy: boolean; awaited: boolean }) {
  const { t, lang } = useLang();
  const words = REQUEST_COPY[lang], id = useId(), own = one.choice === 'product' && one.product;
  const wish = own ? (wholesale ? words.lineNoteWholesale : t('ماذا نغيّر فيه؟', 'What should be different?')) : wholesale ? t('أو صِف ما تحتاجه', 'Or describe what you need') : words.lineDescribeCustom;
  // Nothing asked for yet: a custom order begins with the words, a wholesale request with a product of the shop. That one says what is missing.
  const empty = one.problems.product && t('اكتب ما تريده، أو اختر منتجاً من المتجر.', 'Write what you want, or choose a product from the shop.');
  const wordsFirst = !wholesale && !own && !one.arriving && !awaited, wishProblem = one.problems.wish ?? (wordsFirst ? empty : undefined), productProblem = wordsFirst ? undefined : empty;
  const write = (
    <div className="wr-write" key="write">
      <label htmlFor={`${id}-wish`}>{wish}{!one.wishRequired && (own || wholesale) && <small> {t('(اختياري)', '(optional)')}</small>}</label>
      <p className="field-hint" id={`${id}-wish-hint`}>{own && wholesale ? words.lineNoteWholesalePlaceholder : t('مثلاً: النوع، المقاس، الألوان، النقشة، وأين ستستخدمه.', 'For example: the type, size, colors, pattern, and where you will use it.')}</p>
      <textarea ref={(field) => { wishField(field); if (wordsFirst) control(field); }} id={`${id}-wish`} className="wr-slab" value={one.wish} maxLength={TEXT_MAX} placeholder={t('اكتب هنا', 'Write here')} rows={1} dir={one.wish ? 'auto' : undefined} data-long={isLong(one.wish) || undefined} style={{ '--root': sizeOf(one.wish || words.lineDescribeOtherPlaceholder) } as CSSProperties}
        onChange={(event) => one.typeWish(event.target.value)} aria-invalid={wishProblem ? true : undefined} aria-describedby={`${id}-wish-hint${wishProblem ? ` ${id}-wish-error` : ''}`} />
      {one.wishNearlyFull && <small className="field-count"><bdi dir="ltr">{one.wish.length} / {TEXT_MAX}</bdi></small>}
      {wishProblem && <p className="field-error" id={`${id}-wish-error`}>{wishProblem}</p>}
    </div>
  );
  const from = (
    <div className="wr-from" key="from">
      <button ref={wordsFirst ? undefined : control} type="button" className="wr-niche" onClick={one.choose} aria-invalid={productProblem ? true : undefined} aria-describedby={productProblem && `${id}-from-error`} data-own={own ? true : undefined}>
        {own ? <><Relief src={own.images[0]} words={one.name} eager /><span className="wr-niche-name"><bdi>{one.name}</bdi> <u>{t('غيّر المنتج', 'Change the product')}</u></span></>
          : <span className="wr-niche-ask">{one.arriving ? words.lineProductLoading : <>{wholesale ? t('اختر منتجاً من المتجر', 'Choose a product from the shop') : t('أو اختر من المتجر منتجاً يشبهه', 'Or choose a product like it from the shop')}<Plus aria-hidden /></>}</span>}
      </button>
      {own && <button type="button" className="link" onClick={one.describe}>{t('لا أريد هذا المنتج، أصف ما أريد', 'Not this product, I describe what I want')}</button>}
      {productProblem && <p className="field-error" id={`${id}-from-error`}>{productProblem}</p>}
      <div className="wr-count">
        <label htmlFor={`${id}-count`}>{words.lineQuantity}</label>
        <span dir="ltr"><button type="button" className="round" onClick={one.less} disabled={!one.canLess || busy} aria-label={words.decrease}><Minus aria-hidden /></button>
          <input id={`${id}-count`} inputMode="numeric" autoComplete="off" value={one.quantity} onChange={(event) => one.typeQuantity(event.target.value)} onKeyDown={enterStays} aria-invalid={one.problems.quantity ? true : undefined} aria-describedby={one.problems.quantity && `${id}-count-error`} size={Math.max(2, one.quantity.length)} />
          <button type="button" className="round" onClick={one.more} aria-label={words.increase}><Plus aria-hidden /></button></span>
      </div>
      {one.problems.quantity && <p className="field-error" id={`${id}-count-error`}>{one.problems.quantity}</p>}
    </div>
  );
  return (
    <fieldset className="wr-line" disabled={busy} data-alone={alone || undefined} data-kind={wholesale ? 'wholesale' : 'custom'}>
      <legend className="sr">{words.lineLabel(one.number)}</legend>
      {!alone && <div className="wr-line-head"><p aria-hidden="true">{words.lineLabel(one.number)}</p>{one.canRemove && <button type="button" className="outline" onClick={one.remove}><Trash2 aria-hidden /> {words.removeLineLabel(one.number)}</button>}</div>}
      {wholesale ? [from, write] : [write, from]}
    </fieldset>
  );
}

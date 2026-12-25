import { Minus, Plus, X } from 'lucide-react';
import { useId, type CSSProperties } from 'react';
import { useLang } from '../lib/lang';
import { Relief } from '../parts/Relief';
import { enterStays, TEXT_MAX } from '../requests/lines';
import type { CustomOrdering } from '../requests/useCustomOrder';
import type { RequestProduct } from '../requests/useRequestProducts';
import { REQUEST_COPY } from '../requests/words/request';
import { sizeOf } from './size';

/** The products of the request: each one is a slab in the wall to write on, with the product it starts from beside it. */
export function Wall({ products, wholesale, busy, missing }: { products: CustomOrdering['products']; wholesale: boolean; busy: boolean; missing: CustomOrdering['missing'] }) {
  const { lang } = useLang();
  const words = REQUEST_COPY[lang], { all } = products;
  return (
    <>
      {missing && <div className="trouble wr-trouble" role="alert"><p><strong>{words.productsFailed(missing.count)}</strong> {words.productsFailedHint}</p>{missing.askAgain && <button type="button" className="quiet" onClick={missing.askAgain}>{words.tryAgain}</button>}</div>}
      {all.map((one) => <Slab key={one.id} one={one} alone={all.length === 1} wholesale={wholesale} busy={busy} />)}
      <div className="wr-more">
        {products.canAdd && <button type="button" className="quiet" onClick={products.add} disabled={busy}><Plus aria-hidden /> {words.addLine}</button>}
        {all.length > 1 && <p role="status">{words.linesTotal(products.total)}</p>}
      </div>
    </>
  );
}

function Slab({ one: { control, wishField, ...one }, alone, wholesale, busy }: { one: RequestProduct; alone: boolean; wholesale: boolean; busy: boolean }) {
  const { t, lang } = useLang();
  const words = REQUEST_COPY[lang], id = useId(), own = one.choice === 'product' && one.product;
  const wish = own ? (wholesale ? words.lineNoteWholesale : t('ماذا نغيّر فيه؟', 'What should be different?')) : words.lineDescribeCustom;
  const example = own && wholesale ? words.lineNoteWholesalePlaceholder : own ? words.lineDescribeCustomPlaceholder : words.lineDescribeOtherPlaceholder;
  return (
    <fieldset className="wr-line" disabled={busy} data-alone={alone || undefined}>
      <legend className="sr">{words.lineLabel(one.number)}</legend>
      <div className="wr-write">
        <label htmlFor={`${id}-wish`}>{wish}{!one.wishRequired && own && <small> {t('(اختياري)', '(optional)')}</small>}</label>
        <textarea ref={wishField} id={`${id}-wish`} className="wr-slab" value={one.wish} maxLength={TEXT_MAX} placeholder={example} rows={1} dir={one.wish ? 'auto' : undefined} style={{ '--root': sizeOf(one.wish || example) } as CSSProperties}
          onChange={(event) => one.typeWish(event.target.value)} aria-invalid={one.problems.wish ? true : undefined} aria-describedby={one.problems.wish && `${id}-wish-error`} />
        {one.wishNearlyFull && <small className="field-count"><bdi dir="ltr">{one.wish.length} / {TEXT_MAX}</bdi></small>}
        {one.problems.wish && <p className="field-error" id={`${id}-wish-error`}>{one.problems.wish}</p>}
      </div>
      <div className="wr-from">
        <button ref={control} type="button" className="wr-niche" onClick={one.choose} aria-invalid={one.problems.product ? true : undefined} aria-describedby={one.problems.product && `${id}-from-error`} data-own={own ? true : undefined}>
          {own ? <><Relief src={own.images[0]} words={one.name} eager /><span className="wr-niche-name"><bdi>{one.name}</bdi> <u>{t('غيّره', 'Change it')}</u></span></>
            : <span className="wr-niche-ask">{one.arriving ? words.lineProductLoading : <>{t('أو ابدأ من منتج في المتجر', 'Or start from a product in the shop')}<Plus aria-hidden /></>}</span>}
        </button>
        {own && <button type="button" className="link" onClick={one.describe}>{t('بلا منتج، أصفه بكلامي', 'No product, I describe it')}</button>}
        {one.problems.product && <p className="field-error" id={`${id}-from-error`}>{t('اكتب ما تريده، أو ابدأ من منتج.', 'Write what you want, or start from a product.')}</p>}
        <div className="wr-count">
          <label htmlFor={`${id}-count`}>{words.lineQuantity}</label>
          <span dir="ltr"><button type="button" className="round" onClick={one.less} disabled={!one.canLess || busy} aria-label={words.decrease}><Minus aria-hidden /></button>
            <input id={`${id}-count`} inputMode="numeric" autoComplete="off" value={one.quantity} onChange={(event) => one.typeQuantity(event.target.value)} onKeyDown={enterStays} aria-invalid={one.problems.quantity ? true : undefined} aria-describedby={one.problems.quantity && `${id}-count-error`} size={Math.max(2, one.quantity.length)} />
            <button type="button" className="round" onClick={one.more} aria-label={words.increase}><Plus aria-hidden /></button></span>
          {one.canRemove && <button type="button" className="link" onClick={one.remove} aria-label={words.removeLineLabel(one.number)}><X aria-hidden /> {t('أزِله', 'Remove it')}</button>}
        </div>
        {one.problems.quantity && <p className="field-error" id={`${id}-count-error`}>{one.problems.quantity}</p>}
      </div>
    </fieldset>
  );
}

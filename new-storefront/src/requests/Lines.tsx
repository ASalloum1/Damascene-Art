import { ChevronDown, CircleAlert, Minus, Plus, Trash2 } from 'lucide-react';
import { useId } from 'react';
import { useLang } from '../lib/lang';
import { Money } from '../lib/money';
import { SOLD_OUT } from '../orders/words';
import { Field, Words } from '../parts/Field';
import { enterStays, minPerProduct, TEXT_MAX, totalOf, type RequestKind, type RequestLine } from './lines';
import { productNameOf } from './names';
import { ProductPicker, ProductPicture } from './ProductPicker';
import type { RequestProduct, RequestProducts } from './useRequestProducts';
import { REQUEST_COPY } from './words/request';

/** The products of a request, each with its own quantity and wish. */
export function Lines({ kind, products: { all, total, canAdd, add, choosing } }: { kind: RequestKind; products: RequestProducts }) {
  const { lang } = useLang();
  const words = REQUEST_COPY[lang];
  return (
    <div className="rq-lines">
      {kind === 'wholesale' && <div className="rq-rules"><p>{words.wholesaleAudience}</p><p role="note">{words.wholesaleMinNote(minPerProduct(kind))}</p></div>}
      <ol>{all.map((product) => <LineFields key={product.id} custom={kind === 'custom'} {...product} />)}</ol>
      <div className="rq-more">
        <button type="button" className="outline" onClick={add} disabled={!canAdd}><Plus aria-hidden /> {words.addLine}</button>
        <p aria-live="polite">{words.linesTotal(total)}</p>
      </div>
      {choosing && <ProductPicker {...choosing} />}
    </div>
  );
}

function LineFields({ custom, control, wishField, ...line }: RequestProduct & { custom: boolean }) {
  const { lang } = useLang();
  const words = REQUEST_COPY[lang], { product, number, problems, wishRequired: other } = line, id = useId();
  const wish = {
    name: `${line.id}-description`, label: custom ? words.lineDescribeCustom : words.lineNoteWholesale, value: line.wish, optional: !other, required: other, maxLength: TEXT_MAX, error: problems.wish,
    placeholder: other ? words.lineDescribeOtherPlaceholder : custom ? words.lineDescribeCustomPlaceholder : words.lineNoteWholesalePlaceholder,
  };
  return (
    <li className="rq-line" data-line={line.id}>
      <div className={line.canRemove ? 'rq-line-head' : 'sr'}>
        <h3>{words.lineLabel(number)}</h3>
        {line.canRemove && <button type="button" className="link" onClick={line.remove} aria-label={words.removeLineLabel(number)}><Trash2 aria-hidden /> {words.removeLine}</button>}
      </div>
      <div className="rq-line-what">
        <div className="field">
          <span className="rq-label" id={`${id}-product`}>{words.lineProduct}</span>
          <button ref={control} type="button" className="rq-product" aria-haspopup="dialog" aria-labelledby={`${id}-product ${id}-value`} aria-invalid={problems.product ? true : undefined} aria-describedby={problems.product && `${id}-product-error`} onClick={line.choose}>
            {line.name === null ? <><span id={`${id}-value`} className="rq-none">{line.arriving ? words.lineProductLoading : words.lineProductChoose}</span><ChevronDown aria-hidden /></> : (
              <>
                <ProductPicture address={product && (product.images[0] ?? null)} described={!product} />
                <span id={`${id}-value`} className="rq-row-words">
                  <strong><bdi>{line.name}</bdi></strong>
                  <span>{!product ? words.otherNote : product.in_stock ? <Money amount={product.price} /> : SOLD_OUT[lang].now}</span>
                </span>
                <span className="rq-change">{words.lineProductChange}</span>
              </>
            )}
          </button>
          {problems.product && <p className="field-error" id={`${id}-product-error`}><CircleAlert aria-hidden /> {problems.product}</p>}
        </div>
        <div className="field">
          <label htmlFor={`${id}-quantity`}>{words.lineQuantity}</label>
          <span className="rq-quantity">
            <button type="button" onClick={line.less} disabled={!line.canLess} aria-label={words.decrease}><Minus aria-hidden /></button>
            <input id={`${id}-quantity`} type="text" inputMode="numeric" autoComplete="off" value={line.quantity} aria-invalid={problems.quantity ? true : undefined} aria-describedby={problems.quantity && `${id}-quantity-error`}
              onChange={(event) => line.typeQuantity(event.target.value)} onKeyDown={enterStays} />
            <button type="button" onClick={line.more} aria-label={words.increase}><Plus aria-hidden /></button>
          </span>
          {problems.quantity && <p className="field-error" id={`${id}-quantity-error`}><CircleAlert aria-hidden /> {problems.quantity}</p>}
        </div>
      </div>
      {custom || other
        ? <Words {...wish} ref={wishField} most={line.wishNearlyFull ? TEXT_MAX : undefined} rows={3} onChange={(event) => line.typeWish(event.target.value)} />
        : <Field {...wish} ref={wishField} onChange={(event) => line.typeWish(event.target.value)} />}
    </li>
  );
}

/** The products as the review lists them. */
export function LinesReview({ lines }: { lines: RequestLine[] }) {
  const { lang } = useLang();
  return (
    <>
      <ul className="rq-review-lines">
        {lines.map((line) => (
          <li key={line.key}>
            <ProductPicture address={line.product && (line.product.images[0] ?? null)} described={!line.product} />
            <span className="rq-row-words"><strong><bdi>{productNameOf(line, lang)}</bdi></strong>{line.description.trim() && <span className="rq-wish" dir="auto">{line.description}</span>}</span>
            <span className="rq-times">× {line.quantity}</span>
          </li>
        ))}
      </ul>
      <p className="rq-review-total">{REQUEST_COPY[lang].linesTotal(totalOf(lines))}</p>
    </>
  );
}

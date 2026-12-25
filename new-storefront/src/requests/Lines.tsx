import { ChevronDown, CircleAlert, Minus, PenLine, Plus, Trash2 } from 'lucide-react';
import { useId, useRef, useState, type MouseEvent } from 'react';
import type { Piece } from '../lib/api';
import { nameOf, useLang } from '../lib/lang';
import { Money } from '../lib/money';
import { SOLD_OUT } from '../orders/words';
import { Field, Words } from '../parts/Field';
import { MAX_LINES, MAX_QUANTITY, minPerProduct, newLine, quantityTyped, TEXT_MAX, totalOf, type RequestKind, type RequestLine, type RequestTrouble, type Troubles } from './lines';
import { ProductPicker, ProductPicture } from './ProductPicker';
import { REQUEST_COPY } from './words/request';

type LinesProps = { kind: RequestKind; lines: RequestLine[]; troubles: Troubles; onLines: (change: (lines: RequestLine[]) => RequestLine[], ...settled: string[]) => void };
/** The products of a request, each with its own quantity and wish. `onLines` also takes the names of the troubles that the change settles. */
export function Lines({ kind, lines, troubles, onLines }: LinesProps) {
  const { lang } = useLang();
  const words = REQUEST_COPY[lang];
  const [picking, setPicking] = useState<string | null>(null);
  const list = useRef<HTMLOListElement>(null);
  const current = lines.find((line) => line.key === picking);
  const taken = new Map(lines.flatMap((line, index) => (line.product && line.key !== picking ? [[line.product.id, index + 1] as const] : [])));

  const change = (key: string, fields: Partial<RequestLine>, ...settled: string[]) => onLines((now) => now.map((line) => (line.key === key ? { ...line, ...fields } : line)), ...settled.map((field) => `${key}.${field}`));
  const remove = (key: string) => {
    // The pressed button leaves with its line: the line before it goes on.
    const at = lines.findIndex((line) => line.key === key), next = lines[at === 0 ? 1 : at - 1];
    list.current?.querySelector<HTMLElement>(`[data-line='${next.key}'] [aria-haspopup]`)?.focus();
    onLines((now) => now.filter((line) => line.key !== key), `${key}.product`, `${key}.quantity`, `${key}.description`);
  };
  const add = () => {
    const line = newLine(kind);
    onLines((now) => (now.length >= MAX_LINES ? now : [...now, line]));
  };
  const pick = (product: Piece | null) => {
    if (!current) return;
    if (product) change(current.key, { choice: 'product', product }, 'product', 'description');
    else change(current.key, { choice: 'other', product: null }, 'product');
    setPicking(null);
    // "Other" makes the description required: it is the next thing to fill in, once the list is closed.
    if (!product) requestAnimationFrame(() => list.current?.querySelector<HTMLElement>(`[name='${current.key}-description']`)?.focus());
  };

  return (
    <div className="rq-lines">
      {kind === 'wholesale' && <div className="rq-rules"><p>{words.wholesaleAudience}</p><p role="note">{words.wholesaleMinNote(minPerProduct(kind))}</p></div>}
      <ol ref={list}>
        {lines.map((line, index) => (
          <LineFields key={line.key} kind={kind} line={line} number={index + 1} only={lines.length === 1} troubles={troubles} onRemove={() => remove(line.key)}
            onChange={(fields, field) => change(line.key, fields, field)}
            // The second press of a double click on a kind of request lands here.
            onOpen={(event) => { if (event.detail <= 1) setPicking(line.key); }} />
        ))}
      </ol>
      <div className="rq-more">
        <button type="button" className="outline" onClick={add} disabled={lines.length >= MAX_LINES}><Plus aria-hidden /> {words.addLine}</button>
        <p aria-live="polite">{words.linesTotal(totalOf(lines))}</p>
      </div>
      {current && <ProductPicker current={current} taken={taken} onPick={pick} onClose={() => setPicking(null)} />}
    </div>
  );
}

type LineProps = {
  kind: RequestKind; line: RequestLine; number: number; only: boolean; troubles: Troubles;
  onChange: (fields: Partial<RequestLine>, field: 'quantity' | 'description') => void; onRemove: () => void; onOpen: (event: MouseEvent) => void;
};
function LineFields({ kind, line, number, only, troubles, onChange, onRemove, onOpen }: LineProps) {
  const { lang } = useLang();
  const words = REQUEST_COPY[lang], custom = kind === 'custom', other = line.choice === 'other', least = minPerProduct(kind);
  const id = useId(), wordsFor = (trouble?: RequestTrouble) => trouble && (trouble === 'lineWholesaleMin' ? words.lineWholesaleMin(least) : words[trouble]);
  const product = wordsFor(troubles[`${line.key}.product`]), quantity = wordsFor(troubles[`${line.key}.quantity`]);
  const now = Number(line.quantity) || 0, step = (by: number) => onChange({ quantity: String(Math.min(MAX_QUANTITY, Math.max(least, now + by))) }, 'quantity');
  const wish = {
    name: `${line.key}-description`, label: custom ? words.lineDescribeCustom : words.lineNoteWholesale, value: line.description, optional: !other, required: other, maxLength: TEXT_MAX, error: wordsFor(troubles[`${line.key}.description`]),
    placeholder: other ? words.lineDescribeOtherPlaceholder : custom ? words.lineDescribeCustomPlaceholder : words.lineNoteWholesalePlaceholder,
  };
  return (
    <li className="rq-line" data-line={line.key}>
      <div className={only ? 'sr' : 'rq-line-head'}>
        <h3>{words.lineLabel(number)}</h3>
        {!only && <button type="button" className="link" onClick={onRemove} aria-label={words.removeLineLabel(number)}><Trash2 aria-hidden /> {words.removeLine}</button>}
      </div>
      <div className="rq-line-what">
        <div className="field">
          <span className="rq-label" id={`${id}-product`}>{words.lineProduct}</span>
          <button type="button" className="rq-product" aria-haspopup="dialog" aria-labelledby={`${id}-product ${id}-value`} aria-invalid={product ? true : undefined} aria-describedby={product && `${id}-product-error`} onClick={onOpen}>
            {line.choice === '' ? <><span id={`${id}-value`} className="rq-none">{line.asked?.status === 'loading' ? words.lineProductLoading : words.lineProductChoose}</span><ChevronDown aria-hidden /></> : (
              <>
                {line.product ? <ProductPicture piece={line.product} /> : <span className="rq-other"><PenLine aria-hidden /></span>}
                <span id={`${id}-value`} className="rq-row-words">
                  <strong><bdi>{line.product ? nameOf(line.product, lang) : words.otherProduct}</bdi></strong>
                  <span>{!line.product ? words.lineOtherBody : line.product.in_stock ? <Money amount={line.product.price} /> : SOLD_OUT[lang].now}</span>
                </span>
                <span className="rq-change">{words.lineProductChange}</span>
              </>
            )}
          </button>
          {product && <p className="field-error" id={`${id}-product-error`}><CircleAlert aria-hidden /> {product}</p>}
        </div>
        <div className="field">
          <label htmlFor={`${id}-quantity`}>{words.lineQuantity}</label>
          <span className="rq-quantity">
            <button type="button" onClick={() => step(-1)} disabled={now <= least} aria-label={words.decrease}><Minus aria-hidden /></button>
            <input id={`${id}-quantity`} type="text" inputMode="numeric" autoComplete="off" value={line.quantity} aria-invalid={quantity ? true : undefined} aria-describedby={quantity && `${id}-quantity-error`}
              onChange={(event) => onChange({ quantity: quantityTyped(event.target.value) }, 'quantity')} onKeyDown={(event) => { if (event.key === 'Enter') event.preventDefault(); }} />
            <button type="button" onClick={() => step(1)} aria-label={words.increase}><Plus aria-hidden /></button>
          </span>
          {quantity && <p className="field-error" id={`${id}-quantity-error`}><CircleAlert aria-hidden /> {quantity}</p>}
        </div>
      </div>
      {custom || other
        ? <Words {...wish} most={line.description.length > TEXT_MAX * 0.8 ? TEXT_MAX : undefined} rows={3} onChange={(event) => onChange({ description: event.target.value }, 'description')} />
        : <Field {...wish} onChange={(event) => onChange({ description: event.target.value }, 'description')} />}
    </li>
  );
}

/** The products as the review lists them. */
export function LinesReview({ lines }: { lines: RequestLine[] }) {
  const { lang } = useLang();
  const words = REQUEST_COPY[lang];
  return (
    <>
      <ul className="rq-review-lines">
        {lines.map((line) => (
          <li key={line.key}>
            {line.product ? <ProductPicture piece={line.product} /> : <span className="rq-other"><PenLine aria-hidden /></span>}
            <span className="rq-row-words"><strong><bdi>{line.product ? nameOf(line.product, lang) : words.otherProduct}</bdi></strong>{line.description.trim() && <span className="rq-wish" dir="auto">{line.description}</span>}</span>
            <span className="rq-times">× {line.quantity}</span>
          </li>
        ))}
      </ul>
      <p className="rq-review-total">{words.linesTotal(totalOf(lines))}</p>
    </>
  );
}

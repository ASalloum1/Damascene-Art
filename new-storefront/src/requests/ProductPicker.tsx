import { Check, PenLine, Search } from 'lucide-react';
import { useDeferredValue, useEffect, useRef, useState, type ReactNode } from 'react';
import type { Piece } from '../lib/api';
import { nameOf, useLang } from '../lib/lang';
import { useLoad } from '../lib/load';
import { Money } from '../lib/money';
import { SOLD_OUT } from '../orders/words';
import { Dialog } from '../parts/Dialog';
import { requestProducts, type RequestLine } from './lines';
import { REQUEST_COPY } from './words/request';

const OTHER = 'أخرى';
const plain = (text: string) => text.toLocaleLowerCase().trim();

type Props = {
  current: RequestLine;
  /** The products that other lines have, and the number of that line. */
  taken: Map<number, number>;
  /** Null for a product that is not in the shop. */
  onPick: (product: Piece | null) => void; onClose: () => void;
};
/** The shop's products to choose one from. "Other" stands under the list, so it is always in view. */
export function ProductPicker({ current, taken, onPick, onClose }: Props) {
  const { lang } = useLang();
  const words = REQUEST_COPY[lang];
  const { data, failed, busy, retry } = useLoad('request-products', requestProducts);
  const [query, setQuery] = useState('');
  const wanted = plain(useDeferredValue(query));
  const box = useRef<HTMLDivElement>(null);
  // It starts on the chosen product, or the first one: a search field with the focus would raise a phone's keyboard over the list.
  useEffect(() => { (box.current?.querySelector<HTMLElement>('[aria-current]') ?? box.current?.querySelector<HTMLElement>('li button:not(:disabled)'))?.focus(); }, []);

  const found = data?.filter((one) => !wanted || [one.name, one.english_name, one.category?.name, one.category?.english_name].some((text) => plain(text ?? '').includes(wanted)));
  return (
    <Dialog title={words.pickerTitle} onClose={onClose} wide>
      <div className="rq-pick" ref={box}>
        <div className="find" role="search">
          <Search aria-hidden /><label className="sr" htmlFor="rq-find">{words.pickerSearch}</label>
          {/* The dialog stands inside the form: Enter must not send the step. */}
          <input id="rq-find" type="search" dir={query ? 'auto' : undefined} autoComplete="off" placeholder={words.pickerSearch} value={query} onChange={(event) => setQuery(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') event.preventDefault(); }} />
        </div>
        <div className="rq-pick-list" aria-busy={(busy && !data) || undefined}>
          {found?.length ? (
            <ul>
              {found.map((one) => {
                const line = taken.get(one.id), category = one.category && one.category.name !== OTHER ? nameOf(one.category, lang) : null;
                return (
                  <li key={one.id}>
                    <Row chosen={current.product?.id === one.id && words.pickerSelected} disabled={Boolean(line)} onClick={() => onPick(one)} picture={<ProductPicture piece={one} />}
                      name={<bdi>{nameOf(one, lang)}</bdi>} note={line ? words.pickerOnLine(line) : category} end={one.in_stock ? <Money amount={one.price} /> : SOLD_OUT[lang].now} />
                  </li>
                );
              })}
            </ul>
          ) : data ? <p role="status">{words.pickerEmpty}</p>
            : failed ? <div role="alert"><p><strong>{words.askedErrorTitle(2)}</strong></p><p>{words.pickerErrorHint}</p><button type="button" className="outline" onClick={retry}>{lang === 'ar' ? 'إعادة المحاولة' : 'Try again'}</button></div>
              : <p role="status">{words.pickerLoading}</p>}
        </div>
        <Row chosen={current.choice === 'other' && words.pickerSelected} onClick={() => onPick(null)} picture={<span className="rq-other"><PenLine aria-hidden /></span>} name={words.otherProduct} note={words.pickerOtherHint} />
      </div>
    </Dialog>
  );
}

export function ProductPicture({ piece }: { piece: Piece }) {
  const [address] = piece.images;
  return address ? <img src={address} alt="" width={64} height={80} loading="lazy" /> : <span className="rq-other" />;
}

type RowProps = { chosen: string | false; disabled?: boolean; onClick: () => void; picture: ReactNode; name: ReactNode; note: ReactNode; end?: ReactNode };
function Row({ chosen, disabled, onClick, picture, name, note, end }: RowProps) {
  return (
    <button type="button" className="rq-row" aria-current={chosen ? true : undefined} disabled={disabled} onClick={onClick}>
      {picture}
      <span className="rq-row-words"><strong>{name}</strong>{note && <span>{note}</span>}{end && <span className="rq-row-end">{end}</span>}</span>
      {chosen && <span className="rq-chosen"><Check aria-hidden /><span className="sr">{chosen}</span></span>}
    </button>
  );
}

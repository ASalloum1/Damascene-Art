import { Check, PenLine, Search } from 'lucide-react';
import type { ReactNode, Ref } from 'react';
import { useLang } from '../lib/lang';
import { Money } from '../lib/money';
import { SOLD_OUT } from '../orders/words';
import { Dialog } from '../parts/Dialog';
import { useProductChoice } from './useProductChoice';
import type { RequestProducts } from './useRequestProducts';
import { REQUEST_COPY } from './words/request';

/** The shop's products to choose one from. "Other" stands under the list, so it is always in view. */
export function ProductPicker({ line, taken, pick, cancel }: NonNullable<RequestProducts['choosing']>) {
  const { lang } = useLang();
  const words = REQUEST_COPY[lang];
  const { state, retry, search, options, otherChosen, startsAt, start } = useProductChoice(line, taken);
  return (
    <Dialog title={words.chooseProduct} onClose={cancel} wide>
      <div className="rq-pick">
        <div className="find" role="search">
          <Search aria-hidden /><label className="sr" htmlFor="rq-find">{words.searchProducts}</label>
          <input id="rq-find" type="search" dir={search.value ? 'auto' : undefined} autoComplete="off" placeholder={words.searchProducts} {...search} />
        </div>
        <div className="rq-pick-list" aria-busy={state === 'loading' || undefined}>
          {options.length ? (
            <ul>
              {options.map(({ product, name, category, picture, price, chosen, takenBy }) => (
                <li key={product.id}>
                  <Row start={startsAt === product.id ? start : undefined} chosen={chosen && words.chosenNow} disabled={takenBy !== null} onClick={() => pick(product)} picture={<ProductPicture address={picture} />}
                    name={<bdi>{name}</bdi>} note={takenBy !== null ? words.alreadyChosen(takenBy) : category} end={price !== null ? <Money amount={price} /> : SOLD_OUT[lang].now} />
                </li>
              ))}
            </ul>
          ) : state === 'ready' ? <p role="status">{words.searchEmpty}</p>
            : state === 'failed' ? <div role="alert"><p><strong>{words.productsFailed(2)}</strong></p><p>{words.chooseFailedHint}</p><button type="button" className="outline" onClick={retry}>{words.tryAgain}</button></div>
              : <p role="status">{words.productsLoading}</p>}
        </div>
        <Row start={startsAt === 'other' ? start : undefined} chosen={otherChosen && words.chosenNow} onClick={() => pick(null)} picture={<ProductPicture address={null} described />} name={words.otherProduct} note={words.otherHint} />
      </div>
    </Dialog>
  );
}

export function ProductPicture({ address, described }: { address: string | null; described?: boolean }) {
  return address ? <img src={address} alt="" width={64} height={80} loading="lazy" /> : <span className="rq-other">{described && <PenLine aria-hidden />}</span>;
}

type RowProps = { start?: Ref<HTMLButtonElement>; chosen: string | false; disabled?: boolean; onClick: () => void; picture: ReactNode; name: ReactNode; note: ReactNode; end?: ReactNode };
function Row({ start, chosen, disabled, onClick, picture, name, note, end }: RowProps) {
  return (
    <button ref={start} type="button" className="rq-row" aria-current={chosen ? true : undefined} disabled={disabled} onClick={onClick}>
      {picture}
      <span className="rq-row-words"><strong>{name}</strong>{note && <span>{note}</span>}{end && <span className="rq-row-end">{end}</span>}</span>
      {chosen && <span className="rq-chosen"><Check aria-hidden /><span className="sr">{chosen}</span></span>}
    </button>
  );
}

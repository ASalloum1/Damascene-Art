import { ImageOff, Search } from 'lucide-react';
import type { Piece } from '../lib/api';
import { Dialog } from '../parts/Dialog';
import { Failed } from '../parts/States';
import { useShopProducts } from './useShopProducts';
import type { SceneWords } from './words';

type Props = { chosen: number | null; onPick: (piece: Piece) => void; onClose: () => void; words: SceneWords };
export function CatalogPicker({ chosen, onPick, onClose, words }: Props) {
  const { state, retry, search, options, startsAt, start } = useShopProducts(chosen);
  return (
    <Dialog title={words.chooseProduct} onClose={onClose} wide>
      <div className="room-pick">
        <div className="find" role="search">
          <Search aria-hidden /><label className="sr" htmlFor="scene-find">{words.searchProducts}</label>
          <input id="scene-find" type="search" dir={search.value ? 'auto' : undefined} autoComplete="off" placeholder={words.searchExample} {...search} />
        </div>
        {options.length ? (
          <ul>
            {options.map((one) => (
              <li key={one.product.id}>
                <button ref={one.product.id === startsAt ? start : undefined} type="button" aria-pressed={one.chosen} onClick={() => onPick(one.product)}>
                  {one.picture ? <img src={one.picture} alt="" loading="lazy" decoding="async" /> : <i><ImageOff aria-hidden /></i>}<bdi>{one.name}</bdi>
                </button>
              </li>
            ))}
          </ul>
        ) : state === 'failed' ? <Failed onRetry={retry}>{words.productsFailed}</Failed> : <p role="status">{state === 'ready' ? words.searchEmpty : words.productsLoading}</p>}
      </div>
    </Dialog>
  );
}

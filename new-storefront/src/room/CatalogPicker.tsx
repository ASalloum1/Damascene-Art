import { ImageOff, Search } from 'lucide-react';
import { useDeferredValue, useState } from 'react';
import type { Piece } from '../lib/api';
import { nameOf, useLang } from '../lib/lang';
import { useLoad } from '../lib/load';
import { Dialog } from '../parts/Dialog';
import { Failed } from '../parts/States';
import { catalogue } from './scenes';
import type { SceneWords } from './words';

/** Without the small signs over and under Arabic letters, which nobody types in a search. */
const plain = (text: string | null) => (text ?? '').toLocaleLowerCase().replace(/[\u064b-\u0652]/g, '').trim();

type Props = { chosen: number | null; onPick: (piece: Piece) => void; onClose: () => void; words: SceneWords };
export function CatalogPicker({ chosen, onPick, onClose, words }: Props) {
  const { lang } = useLang();
  const { data, failed, retry } = useLoad('scene-products', catalogue);
  const [query, setQuery] = useState('');
  const wanted = plain(useDeferredValue(query));
  const found = wanted ? data?.filter((one) => plain(one.name).includes(wanted) || plain(one.english_name).includes(wanted)) : data;
  return (
    <Dialog title={words.catalogTitle} onClose={onClose} wide>
      <div className="room-pick">
        <div className="find" role="search">
          <Search aria-hidden /><label className="sr" htmlFor="scene-find">{words.searchLabel}</label>
          <input id="scene-find" type="search" dir={query ? 'auto' : undefined} autoComplete="off" placeholder={words.searchPlaceholder} value={query} onChange={(event) => setQuery(event.target.value)} />
        </div>
        {found?.length ? (
          <ul>
            {found.map((one) => (
              <li key={one.id}>
                <button type="button" aria-pressed={one.id === chosen} onClick={() => onPick(one)}>
                  {one.images[0] ? <img src={one.images[0]} alt="" loading="lazy" decoding="async" /> : <i><ImageOff aria-hidden /></i>}<bdi>{nameOf(one, lang)}</bdi>
                </button>
              </li>
            ))}
          </ul>
        ) : failed && !data ? <Failed onRetry={retry}>{words.catalogFailed}</Failed> : <p role="status">{data ? words.noMatch : words.catalogLoading}</p>}
      </div>
    </Dialog>
  );
}

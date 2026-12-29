import { useLang } from '../lib/lang';
import { Money } from '../lib/money';
import { Dialog } from '../parts/Dialog';
import { Relief } from '../parts/Relief';
import { Failed } from '../parts/States';
import type { Piece } from '../lib/api';
import { PICTURE } from '../picture/words';
import type { RequestLine } from '../requests/lines';
import { useProductChoice } from '../requests/useProductChoice';
import { REQUEST_COPY } from '../requests/words/request';

/** The shop's products to start from. What is chosen gives its colour back: it will be made again, differently. */
export function Choose({ line, named, taken, pick, cancel }: { line: RequestLine; named: boolean; taken: Map<number, number>; pick: (product: Piece | null) => void; cancel: () => void }) {
  const { t, lang } = useLang();
  const { start, ...choice } = useProductChoice(line, named, taken), words = REQUEST_COPY[lang];
  return (
    <Dialog title={t('من أي منتج نبدأ؟', 'Which product do we start from?')} onClose={cancel} wide>
      <div className="wr-find"><input type="search" {...choice.search} aria-label={words.searchProducts} placeholder={words.searchProducts} /></div>
      <button type="button" ref={choice.startsAt === 'other' ? start : undefined} className="wr-other" aria-pressed={choice.otherChosen} onClick={() => pick(null)}><strong>{words.otherProduct}</strong><span>{words.otherHint}</span></button>
      {choice.state === 'loading' && <p role="status">{words.productsLoading}</p>}
      {choice.state === 'failed' && <Failed onRetry={choice.retry}>{words.productsFailed(3)} {words.chooseFailedHint}</Failed>}
      {choice.noWords ? <p role="status">{PICTURE[lang].noWordsOnTile}</p> : choice.state === 'ready' && !choice.options.length && <p role="status">{words.searchEmpty}</p>}
      <ul className="wr-options">{choice.options.map((one) => (
        <li key={one.product.id}><button type="button" ref={choice.startsAt === one.product.id ? start : undefined} aria-pressed={one.chosen} disabled={one.takenBy !== null} onClick={() => pick(one.product)}>
          <Relief src={one.picture} shown={one.chosen ? 0 : 1} words={one.name} />
          <strong>{one.name}</strong><small>{one.takenBy !== null ? words.alreadyChosen(one.takenBy) : one.chosen ? words.chosenNow : one.price === null ? t('غير متوفر حالياً، ونصنعه لك', 'Not available now, can be made') : <Money amount={one.price} />}</small>
        </button></li>
      ))}</ul>
    </Dialog>
  );
}

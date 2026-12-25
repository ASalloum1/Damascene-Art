import { useLang } from '../lib/lang';
import { Money } from '../lib/money';
import { Dialog } from '../parts/Dialog';
import { Relief } from '../parts/Relief';
import { Failed } from '../parts/States';
import type { SceneMaking } from '../room/useScene';
import { useShopProducts } from '../room/useShopProducts';
import { SCENE } from '../room/words';
import '../styles/wish.css';

/** The shop's products, to see one of them at home. Drawn as in the custom order: the chosen one is only carved, its colour is on the page. */
export function Choose({ chosen, pick, cancel }: { chosen: number | null } & NonNullable<SceneMaking['choosing']>) {
  const { t, lang } = useLang(), words = SCENE[lang];
  const { start, ...shop } = useShopProducts(chosen);
  return (
    <Dialog title={words.chooseProduct} onClose={cancel} wide>
      <div className="wr-find"><input type="search" {...shop.search} aria-label={words.searchProducts} placeholder={words.searchProducts} /></div>
      {shop.state === 'loading' && <p role="status">{words.productsLoading}</p>}
      {shop.state === 'failed' && <Failed onRetry={shop.retry}>{words.productsFailed}</Failed>}
      {shop.state === 'ready' && !shop.options.length && <p role="status">{words.searchEmpty}</p>}
      <ul className="wr-options">{shop.options.map((one) => (
        <li key={one.product.id}><button type="button" ref={shop.startsAt === one.product.id ? start : undefined} aria-pressed={one.chosen} onClick={() => pick(one.product)}>
          <Relief small src={one.picture} shown={one.chosen ? 0 : 1} words={one.name} />
          <strong>{one.name}</strong><small>{one.chosen ? t('اخترته', 'Chosen') : one.soldOut ? t('غير متوفر حالياً', 'Not available right now') : <Money amount={one.product.price} />}</small>
        </button></li>
      ))}</ul>
    </Dialog>
  );
}

import { useEffect } from 'react';
import { Link } from 'react-router';
import { shop } from '../lib/api';
import { counted, PIECES } from '../lib/count';
import { nameOf, useLang } from '../lib/lang';
import { useLoad } from '../lib/load';
import { Hero } from '../mirror/Hero';
import { PieceCard } from '../parts/PieceCard';
import { ReviewSheets } from '../parts/Reviews';
import { Scene, shownInScene } from '../pieces/scenes';

export function Home() {
  // The way through the glass must not wait for the code of the next page.
  useEffect(() => { const early = setTimeout(() => void import('./PiecePage'), 1800); return () => clearTimeout(early); }, []);
  return (
    <>
      <Hero />
      <Scene name="shell-box" />
      <Scene name="mosaic-box" />
      <Scene name="clutch" />
      <Shelf />
      <Scene name="tray" />
      <Scene name="board" />
      <Said />
      <Closing />
    </>
  );
}

function Shelf() {
  const { t, lang } = useLang();
  const { data: pieces } = useLoad('pieces', shop.all);
  const { data: categories } = useLoad('categories', shop.categories);
  // One product of each category, and rather one that has no scene of its own on this page.
  const shelf = categories?.flatMap((one) => {
    const own = pieces?.filter((piece) => piece.category?.id === one.id) ?? [];
    return own.find((piece) => !shownInScene.has(piece.id)) ?? own[0] ?? [];
  }).slice(0, 4);
  if (!shelf?.length) return null;
  return (
    <section className="shelf" aria-labelledby="shelf">
      <div className="shelf-head">
        <h2 id="shelf">{t('على الرفّ الآن', 'On the shelf now')}</h2>
        <nav className="kinds" aria-label={t('التصنيفات', 'Categories')}>{categories?.map((one) => <Link key={one.id} to={`/shop?category=${one.id}`}>{nameOf(one, lang)} <small>{one.products_count}</small></Link>)}</nav>
      </div>
      <ul className="grid">{shelf.map((piece) => <li key={piece.id}><PieceCard piece={piece} /></li>)}</ul>
      <Link className="outline" to="/shop">{t(`اعرض كل المتجر: ${counted(pieces!.length, lang, PIECES, ['product', 'products'])}`, `See the whole shop: ${pieces!.length} products`)}</Link>
    </section>
  );
}

/** Ratings of the shop itself. Products are rated on their own pages. */
function Said() {
  const { t } = useLang();
  const { data: said } = useLoad('said', shop.storeReviews);
  if (!said?.some((one) => one.text?.trim())) return null;
  return (
    <section className="said" aria-labelledby="said">
      <div className="said-head">
        <h2 id="said">{t('آراء عملائنا', 'What our customers say')}</h2>
        <p>{t('عن خدمتنا: التواصل والتغليف والتوصيل.', 'About our service: contact, packing and delivery.')}</p>
      </div>
      <ReviewSheets reviews={said} />
    </section>
  );
}

function Closing() {
  const { t } = useLang();
  return (
    <section className="closing">
      <img src="/mirror/mirror-whole.webp" alt="" width={640} height={885} loading="lazy" />
      <div>
        <h2>{t('أعجبتك المرآة نفسها؟', 'Do you like the mirror itself?')}</h2>
        <p>{t('ليست بين منتجات المتجر الآن. صِف لنا المنتج الذي في بالك، وأرسل صورة له، ونتفق معك على السعر.', 'It is not among the products now. Describe what you have in mind, send a photo of it, and we agree on the price with you.')}</p>
        <Link className="solid" to="/custom">{t('طلب مخصص', 'Custom order')}</Link>
      </div>
    </section>
  );
}

import { Star } from 'lucide-react';
import { useEffect } from 'react';
import { Link } from 'react-router';
import { api, shop, type Review } from '../lib/api';
import { counted, PIECES } from '../lib/count';
import { nameOf, useLang } from '../lib/lang';
import { useLoad } from '../lib/load';
import { Hero } from '../mirror/Hero';
import { Film } from '../parts/Film';
import { PieceCard } from '../parts/PieceCard';
import { Board } from '../pieces/Board';
import { Clutch } from '../pieces/Clutch';
import { Tray } from '../pieces/Tray';

const SHOWN = [4, 3, 6]; // the pieces with a demonstration of their own

export function Home() {
  const { t } = useLang();
  const { data: pieces } = useLoad('pieces', shop.all);
  // The way through the glass must not wait for the code of the next page.
  useEffect(() => { const early = setTimeout(() => void import('./PiecePage'), 1800); return () => clearTimeout(early); }, []);
  const [clutch, tray, board] = SHOWN.map((id) => pieces?.find((piece) => piece.id === id));
  return (
    <>
      <Hero />
      {clutch && <Clutch piece={clutch} />}
      <Shelf />
      {tray && <Tray piece={tray} />}
      {board && (
        <>
          <Board piece={board} />
          <section className="film-band">
            <Film label={t('كاميرا تمرّ فوق رقعة الصدف، فيلمع مربع بعد آخر', 'A camera passes over the shell board, and one square after another lights up')} />
            <p>{t('الصدف لا يلمع كله معاً. حين تمرّ فوقه، تضيء كل قطعة وحدها.', 'Shell never shines all at once. As you pass over it, each piece lights up on its own.')}</p>
          </section>
        </>
      )}
      <Closing />
    </>
  );
}

function Shelf() {
  const { t, lang } = useLang();
  const { data: pieces } = useLoad('pieces', shop.all);
  const { data: categories } = useLoad('categories', shop.categories);
  const shelf = categories?.flatMap((one) => pieces?.filter((piece) => piece.category?.id === one.id && !SHOWN.includes(piece.id)).slice(0, 1) ?? []).slice(0, 4);
  if (!shelf?.length) return null;
  return (
    <section className="shelf" aria-labelledby="shelf">
      <div className="shelf-head">
        <h2 id="shelf">{t('على الرفّ الآن', 'On the shelf now')}</h2>
        <nav className="kinds" aria-label={t('التصنيفات', 'Categories')}>{categories?.map((one) => <Link key={one.id} to={`/shop?category=${one.id}`}>{nameOf(one, lang)} <small>{one.products_count}</small></Link>)}</nav>
      </div>
      <ul className="grid four">{shelf.map((piece) => <li key={piece.id}><PieceCard piece={piece} /></li>)}</ul>
      <Link className="outline" to="/shop">{t(`اعرض كل المتجر: ${counted(pieces!.length, lang, PIECES, ['product', 'products'])}`, `See the whole shop: ${pieces!.length} products`)}</Link>
    </section>
  );
}

function Closing() {
  const { t } = useLang();
  const { data: said } = useLoad('said', () => api<{ data: { reviews: Review[] } }>('/customers/store-feedback/highlights').then((answer) => answer.data.reviews));
  return (
    <section className="closing">
      <div className="closing-mirror">
        <img src="/mirror/mirror-whole.webp" alt="" width={640} height={885} loading="lazy" />
        <div>
          <h2>{t('أعجبتك المرآة نفسها؟', 'Do you like the mirror itself?')}</h2>
          <p>{t('ليست بين منتجات المتجر الآن. صِف لنا القطعة التي في بالك، وأرسل صورة لها، ونتفق معك على السعر.', 'It is not among the products now. Describe the piece you have in mind, send a photo of it, and we agree on the price with you.')}</p>
          <Link className="solid" to="/custom">{t('اطلب قطعة لك', 'Ask for your own')}</Link>
        </div>
      </div>
      {said && said.length > 0 && (
        <div className="said">
          <h2>{t('آراء عملائنا', 'What our customers say')}</h2>
          <ul>
            {said.slice(0, 3).map((one) => (
              <li key={one.author + one.submitted_at}>
                <p dir="auto">{one.text}</p>
                <p className="fine"><bdi>{one.author}</bdi> <span className="review-stars" role="img" aria-label={t(`${one.rating} من 5`, `${one.rating} out of 5`)}>{Array.from({ length: 5 }, (_, i) => <Star key={i} aria-hidden data-on={i < one.rating || undefined} />)}</span></p>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

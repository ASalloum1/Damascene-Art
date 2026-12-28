import { RotateCcw, Search, SlidersHorizontal, Star, X } from 'lucide-react';
import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { countWords } from '@shared/countWords.mjs';
import { shop, type Piece } from '../lib/api';
import { amountTyped, useAddressField } from '../lib/field';
import { nameOf, useLang } from '../lib/lang';
import { useLoad } from '../lib/load';
import { usePageSurface, useSurface } from '../lib/surface';
import { useTitle } from '../lib/title';
import { KindMenu } from '../parts/KindMenu';
import { PieceItem } from '../parts/PieceCard';

const SORTS = [
  { id: 'newest', ar: 'الأحدث', en: 'Newest' },
  { id: 'price-asc', ar: 'الأقل سعراً', en: 'Lowest price' },
  { id: 'price-desc', ar: 'الأعلى سعراً', en: 'Highest price' },
  { id: 'rating', ar: 'الأعلى تقييماً', en: 'Best rated' },
];
const order: Record<string, (a: Piece, b: Piece) => number> = {
  newest: (a, b) => Date.parse(b.created_at) - Date.parse(a.created_at) || b.id - a.id,
  'price-asc': (a, b) => a.price - b.price || a.id - b.id, 'price-desc': (a, b) => b.price - a.price || a.id - b.id, rating: (a, b) => (b.rate ?? 0) - (a.rate ?? 0) || a.id - b.id,
};
const RATINGS = [0, 4, 3];
/** A sold-out product has no price, so its section has no price order either (#375). */
const sortsOf = (away: boolean) => (away ? SORTS.filter(({ id }) => !id.startsWith('price')) : SORTS);
const sortOf = (asked: string | null, away: boolean) => sortsOf(away).find(({ id }) => id === asked)?.id ?? 'newest';
const ratingOf = (asked: string | null) => RATINGS.find((one) => String(one) === asked) ?? 0;
// Links to the shop as it was before: branches are not shown to customers (ADR 0041), and the rest was replaced.
const RETIRED = ['store', 'store_id', 'in_stock', 'variant', 'page'];

function withEnglish(found: Piece[], all: Piece[], words: string) {
  const wanted = words.toLowerCase(), has = new Set(found.map((piece) => piece.id));
  return [...found, ...all.filter((piece) => !has.has(piece.id) && [piece.english_name, piece.category?.english_name].some((name) => name?.toLowerCase().includes(wanted)))];
}

/** From and to, as the customer types them. The empty fields show the lowest and the highest price there is. */
function PriceRange({ from, to, pieces, onChange }: { from: string; to: string; pieces: Piece[]; onChange: (changes: Record<string, string | null>) => void }) {
  const { t } = useLang();
  const [low, setLow] = useAddressField(from, (value) => onChange({ min_price: value || null }), 450);
  const [high, setHigh] = useAddressField(to, (value) => onChange({ max_price: value || null }), 450);
  const prices = pieces.map((piece) => piece.price);
  const crossed = Boolean(low && high) && Number(high) < Number(low);
  const field = (value: string, change: (value: string) => void, hint: number) => (
    <span className="amount" dir="ltr">$<input type="text" inputMode="decimal" autoComplete="off" value={value} placeholder={prices.length ? String(hint) : ''} aria-describedby={crossed ? 'crossed' : undefined} onChange={(event) => change(amountTyped(event.target.value))} /></span>
  );
  return (
    <fieldset className="price-range"><legend>{t('السعر', 'Price')}</legend>
      <label>{t('من', 'From')} {field(low, setLow, Math.floor(Math.min(...prices)))}</label>
      <label>{t('إلى', 'To')} {field(high, setHigh, Math.ceil(Math.max(...prices)))}</label>
      <p id="crossed" role="status">{crossed ? t('السعر الثاني أقل من الأول.', 'The second price is lower than the first.') : ''}</p>
    </fieldset>
  );
}

export function Shop() {
  const { t, lang } = useLang();
  const [query, setQuery] = useSearchParams();
  const category = Number(query.get('category')) || null, from = query.get('min_price') ?? '', to = query.get('max_price') ?? '', away = query.get('sold_out') === '1', words = query.get('q') ?? '';
  const sort = sortOf(query.get('sort'), away), rating = ratingOf(query.get('min_rating'));
  const { data: onSale } = useLoad('categories', shop.categories), { data: soldOut } = useLoad(away ? 'sold-out-categories' : null, shop.soldOutCategories);
  const categories = away ? soldOut : onSale;
  const everything = useLoad(away ? 'sold-out' : 'pieces', away ? shop.soldOut : shop.all);
  const [tools, setTools] = useState(Boolean(from || to || rating) || sort !== 'newest');
  const asked = useDeferredValue(words.trim());
  const found = useLoad(asked && !away ? `find:${asked}` : null, () => shop.find(asked));
  const field = useRef<HTMLInputElement>(null), toggle = useRef<HTMLButtonElement>(null);
  const [cleared, setCleared] = useState(0);

  // The address itself is the truth: a search that arrives a moment later must not undo a filter chosen meanwhile.
  const changed = (changes: Record<string, string | null>) => {
    const next = new URLSearchParams(location.search);
    for (const key of ['find', ...RETIRED]) next.delete(key);
    for (const [key, value] of Object.entries(changes)) if (value) next.set(key, value); else next.delete(key);
    return next;
  };
  const set = (changes: Record<string, string | null>) => setQuery(changed(changes), { replace: true, preventScrollReset: true });

  const old = RETIRED.some((key) => query.has(key));
  useEffect(() => { if (old) setQuery((now) => { for (const key of RETIRED) now.delete(key); return now; }, { replace: true, preventScrollReset: true }); }, [old, setQuery]);

  const [typed, setTyped] = useAddressField(words, (value) => set({ q: value || null }), 280);
  // The order and the products that are not available stay (#336, ADR 0056). What was typed a moment ago, and is not in the address yet, leaves too.
  const clear = () => { setTyped(''); setCleared((times) => times + 1); set({ category: null, min_rating: null, min_price: null, max_price: null, q: null }); };
  const wantsField = query.get('find') === '1';
  useEffect(() => { if (wantsField) field.current?.focus(); }, [wantsField]);

  // The server finds Arabic names. English names are in the list that is already here.
  const base = asked && !away ? { ...found, data: found.data && withEnglish(found.data, everything.data ?? [], asked) } : everything;
  const inKind = useMemo(() => (base.data ?? []).filter((piece) => (!category || piece.category?.id === category) && (piece.rate ?? 0) >= rating), [base.data, category, rating]);
  const least = Number(from) || 0, most = to && Number(to) >= least ? Number(to) : Infinity;
  const shown = useMemo(() => {
    const list = away ? inKind : inKind.filter((piece) => piece.price >= least && piece.price <= most);
    return [...list].sort(order[sort]);
  }, [inKind, away, least, most, sort]);
  // It still filters when the list does not have it: nothing of it is sold out, or customers cannot see it at all (ADR 0041).
  const chosen = category ? [...(categories ?? []), ...(onSale ?? [])].find((one) => one.id === category) : undefined;
  const kind = chosen ? nameOf(chosen, lang) : category && categories && onSale ? t('تصنيف غير متاح', 'Unavailable category') : null;
  const surface = useSurface(category ? shown[0]?.images[0] : undefined);
  usePageSurface(surface);
  const title = away ? t('غير متوفرة حالياً', 'Not available right now') : kind ?? t('المتجر', 'The shop');
  const narrowed = Boolean(category || rating || (!away && (from || to || words)));
  useTitle(title);

  return (
    <div className="shop">
      <header className="shop-head">
        <h1>{title}</h1>
        <p aria-live="polite">{base.data ? shown.length === 0 ? '' : `${countWords('product', shown.length, lang)}${away ? t('. يمكنك طلب مثلها كطلب مخصص.', '. You can ask for one like it as a custom order.') : ''}` : t('تصل المنتجات…', 'The products are on their way…')}</p>
      </header>

      <div className="shop-tools">
        <div className="shop-find">
          {!away && (
            <label className="find"><Search aria-hidden /><span className="sr">{t('ابحث باسم المنتج', 'Search by product name')}</span>
              <input ref={field} type="search" dir={typed ? 'auto' : undefined} enterKeyHint="search" value={typed} onChange={(event) => setTyped(event.target.value)} placeholder={t('ابحث باسم المنتج…', 'Search by product name…')} />
              {typed && <button onClick={() => { setTyped(''); field.current?.focus(); }} aria-label={t('امسح البحث', 'Clear the search')}><X aria-hidden /></button>}
            </label>
          )}
          <KindMenu categories={categories ?? []} total={everything.data?.length} chosen={category} name={kind} to={(id) => ({ pathname: '/shop', search: changed({ category: id ? String(id) : null }).toString() })} />
          <button ref={toggle} className="quiet" aria-expanded={tools} aria-controls="narrow" onClick={() => setTools((open) => !open)}><SlidersHorizontal aria-hidden /> {t('تصفية وترتيب', 'Filter and order')}</button>
          <Link className="quiet" to={{ pathname: '/shop', search: changed({ sold_out: away ? null : '1', min_price: null, max_price: null, q: null }).toString() }}>{away ? t('المنتجات المتوفرة', 'Available products') : t('منتجات غير متوفرة حالياً', 'Products currently unavailable')}</Link>
        </div>
        {tools && (
          <div className="narrow" id="narrow">
            {!away && <PriceRange key={cleared} from={from} to={to} pieces={inKind} onChange={set} />}
            <fieldset><legend>{t('التقييم', 'Rating')}</legend>
              {RATINGS.map((one) => <button key={one} aria-pressed={rating === one} onClick={() => set({ min_rating: one ? String(one) : null })}>{one ? <><Star aria-hidden /> {t(`${one} فأكثر`, `${one} & up`)}</> : t('كل التقييمات', 'All ratings')}</button>)}
            </fieldset>
            <fieldset><legend>{t('الترتيب', 'Order')}</legend>
              {sortsOf(away).map((one) => <button key={one.id} aria-pressed={sort === one.id} onClick={() => set({ sort: one.id === 'newest' ? null : one.id })}>{t(one.ar, one.en)}</button>)}
            </fieldset>
            {/* It leaves with the last filter, so the focus goes to the button of the panel. After a press with a finger or the mouse the page does not move for that. */}
            {narrowed && <button type="button" className="link narrow-clear" onClick={(event) => { clear(); toggle.current?.focus({ preventScroll: event.detail > 0 }); }}><RotateCcw aria-hidden /> {t('مسح التصفية', 'Clear filters')}</button>}
          </div>
        )}
      </div>

      {base.failed && !base.data ? <p className="notice" role="alert">{t('لم تصل المنتجات من الخادم.', 'The products did not arrive from the server.')} <button className="link" onClick={base.retry}>{t('حاول مجدداً', 'Try again')}</button></p>
        : base.data && !shown.length ? (
          <div className="notice">
            <p>{away && !narrowed ? t('كل منتجات المتجر متوفرة الآن.', 'Every product in the shop is available now.') : words && !away ? t(`لا يوجد منتج باسم «${words}» هنا.`, `No product called “${words}” here.`) : t('لا توجد منتجات بهذا الاختيار.', 'No products match this choice.')}</p>
            {narrowed && <button className="solid" onClick={clear}>{t('اعرض كل المنتجات', 'Show all products')}</button>}
          </div>
        ) : <ul className="grid">{shown.map((piece, i) => <PieceItem key={piece.id} piece={piece} eager={i < 4} />)}{!base.data && Array.from({ length: 8 }, (_, i) => <li key={i} className="card-wait" aria-hidden="true" />)}</ul>}
    </div>
  );
}

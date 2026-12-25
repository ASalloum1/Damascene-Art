import { Search, SlidersHorizontal, X } from 'lucide-react';
import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router';
import { shop, type Piece } from '../lib/api';
import { counted, PIECES } from '../lib/count';
import { amountTyped, useAddressField } from '../lib/field';
import { nameOf, useLang } from '../lib/lang';
import { useLoad } from '../lib/load';
import { usePageSurface, useSurface } from '../lib/surface';
import { useTitle } from '../lib/title';
import { PieceCard } from '../parts/PieceCard';

const SORTS = [
  { id: 'shop', ar: 'ترتيب المتجر', en: 'Shop order' },
  { id: 'cheap', ar: 'الأقل سعراً', en: 'Lowest price' },
  { id: 'dear', ar: 'الأعلى سعراً', en: 'Highest price' },
  { id: 'rated', ar: 'الأعلى تقييماً', en: 'Best rated' },
];
const order: Record<string, (a: Piece, b: Piece) => number> = {
  cheap: (a, b) => a.price - b.price, dear: (a, b) => b.price - a.price, rated: (a, b) => (b.rate ?? 0) - (a.rate ?? 0),
};

function withEnglish(found: Piece[], all: Piece[], words: string) {
  const wanted = words.toLowerCase(), has = new Set(found.map((piece) => piece.id));
  return [...found, ...all.filter((piece) => !has.has(piece.id) && [piece.english_name, piece.category?.english_name].some((name) => name?.toLowerCase().includes(wanted)))];
}

/** From and to, as the customer types them. The empty fields show the lowest and the highest price there is. */
function PriceRange({ from, to, pieces, onChange }: { from: string; to: string; pieces: Piece[]; onChange: (changes: Record<string, string | null>) => void }) {
  const { t } = useLang();
  const [low, setLow] = useAddressField(from, (value) => onChange({ from: value || null }), 450);
  const [high, setHigh] = useAddressField(to, (value) => onChange({ to: value || null }), 450);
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
  const category = Number(query.get('category')) || null, from = query.get('from') ?? '', to = query.get('to') ?? '', sort = query.get('sort') ?? 'shop', away = query.get('sold-out') === '1', words = query.get('q') ?? '';
  const { data: categories } = useLoad('categories', shop.categories);
  const everything = useLoad(away ? 'sold-out' : 'pieces', away ? shop.soldOut : shop.all);
  const [tools, setTools] = useState(Boolean(from || to) || sort !== 'shop');
  const asked = useDeferredValue(words.trim());
  const found = useLoad(asked && !away ? `find:${asked}` : null, () => shop.find(asked));
  const field = useRef<HTMLInputElement>(null);

  // The address itself is the truth: a search that arrives a moment later must not undo a filter chosen meanwhile.
  const set = (changes: Record<string, string | null>) => {
    const next = new URLSearchParams(location.search);
    next.delete('find');
    for (const [key, value] of Object.entries(changes)) if (value) next.set(key, value); else next.delete(key);
    setQuery(next, { replace: true, preventScrollReset: true });
  };

  const [typed, setTyped] = useAddressField(words, (value) => set({ q: value || null }), 280);
  const wantsField = query.get('find') === '1';
  useEffect(() => { if (wantsField) field.current?.focus(); }, [wantsField]);

  // The server finds Arabic names. English names are in the list that is already here.
  const base = asked && !away ? { ...found, data: found.data && withEnglish(found.data, everything.data ?? [], asked) } : everything;
  const inKind = useMemo(() => (base.data ?? []).filter((piece) => !category || piece.category?.id === category), [base.data, category]);
  const least = Number(from) || 0, most = to && Number(to) >= least ? Number(to) : Infinity;
  const shown = useMemo(() => {
    const list = away ? inKind : inKind.filter((piece) => piece.price >= least && piece.price <= most);
    return order[sort] ? [...list].sort(order[sort]) : list;
  }, [inKind, away, least, most, sort]);
  const chosen = categories?.find((one) => one.id === category);
  const surface = useSurface(category ? shown[0]?.images[0] : undefined);
  usePageSurface(surface);
  const title = away ? t('غير متوفرة حالياً', 'Not available right now') : chosen ? nameOf(chosen, lang) : t('المتجر', 'The shop');
  const narrowed = Boolean(category || from || to || words);
  useTitle(title);

  return (
    <div className="shop">
      <header className="shop-head">
        <h1>{title}</h1>
        <p aria-live="polite">{base.data ? shown.length === 0 ? '' : (away && shown.length ? t(`${counted(shown.length, lang, PIECES, ['product', 'products'])}. يمكنك طلب مثلها كطلب مخصص.`, `${counted(shown.length, lang, PIECES, ['product', 'products'])}. You can ask for one like it as a custom order.`) : counted(shown.length, lang, PIECES, ['product', 'products'])) : t('تصل المنتجات…', 'The products are on their way…')}</p>
      </header>

      {!away && (
        <div className="shop-tools">
          <nav className="kinds" aria-label={t('التصنيفات', 'Categories')}>
            <button aria-pressed={!category} onClick={() => set({ category: null })}>{t('الكل', 'All')}</button>
            {categories?.map((one) => <button key={one.id} aria-pressed={category === one.id} onClick={() => set({ category: String(one.id) })}>{nameOf(one, lang)} <small>{one.products_count}</small></button>)}
          </nav>
          <div className="shop-find">
            <label className="find"><Search aria-hidden /><span className="sr">{t('ابحث باسم المنتج', 'Search by product name')}</span>
              <input ref={field} type="search" dir={typed ? 'auto' : undefined} enterKeyHint="search" value={typed} onChange={(event) => setTyped(event.target.value)} placeholder={t('ابحث باسم المنتج…', 'Search by product name…')} />
              {typed && <button onClick={() => { setTyped(''); field.current?.focus(); }} aria-label={t('امسح البحث', 'Clear the search')}><X aria-hidden /></button>}
            </label>
            <button className="quiet" aria-expanded={tools} aria-controls="narrow" onClick={() => setTools((open) => !open)}><SlidersHorizontal aria-hidden /> {t('السعر والترتيب', 'Price and order')}</button>
          </div>
          {tools && (
            <div className="narrow" id="narrow">
              <PriceRange from={from} to={to} pieces={inKind} onChange={set} />
              <fieldset><legend>{t('الترتيب', 'Order')}</legend>
                {SORTS.map((one) => <button key={one.id} aria-pressed={sort === one.id} onClick={() => set({ sort: one.id === 'shop' ? null : one.id })}>{t(one.ar, one.en)}</button>)}
              </fieldset>
            </div>
          )}
        </div>
      )}

      {base.failed && !base.data ? <p className="notice" role="alert">{t('لم تصل المنتجات من الخادم.', 'The products did not arrive from the server.')} <button className="link" onClick={base.retry}>{t('حاول مجدداً', 'Try again')}</button></p>
        : base.data && !shown.length ? (
          <div className="notice">
            <p>{words ? t(`لا يوجد منتج باسم «${words}» هنا.`, `No product called “${words}” here.`) : t('لا توجد منتجات بهذا الاختيار.', 'No products match this choice.')}</p>
            {narrowed && <button className="solid" onClick={() => set({ category: null, from: null, to: null, q: null })}>{t('اعرض كل المنتجات', 'Show all products')}</button>}
          </div>
        ) : <ul className="grid">{shown.map((piece, i) => <li key={piece.id}><PieceCard piece={piece} eager={i < 4} /></li>)}{!base.data && Array.from({ length: 8 }, (_, i) => <li key={i} className="card-wait" aria-hidden="true" />)}</ul>}
    </div>
  );
}

import { Search, SlidersHorizontal, X } from 'lucide-react';
import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router';
import { shop, type Piece } from '../lib/api';
import { counted, PIECES } from '../lib/count';
import { nameOf, useLang } from '../lib/lang';
import { useLoad } from '../lib/load';
import { usePageSurface, useSurface } from '../lib/surface';
import { useTitle } from '../lib/title';
import { PieceCard } from '../parts/PieceCard';

const BUDGETS = [
  { id: 'under-100', from: 0, to: 100, ar: 'حتى $100', en: 'Up to $100' },
  { id: '100-200', from: 100, to: 200, ar: 'من $100 إلى $200', en: '$100 to $200' },
  { id: 'over-200', from: 200, to: Infinity, ar: 'فوق $200', en: 'Over $200' },
];
const SORTS = [
  { id: 'shop', ar: 'ترتيب المتجر', en: 'Shop order' },
  { id: 'cheap', ar: 'الأقل سعراً', en: 'Lowest price' },
  { id: 'dear', ar: 'الأعلى سعراً', en: 'Highest price' },
  { id: 'rated', ar: 'الأعلى تقييماً', en: 'Best rated' },
];
const order: Record<string, (a: Piece, b: Piece) => number> = {
  cheap: (a, b) => a.price - b.price, dear: (a, b) => b.price - a.price, rated: (a, b) => (b.rate ?? 0) - (a.rate ?? 0),
};

export function Shop() {
  const { t, lang } = useLang();
  const [query, setQuery] = useSearchParams();
  const category = Number(query.get('category')) || null, budget = BUDGETS.find((one) => one.id === query.get('budget')), sort = query.get('sort') ?? 'shop', away = query.get('sold-out') === '1', words = query.get('q') ?? '';
  const { data: categories } = useLoad('categories', shop.categories);
  const everything = useLoad(away ? 'sold-out' : 'pieces', away ? shop.soldOut : shop.all);
  const [typed, setTyped] = useState(words);
  const [tools, setTools] = useState(Boolean(budget) || sort !== 'shop');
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

  const wantsField = query.get('find') === '1';
  useEffect(() => { if (wantsField) field.current?.focus(); }, [wantsField]);
  // The address follows the typing a moment later, so Back returns to the same results.
  useEffect(() => {
    if (typed.trim() === words) return;
    const wait = setTimeout(() => set({ q: typed.trim() || null }), 280);
    return () => clearTimeout(wait);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [typed]);

  const base = asked && !away ? found : everything;
  const shown = useMemo(() => {
    const list = (base.data ?? []).filter((piece) => (!category || piece.category?.id === category) && (!budget || (piece.price >= budget.from && piece.price < budget.to)));
    return order[sort] ? [...list].sort(order[sort]) : list;
  }, [base.data, category, budget, sort]);
  const chosen = categories?.find((one) => one.id === category);
  const surface = useSurface(category ? shown[0]?.images[0] : undefined);
  usePageSurface(surface);
  const title = away ? t('غير متوفرة حالياً', 'Not available right now') : chosen ? nameOf(chosen, lang) : t('المتجر', 'The shop');
  const narrowed = Boolean(category || budget || words);
  useTitle(title);

  return (
    <div className="shop">
      <header className="shop-head">
        <h1>{title}</h1>
        <p aria-live="polite">{base.data ? (away && shown.length ? t(`${counted(shown.length, lang, PIECES, ['product', 'products'])}. يمكنك طلب مثلها كقطعة على طلبك.`, `${counted(shown.length, lang, PIECES, ['product', 'products'])}. You can ask for one like it, made for you.`) : counted(shown.length, lang, PIECES, ['product', 'products'])) : t('تصل المنتجات…', 'The products are on their way…')}</p>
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
              <fieldset><legend>{t('السعر', 'Price')}</legend>
                {BUDGETS.map((one) => <button key={one.id} aria-pressed={budget?.id === one.id} onClick={() => set({ budget: budget?.id === one.id ? null : one.id })}>{t(one.ar, one.en)}</button>)}
              </fieldset>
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
            {narrowed && <button className="solid" onClick={() => { setTyped(''); set({ category: null, budget: null, q: null }); }}>{t('اعرض كل المنتجات', 'Show all products')}</button>}
          </div>
        ) : <ul className="grid">{shown.map((piece, i) => <li key={piece.id}><PieceCard piece={piece} eager={i < 3} /></li>)}{!base.data && Array.from({ length: 6 }, (_, i) => <li key={i} className="card-wait" aria-hidden="true" />)}</ul>}
    </div>
  );
}

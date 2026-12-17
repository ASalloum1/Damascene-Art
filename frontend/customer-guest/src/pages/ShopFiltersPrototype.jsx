import { useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, LayoutGrid, Search, Star } from 'lucide-react';
import styles from './ShopPage.module.css';

function CategoryList({ categories, categoryId, updateFilters, english }) {
  const [query, setQuery] = useState('');
  const matching = categories.filter(({ name }) => name.toLowerCase().includes(query.trim().toLowerCase()));
  const search = english ? 'Find a category' : 'ابحث عن تصنيف';
  return (
    <fieldset className={styles.filterSection}>
      <legend className={styles.filterLabel}>{english ? 'Category' : 'التصنيف'}</legend>
      <label className={styles.find}>
        <Search size={16} aria-hidden="true" />
        <input type="search" dir="auto" placeholder={search} aria-label={search} value={query}
          onChange={(event) => setQuery(event.target.value)} />
      </label>
      <div className={styles.categories}>
        {[{ id: '', name: english ? 'All categories' : 'كل التصنيفات' }, ...matching].map(({ id, name }) => (
          <label key={id} className={styles.choiceRow}>
            <input type="radio" name="sidebar-category" checked={categoryId === String(id)}
              onChange={() => { updateFilters({ categoryId: String(id) }); setQuery(''); }} />
            <bdi>{name}</bdi>
          </label>
        ))}
        {!matching.length && <span role="status">{english ? 'No matching categories' : 'لا توجد تصنيفات مطابقة'}</span>}
      </div>
    </fieldset>
  );
}

export function ShopFilters({ mode, english, filters, stores, categories, selectStore, updateFilters }) {
  const sidebar = mode === 'sidebar';
  const ratings = [
    { value: 0, label: english ? 'All ratings' : 'كل التقييمات' },
    { value: 4, label: english ? '4 stars & up' : '4 فأكثر' },
    { value: 3, label: english ? '3 stars & up' : '3 فأكثر' },
  ];
  return (
    <div className={styles.filters} data-mode={mode}>
      <label className={styles.filterSection}>
        <span className={styles.filterLabel}>{english ? 'Branch' : 'الفرع'}</span>
        <select className={styles.sortSelect} value={filters.storeId} onChange={(event) => selectStore(event.target.value)}>
          <option value="">{english ? 'All branches' : 'كل الفروع'}</option>
          {stores.map(({ id, name }) => <option dir="auto" key={id} value={id}>{name}</option>)}
        </select>
      </label>
      {sidebar ? (
        <CategoryList {...{ categories, english, updateFilters }} categoryId={filters.categoryId} />
      ) : (
        <label className={styles.filterSection}>
          <span className={styles.filterLabel}>{english ? 'Category' : 'التصنيف'}</span>
          <select className={styles.sortSelect} value={filters.categoryId}
            onChange={(event) => updateFilters({ categoryId: event.target.value })}>
            <option value="">{english ? 'All categories' : 'كل التصنيفات'}</option>
            {categories.map(({ id, name }) => <option dir="auto" key={id} value={id}>{name}</option>)}
          </select>
        </label>
      )}
      <fieldset className={styles.filterSection}>
        <legend className={styles.filterLabel}>{english ? 'Price range ($)' : 'نطاق السعر ($)'}</legend>
        <div className={styles.priceRow}>
          <input className={styles.priceInput} type="number" inputMode="decimal" min="0" dir="ltr"
            aria-label={english ? 'Minimum price' : 'أدنى سعر'} placeholder={english ? 'From' : 'من'}
            value={filters.minPrice} onChange={(event) => updateFilters({ minPrice: event.target.value })} />
          <span className={styles.priceSep} aria-hidden="true">–</span>
          <input className={styles.priceInput} type="number" inputMode="decimal" min="0" dir="ltr"
            aria-label={english ? 'Maximum price' : 'أعلى سعر'} placeholder={english ? 'To' : 'إلى'}
            value={filters.maxPrice} onChange={(event) => updateFilters({ maxPrice: event.target.value })} />
        </div>
      </fieldset>
      {mode === 'bar' ? (
        <label className={styles.filterSection}>
          <span className={styles.filterLabel}>{english ? 'Rating' : 'التقييم'}</span>
          <select className={styles.sortSelect} value={filters.minRating}
            onChange={(event) => updateFilters({ minRating: Number(event.target.value) })}>
            {ratings.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
      ) : (
        <fieldset className={styles.filterSection}>
          <legend className={styles.filterLabel}>{english ? 'Rating' : 'التقييم'}</legend>
          <div className={styles.ratingChoices}>
            {ratings.map(({ value, label }) => (
              <label key={value} className={styles.choiceRow}>
                <input type="radio" name={mode + '-rating'} checked={filters.minRating === value}
                  onChange={() => updateFilters({ minRating: value })} />
                {value > 0 && <Star size={12} fill="var(--color-gold)" stroke="var(--color-gold)" aria-hidden="true" />}
                {label}
              </label>
            ))}
          </div>
        </fieldset>
      )}
      <label className={styles.choiceRow}>
        <input type="checkbox" checked={filters.inStockOnly}
          onChange={(event) => updateFilters({ inStockOnly: event.target.checked })} />
        {english ? 'In stock only' : 'المتوفر فقط'}
      </label>
    </div>
  );
}

export function CategoryRail({ catalog, categories, filters, updateFilters, english }) {
  const rail = useRef(null);
  const Prev = english ? ChevronLeft : ChevronRight;
  const Next = english ? ChevronRight : ChevronLeft;
  const images = new Map();
  for (const product of catalog) {
    if (product.image && !images.has(product.categoryId)) images.set(product.categoryId, product.image);
  }
  // The photo strip features uploaded product photos. Every category stays in the filter.
  const photographed = categories.filter(({ id }) => images.get(id)?.includes('/product-images/'));
  const railCategories = photographed.length ? photographed : categories;
  const move = (delta) => rail.current.scrollBy({ left: (english ? delta : -delta) * rail.current.clientWidth * 0.75 });
  return (
    <nav className={styles.rail} data-shop-navigation="" aria-label={english ? 'Categories' : 'التصنيفات'}>
      <button className={styles.pageBtn} type="button" onClick={() => move(-1)}
        aria-label={english ? 'Previous categories' : 'التصنيفات السابقة'}><Prev size={16} /></button>
      <div className={styles.track} ref={rail}>
        {[{ id: '', name: english ? 'All' : 'الكل' }, ...railCategories].map(({ id, name }) => (
          <button key={id} type="button" title={name} aria-pressed={filters.categoryId === String(id)}
            onClick={() => updateFilters({ categoryId: String(id) })}>
            <span className={styles.preview}>
              {images.has(id) ? <img src={images.get(id)} alt="" loading="lazy" /> : <LayoutGrid size={18} />}
            </span>
            <bdi>{name}</bdi>
          </button>
        ))}
      </div>
      <button className={styles.pageBtn} type="button" onClick={() => move(1)}
        aria-label={english ? 'Next categories' : 'التصنيفات التالية'}><Next size={16} /></button>
    </nav>
  );
}

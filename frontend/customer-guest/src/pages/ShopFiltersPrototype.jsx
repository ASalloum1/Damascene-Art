import { useEffect, useRef, useState } from 'react';
import { ChevronDown, Search, Star } from 'lucide-react';
import styles from './ShopPage.module.css';

function CategoryList({ categories, categoryId, onSelect, english, mode, compact }) {
  const [query, setQuery] = useState('');
  const list = useRef(null);
  useEffect(() => {
    const node = list.current;
    const selected = node.querySelector('input:checked')?.parentElement;
    if (!selected || query) {
      node.scrollTop = 0;
      return;
    }
    const offset = selected.getBoundingClientRect().top - node.getBoundingClientRect().top;
    if (offset < 0 || offset + selected.offsetHeight > node.clientHeight) {
      node.scrollTop += offset - (node.clientHeight - selected.offsetHeight) / 2;
    }
  }, [categoryId, categories, query]);

  const matching = categories.filter(({ name }) => name.toLowerCase().includes(query.trim().toLowerCase()));
  const search = english ? 'Find a category' : 'ابحث عن تصنيف';
  return (
    <fieldset className={styles.filterSection}>
      <legend className={compact ? styles.hiddenLabel : styles.filterLabel}>{english ? 'Category' : 'التصنيف'}</legend>
      <label className={styles.find}>
        <Search size={16} aria-hidden="true" />
        <input type="search" dir="auto" placeholder={search} aria-label={search} value={query}
          onChange={(event) => setQuery(event.target.value)} />
      </label>
      <div ref={list} className={styles.categories}>
        {[{ id: '', name: english ? 'All categories' : 'كل التصنيفات' }, ...matching].map(({ id, name }) => (
          <label key={id} className={styles.choiceRow}>
            <input type="radio" name={mode + '-category'} checked={categoryId === String(id)}
              onChange={() => { setQuery(''); onSelect(String(id)); }} />
            <bdi>{name}</bdi>
          </label>
        ))}
        {!matching.length && <span role="status">{english ? 'No matching categories' : 'لا توجد تصنيفات مطابقة'}</span>}
      </div>
    </fieldset>
  );
}

function CategoryPicker({ compact, english, categories, categoryId, mode, updateFilters }) {
  const [expanded, setExpanded] = useState(false);
  const trigger = useRef(null);
  const active = categories.find(({ id }) => String(id) === categoryId);
  const list = (
    <CategoryList {...{ categories, categoryId, english, mode, compact }} onSelect={(id) => {
      updateFilters({ categoryId: id });
      if (compact) {
        setExpanded(false);
        trigger.current.focus({ preventScroll: true });
      }
    }} />
  );
  if (!compact) return list;

  return (
    <div className={styles.picker} onKeyDown={(event) => {
      if (event.key === 'Escape' && expanded) {
        event.preventDefault();
        event.stopPropagation();
        setExpanded(false);
        trigger.current.focus();
      }
    }}>
      <span className={styles.filterLabel} id={mode + '-category-label'}>{english ? 'Category' : 'التصنيف'}</span>
      <button ref={trigger} type="button" className={styles.categoryTrigger} aria-expanded={expanded}
        aria-labelledby={mode + '-category-label ' + mode + '-selected'}
        onClick={() => setExpanded(!expanded)}>
        <bdi id={mode + '-selected'}>{active?.name ?? (english ? 'All categories' : 'كل التصنيفات')}</bdi>
        <ChevronDown size={16} aria-hidden="true" />
      </button>
      {expanded && list}
    </div>
  );
}

export function ShopFilters({ mode, english, filters, categories, updateFilters, compact }) {
  const ratings = [
    { value: 0, label: english ? 'All ratings' : 'كل التقييمات' },
    { value: 4, label: english ? '4 stars & up' : '4 فأكثر' },
    { value: 3, label: english ? '3 stars & up' : '3 فأكثر' },
  ];
  const availability = (
    <label className={compact ? styles.stockSwitch : styles.choiceRow}>
      <input type="checkbox" checked={filters.inStockOnly}
        onChange={(event) => updateFilters({ inStockOnly: event.target.checked })} />
      {english ? 'In stock only' : 'المتوفر فقط'}
    </label>
  );
  return (
    <div className={styles.filters} data-mode={mode}>
      {compact && availability}
      <CategoryPicker {...{ compact, categories, english, updateFilters, mode }} categoryId={filters.categoryId} />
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
      <fieldset className={styles.filterSection}>
        <legend className={styles.filterLabel}>{english ? 'Rating' : 'التقييم'}</legend>
        <div className={compact ? styles.segments : styles.ratingChoices}>
          {ratings.map(({ value, label }) => (
            <label key={value} className={styles.choiceRow}>
              <input type="radio" name={mode + '-rating'} aria-label={label} checked={filters.minRating === value}
                onChange={() => updateFilters({ minRating: value })} />
              {value > 0 && <Star size={12} fill="var(--color-gold)" stroke="var(--color-gold)" aria-hidden="true" />}
              {compact ? (value ? <bdi dir="ltr">{value}+</bdi> : (english ? 'All' : 'الكل')) : label}
            </label>
          ))}
        </div>
      </fieldset>
      {!compact && availability}
    </div>
  );
}

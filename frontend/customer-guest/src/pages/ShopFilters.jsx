import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, ChevronDown, PackageX, Search, Star } from 'lucide-react';
import { Button } from '../components/Button.jsx';
import { soldOutTitle } from '../utils/soldOutCopy.js';
import styles from './ShopPage.module.css';

function CategoryList({ categories, categoryId, onSelect, english, mode }) {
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
  function choose(id) {
    setQuery('');
    onSelect(String(id));
  }

  return (
    <fieldset className={styles.filterSection}>
      <legend className={styles.hiddenLabel}>{english ? 'Category' : 'التصنيف'}</legend>
      <label className={styles.find}>
        <Search size={16} aria-hidden="true" />
        <input type="search" dir="auto" placeholder={search} aria-label={search} value={query}
          onChange={(event) => setQuery(event.target.value)} />
      </label>
      <div ref={list} className={styles.categories}>
        {[{ id: '', name: english ? 'All categories' : 'كل التصنيفات' }, ...matching].map(({ id, name }) => (
          <label key={id} className={styles.choiceRow}>
            <input type="radio" name={mode + '-category'} checked={categoryId === String(id)}
              onClick={categoryId === String(id) ? () => choose(id) : undefined}
              onChange={() => choose(id)} />
            <bdi>{name}</bdi>
          </label>
        ))}
        {query.trim() && !matching.length && <span role="status">{english ? 'No matching categories' : 'لا توجد تصنيفات مطابقة'}</span>}
      </div>
    </fieldset>
  );
}

function FilterPicker(props) {
  const { id, label, value, summary, onSelect, list: List, listProps } = props;
  // A manual toggle applies only to the current selection, including on viewport changes.
  const [toggle, setToggle] = useState(null);
  const expanded = toggle?.value === value ? toggle.open : Boolean(value);
  const trigger = useRef(null);
  function select(next) {
    if (next !== value) onSelect(next);
    setToggle(null);
    if (!next) trigger.current.focus({ preventScroll: true });
  }

  return (
    <div className={styles.picker} onKeyDown={(event) => {
      // In the keyboard test, Space on the checked “All ratings” option left its picker open.
      if (event.key === ' ' && event.target.type === 'radio' && event.target.checked) {
        event.preventDefault();
        event.target.click();
      }
      if (event.key === 'Escape' && expanded) {
        event.preventDefault();
        event.stopPropagation();
        setToggle({ value, open: false });
        trigger.current.focus();
      }
    }}>
      <span className={styles.filterLabel} id={id + '-label'}>{label}</span>
      <button ref={trigger} type="button" className={styles.filterTrigger} aria-expanded={expanded}
        aria-labelledby={id + '-label ' + id + '-selected'}
        onClick={() => setToggle({ value, open: !expanded })}>
        <bdi id={id + '-selected'}>{summary}</bdi>
        <ChevronDown size={16} aria-hidden="true" />
      </button>
      {expanded && <List {...listProps} onSelect={select} />}
    </div>
  );
}

function RatingList({ mode, minRating, ratingLabel, ratings, onSelect }) {
  return (
    <fieldset className={styles.filterSection}>
      <legend className={styles.hiddenLabel}>{ratingLabel}</legend>
      <div className={styles.ratingChoices}>
        {ratings.map(({ value, label }) => (
          <label key={value} className={styles.choiceRow}>
            <input type="radio" name={mode + '-rating'} aria-label={label} checked={minRating === value}
              onClick={!value && !minRating ? () => onSelect(0) : undefined}
              onChange={() => onSelect(value)} />
            {value > 0 && <Star size={12} fill="var(--color-gold)" stroke="var(--color-gold)" aria-hidden="true" />}
            {label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

// PROTOTYPE (#375): where «منتجات غير متوفرة حالياً» sits in the filters panel.
// A: a two-row group at the top. B: a switch as the last filter. C: a button to its own section.
function AvailabilityGroup({ mode, english, soldOut, onChange }) {
  const choices = [
    { value: false, label: english ? 'Available now' : 'المنتجات المتوفرة' },
    { value: true, label: soldOutTitle(english) },
  ];
  return (
    <fieldset className={styles.filterSection}>
      <legend className={styles.filterLabel}>{english ? 'Availability' : 'التوفر'}</legend>
      <div className={styles.ratingChoices}>
        {choices.map(({ value, label }) => (
          <label key={String(value)} className={styles.choiceRow}>
            <input type="radio" name={mode + '-availability'} checked={soldOut === value} onChange={() => onChange(value)} />
            {label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function SoldOutSwitch({ english, soldOut, onChange }) {
  return (
    <label className={styles.switchRow}>
      <span>{soldOutTitle(english)}</span>
      <input type="checkbox" role="switch" className={styles.switch} checked={soldOut}
        onChange={(event) => onChange(event.target.checked)} />
    </label>
  );
}

export function SoldOutSectionButton({ english, soldOut, onChange }) {
  const Go = english ? ArrowRight : ArrowLeft;
  const Back = english ? ArrowLeft : ArrowRight;
  return soldOut ? (
    <Button variant="outline" size="sm" full className={styles.sectionButton} icon={Back} onClick={() => onChange(false)}>
      {english ? 'Available products' : 'المنتجات المتوفرة'}
    </Button>
  ) : (
    <Button variant="outline" size="sm" full className={styles.sectionButton} icon={PackageX} onClick={() => onChange(true)}>
      <span className={styles.sectionButtonLabel}>{soldOutTitle(english)}<Go size={14} aria-hidden="true" /></span>
    </Button>
  );
}

export function ShopFilters({ mode, english, filters, categories, categoryName, updateFilters, variant }) {
  const { soldOut, categoryId, minRating } = filters;
  const selectSoldOut = (value) => updateFilters({ soldOut: value });
  const priceDisabled = soldOut && variant === 'B';
  const selectCategory = (id) => updateFilters({ categoryId: id });
  const selectRating = (value) => updateFilters({ minRating: value });
  const ratingLabel = english ? 'Rating' : 'التقييم';
  const ratings = [
    { value: 0, label: english ? 'All ratings' : 'كل التقييمات' },
    { value: 4, label: english ? '4 stars & up' : '4 فأكثر' },
    { value: 3, label: english ? '3 stars & up' : '3 فأكثر' },
  ];
  const categoryProps = { categories, categoryId, english, mode };
  const ratingProps = { mode, minRating, ratingLabel, ratings };
  return (
    <div className={styles.filters} data-mode={mode}>
      {variant === 'A' && <AvailabilityGroup mode={mode} english={english} soldOut={soldOut} onChange={selectSoldOut} />}
      <FilterPicker id={mode + '-category'} label={english ? 'Category' : 'التصنيف'} value={categoryId}
        summary={categoryName ?? (english ? 'All categories' : 'كل التصنيفات')}
        onSelect={selectCategory} list={CategoryList} listProps={categoryProps} />
      {(!soldOut || priceDisabled) && <fieldset className={styles.filterSection} disabled={priceDisabled}
        aria-describedby={priceDisabled ? mode + '-no-price' : undefined}>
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
        {priceDisabled && <p id={mode + '-no-price'} className={styles.noPrice}>
          {english ? 'Unavailable products have no price' : 'لا سعر للمنتجات غير المتوفرة'}</p>}
      </fieldset>}
      <FilterPicker id={mode + '-rating'} label={ratingLabel} value={minRating}
        summary={ratings.find(({ value }) => value === minRating)?.label}
        onSelect={selectRating} list={RatingList} listProps={ratingProps} />
      {variant === 'B' && <SoldOutSwitch english={english} soldOut={soldOut} onChange={selectSoldOut} />}
    </div>
  );
}

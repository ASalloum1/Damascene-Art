import { useState } from 'react';
import { Search, SearchX } from 'lucide-react';
import { SectionHeader } from '../components/SectionHeader.jsx';
import { ProductCard } from '../components/ProductCard.jsx';
import { Button } from '../components/Button.jsx';
import { EmptyState } from '../components/EmptyState.jsx';
import { Skeleton } from '../components/Skeleton.jsx';
import { products } from '../data/index.js';
import styles from './SearchPage.module.css';

const mosaic = products.filter((p) => p.cat.includes('فسيفساء'));
const filler = products.slice(0, 4);
const initialResults = [...new Map([...mosaic, ...filler].map((p) => [p.id, p])).values()];

export function SearchPage({ onNavigate }) {
  // TODO(api-wiring): swap to fetched results; render Skeleton grid while loading.
  const [query, setQuery] = useState('موزاييك');
  const [inputValue, setInputValue] = useState('موزاييك');
  const [isLoading] = useState(false);
  const [results] = useState(initialResults);

  const handleSubmit = (e) => {
    e.preventDefault();
    setQuery(inputValue);
  };

  return (
    <div className={styles.container}>
      {/* Search Hero */}
      <div className={styles.hero}>
        <h2 className={styles.heroTitle}>
          <Search size={24} className={styles.heroIcon} />
          البحث في المتجر
        </h2>
        <form className={styles.searchRow} onSubmit={handleSubmit} role="search">
          <input
            type="search"
            className={styles.searchInput}
            placeholder="ابحث عن منتج، تصنيف، حرفي..."
            dir="rtl"
            value={inputValue}
            onChange={(e) => setInputValue(e.target.value)}
            aria-label="ابحث عن منتج"
          />
          <Button variant="primary" type="submit">بحث</Button>
        </form>
      </div>

      {/* Results info */}
      {results.length > 0 ? (
        <p className={styles.resultsMeta}>
          نتائج البحث عن:{' '}
          <span className={styles.resultsKeyword}>"{query}"</span>
          {' '}— {results.length} نتائج
        </p>
      ) : null}

      {/* Grid / Loading / Empty */}
      {isLoading ? (
        <div className={styles.grid} aria-busy="true" aria-label="جاري البحث">
          <Skeleton variant="card" count={6} />
        </div>
      ) : results.length === 0 ? (
        <EmptyState
          icon={SearchX}
          title="لا توجد نتائج"
          description={`لا توجد قطع تطابق "${query}" — جرّب كلمة أخرى`}
        />
      ) : (
        <div className={styles.grid}>
          {results.map((product) => (
            <ProductCard
              key={product.id}
              product={product}
              onNavigate={() => onNavigate?.('product')}
              onAddToCart={() => onNavigate?.('cart')}
            />
          ))}
        </div>
      )}
    </div>
  );
}

export default SearchPage;

import { useCallback, useState } from 'react';
import { createRoot } from 'react-dom/client';
import ResultCard from '../../src/components/visualSearch/ResultCard.jsx';

const originalResult = {
  product: {
    id: 501,
    name: 'Original Mosaic Mirror',
    category: { name: 'Original Category' },
    price: 100,
    thumbnail_url: null,
  },
  matched_image_url: null,
  similarity_score: 0.94,
  rank: 1,
};

const updatedResult = {
  product: {
    id: 501,
    name: 'Updated Mosaic Mirror',
    category: { name: 'Updated Category' },
    price: 125,
    thumbnail_url: null,
  },
  matched_image_url: null,
  similarity_score: 0.94,
  rank: 1,
};

export function ResultCardRegression() {
  const [result, setResult] = useState(originalResult);
  const [lastClicked, setLastClicked] = useState('');
  const onProductClick = useCallback((product, position, score) => {
    setLastClicked(`${product.id}|${product.name}|${product.category.name}|${product.price}|${position}|${score}`);
  }, []);

  return (
    <>
      <button type="button" onClick={() => setResult(updatedResult)}>Update result</button>
      <ResultCard result={result} onProductClick={onProductClick} />
      <output role="status" aria-label="Last clicked product">{lastClicked}</output>
    </>
  );
}

createRoot(document.getElementById('root')).render(<ResultCardRegression />);

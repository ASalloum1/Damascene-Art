import React, { useEffect, useRef } from 'react';
import {
  AlertTriangle,
  AlertCircle,
  SearchX,
} from 'lucide-react';
import { Button } from '../Button.jsx';
import { ResultCard } from './ResultCard.jsx';
import { ResultsPagination } from './ResultsPagination.jsx';
import styles from './ResultsGrid.module.css';

const SKELETON_COUNT = 10;
const SKELETON_KEYS = Array.from({ length: SKELETON_COUNT }, (_, i) => i);

function SkeletonGrid({ copy }) {
  return (
    <>
      <p className={styles.statusLine} role="status">
        {copy.searching}
      </p>
      <div className={styles.grid}>
        {SKELETON_KEYS.map((i) => (
          <div key={i} className={styles.skeletonCard} aria-hidden="true">
            <div className={styles.skeletonImage} />
            <div className={styles.skeletonLineWide} />
            <div className={styles.skeletonLineNarrow} />
          </div>
        ))}
      </div>
    </>
  );
}

function ResultsView({ results, pagination, onProductClick, onPageChange, copy }) {
  return (
    <>
      <div className={styles.grid}>
        {results.map((result) => (
          <ResultCard
            key={`${result.product.id}-${result.product_image_id}`}
            result={result}
            onProductClick={onProductClick}
            copy={copy}
          />
        ))}
      </div>
      {pagination ? (
        <ResultsPagination
          page={pagination.page}
          totalPages={pagination.total_pages}
          onPageChange={onPageChange}
          copy={copy}
        />
      ) : null}
    </>
  );
}

function TextSearchFallback({ copy, onTextSearchFallback }) {
  return (
    <>
      <div className={styles.divider} aria-hidden="true">
        <span className={styles.dividerLine} />
        <span className={styles.dividerLabel}>{copy.or}</span>
        <span className={styles.dividerLine} />
      </div>
      <button
        type="button"
        className={styles.fallbackLink}
        onClick={onTextSearchFallback}
      >
        {copy.textSearch}
        <span aria-hidden="true">{copy.dir === 'rtl' ? ' ←' : ' →'}</span>
      </button>
    </>
  );
}

function EmptyState({ copy, onTextSearchFallback }) {
  return (
    <div className={styles.stateCard} role="status">
      <SearchX size={48} className={styles.stateIconMuted} aria-hidden="true" />
      <h2 className={styles.stateHeading}>{copy.noMatchTitle}</h2>
      <p className={styles.stateSubtext}>{copy.noMatchHint}</p>
      <TextSearchFallback copy={copy} onTextSearchFallback={onTextSearchFallback} />
    </div>
  );
}

function ServiceUnavailableState({ copy, onRetry, onTextSearchFallback }) {
  return (
    <div className={styles.stateCard} role="alert">
      <AlertTriangle size={64} className={styles.stateIcon} aria-hidden="true" />
      <h2 className={styles.stateHeading}>{copy.unavailableTitle}</h2>
      <p className={styles.stateSubtext}>{copy.unavailableHint}</p>
      <div className={styles.stateActions}>
        <Button variant="primary" size="md" onClick={onRetry}>
          {copy.retry}
        </Button>
        <TextSearchFallback copy={copy} onTextSearchFallback={onTextSearchFallback} />
      </div>
    </div>
  );
}

const FILE_ERRORS = new Set(['unsupported_file', 'file_too_large']);

function ErrorState({ copy, errorKind, onRetry, onChooseAnother }) {
  // Retrying the same file cannot fix a file error, so offer another photo.
  const fileError = FILE_ERRORS.has(errorKind);
  return (
    <div className={styles.stateCard} role="alert">
      <AlertCircle size={64} className={styles.stateIconError} aria-hidden="true" />
      <h2 className={styles.stateHeading}>
        {copy.errors[errorKind] ?? copy.errors.generic}
      </h2>
      <div className={styles.stateActions}>
        <Button variant="primary" size="md" onClick={fileError ? onChooseAnother : onRetry}>
          {fileError ? copy.chooseAnother : copy.retry}
        </Button>
      </div>
    </div>
  );
}

function ResultsGridImpl({
  status,
  results,
  pagination,
  errorKind,
  copy,
  onProductClick,
  onPageChange,
  onRetry,
  onChooseAnother,
  onTextSearchFallback,
}) {
  const gridContainerRef = useRef(null);

  // Scroll-to-top on page change. On mobile (no scroll context on the
  // column itself), also scroll the window so the user lands at the top
  // of the new page.
  useEffect(() => {
    if (status !== 'results') return;
    const node = gridContainerRef.current;
    const reduceMotion =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const behavior = reduceMotion ? 'auto' : 'smooth';

    if (node && typeof node.scrollTo === 'function') {
      node.scrollTo({ top: 0, behavior });
    }

    const isMobile =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(max-width: 1023px)').matches;
    if (isMobile && typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior });
    }
  }, [pagination?.page, status]);

  function renderBody() {
    if (status === 'searching') return <SkeletonGrid copy={copy} />;
    if (status === 'service_unavailable') {
      return (
        <ServiceUnavailableState
          copy={copy}
          onRetry={onRetry}
          onTextSearchFallback={onTextSearchFallback}
        />
      );
    }
    if (status === 'error') {
      return (
        <ErrorState
          copy={copy}
          errorKind={errorKind}
          onRetry={onRetry}
          onChooseAnother={onChooseAnother}
        />
      );
    }
    if (status === 'results' && results.length === 0) {
      return <EmptyState copy={copy} onTextSearchFallback={onTextSearchFallback} />;
    }
    if (status === 'results') {
      return (
        <ResultsView
          results={results}
          pagination={pagination}
          onProductClick={onProductClick}
          onPageChange={onPageChange}
          copy={copy}
        />
      );
    }
    return null;
  }

  return (
    <section
      ref={gridContainerRef}
      className={styles.column}
      aria-busy={status === 'searching'}
      aria-live="polite"
      aria-label={copy.resultsRegion}
    >
      {renderBody()}
    </section>
  );
}

export default React.memo(ResultsGridImpl);

// PROTOTYPE ONLY (#252), visual search variant B «شريط العدسة»: one column. Before a search,
// a wide photo stage with the tips under it; after, the photo shrinks into a sticky query
// bar and the results take the full width below it. Real wiring: useVisualSearchScreen.
import { useRef } from 'react';
import {
  ArrowLeft, ArrowRight, Check, CloudOff, ImagePlus, ImageUp, RotateCcw, Search, SearchX, Timer, TriangleAlert, X,
} from 'lucide-react';
import ResultCard from '../../../components/visualSearch/ResultCard.jsx';
import { ResultsPagination } from '../../../components/visualSearch/ResultsPagination.jsx';
import { ForcedStateRibbon } from '../shared/ForcedStateRibbon.jsx';
import { useVisualSearchScreen } from './useVisualSearchScreen.js';
import { PhotoPicker } from './PhotoPicker.jsx';
import '../shared/surface.css';
import parts from '../shared/parts.module.css';
import styles from './VisualSearchB.module.css';

const SKELETONS = Array.from({ length: 8 }, (_, index) => index);

function Outcome({ screen }) {
  const { copy, extra, view, handleProductClick, goToPage, handleRetry, handleTextSearch, reset } = screen;
  const { status, results, pagination, errorKind, slow } = view;

  if (status === 'searching') {
    return (
      <>
        {slow ? (
          <div className={parts.slow} role="status">
            <Timer size={18} aria-hidden="true" />
            <span>{extra.slow}</span>
          </div>
        ) : null}
        <div className={styles.grid} aria-hidden="true">
          {SKELETONS.map((key) => (
            <div key={key} className={styles.skeleton}>
              <span className={`${styles.skeletonImage} ${parts.shimmer}`} />
              <span className={`${styles.skeletonLine} ${parts.shimmer}`} />
              <span className={`${styles.skeletonLine} ${styles.skeletonShort} ${parts.shimmer}`} />
            </div>
          ))}
        </div>
      </>
    );
  }

  if (status === 'results' && results.length) {
    return (
      <>
        <div className={styles.grid}>
          {results.map((result) => (
            <ResultCard key={`${result.product.id}-${result.product_image_id}`} result={result} onProductClick={handleProductClick} copy={copy} />
          ))}
        </div>
        {pagination ? (
          <ResultsPagination page={pagination.page} totalPages={pagination.total_pages} onPageChange={goToPage} copy={copy} />
        ) : null}
      </>
    );
  }

  let icon = SearchX;
  let title = copy.noMatchTitle;
  let hint = copy.noMatchHint;
  let actions = (
    <>
      <button type="button" className={parts.primary} onClick={handleTextSearch}>
        <Search size={16} aria-hidden="true" />
        {copy.textSearch}
      </button>
      <button type="button" className={parts.secondary} onClick={reset}>{copy.chooseAnother}</button>
    </>
  );
  if (status === 'service_unavailable') {
    icon = CloudOff;
    title = copy.unavailableTitle;
    hint = copy.unavailableHint;
    actions = (
      <>
        <button type="button" className={parts.primary} onClick={handleRetry}>
          <RotateCcw size={16} aria-hidden="true" />
          {copy.retry}
        </button>
        <button type="button" className={parts.secondary} onClick={handleTextSearch}>{copy.textSearch}</button>
      </>
    );
  } else if (status === 'error') {
    const limited = errorKind === 'rate_limited';
    icon = limited ? Timer : TriangleAlert;
    title = limited ? extra.limitTitle : extra.errorTitle;
    hint = copy.errors[errorKind] ?? copy.errors.generic;
    actions = (
      <>
        <button type="button" className={parts.primary} onClick={handleRetry}>
          <RotateCcw size={16} aria-hidden="true" />
          {copy.retry}
        </button>
        <button type="button" className={parts.secondary} onClick={reset}>{copy.chooseAnother}</button>
      </>
    );
  }
  const Icon = icon;
  return (
    <div className={parts.message} role={status === 'results' ? 'status' : 'alert'}>
      <span className={`${parts.messageIcon} ${status === 'error' && errorKind !== 'rate_limited' ? parts.messageIconError : ''}`}>
        <Icon size={26} aria-hidden="true" />
      </span>
      <h2 className={parts.messageTitle}>{title}</h2>
      <p className={parts.messageHint}>{hint}</p>
      <div className={parts.messageActions}>{actions}</div>
    </div>
  );
}

export default function VisualSearchB({ onNavigate }) {
  const screen = useVisualSearchScreen({ onNavigate });
  const { english, copy, extra, forcedState, view, toastMessage, search, handleBack, handleRemove } = screen;
  const anotherRef = useRef(null);
  const idle = view.status === 'idle';
  const searching = view.status === 'searching';
  const count = view.pagination?.total ?? view.results.length;

  let statusLine = extra.searchingShort;
  if (view.status === 'results') statusLine = view.results.length ? extra.count(count) : copy.noMatchTitle;
  else if (view.status === 'service_unavailable') statusLine = copy.unavailableTitle;
  else if (view.status === 'error') statusLine = view.errorKind === 'rate_limited' ? extra.limitTitle : extra.errorTitle;

  return (
    <div className={`smart-surface ${styles.page}`} data-auth-theme={screen.theme} lang={copy.lang} dir={copy.dir}>
      <div className={styles.container}>
        <ForcedStateRibbon state={forcedState} english={english} />
        <button type="button" className={parts.back} onClick={handleBack}>
          {english ? <ArrowLeft size={16} aria-hidden="true" /> : <ArrowRight size={16} aria-hidden="true" />}
          <span>{copy.back}</span>
        </button>

        {idle ? (
          <section className={styles.hero} aria-label={copy.uploadRegion}>
            <h1 className={styles.title}>{extra.heroTitle}</h1>
            <p className={styles.lead}>{extra.heroLead}</p>
            <PhotoPicker
              copy={copy}
              extra={extra}
              onFile={search}
              className={styles.picker}
              dropClassName={styles.stage}
              activeClassName={styles.stageActive}
              cameraClassName={styles.camera}
            >
              <span className={styles.stageIcon}><ImageUp size={30} aria-hidden="true" /></span>
              <span className={styles.stageTitle}>{copy.dropHelper}</span>
              <span className={styles.stageFormats}>{copy.dropFormats}</span>
              <span className={styles.stageButton}>{copy.chooseFromDevice}</span>
            </PhotoPicker>
            <div className={styles.tips}>
              <span className={styles.tipsLabel}>{extra.tipsLabel}</span>
              <ul className={styles.tipList}>
                {extra.tips.map((tip) => (
                  <li key={tip}><Check size={15} aria-hidden="true" />{tip}</li>
                ))}
              </ul>
            </div>
          </section>
        ) : (
          <>
            <h1 className={parts.srOnly}>{copy.title}</h1>
            <div className={styles.queryBar} aria-label={copy.previewRegion} role="region">
              {view.previewUrl ? (
                <img className={styles.queryThumb} src={view.previewUrl} alt={copy.previewAlt} />
              ) : (
                <span className={styles.queryThumb} aria-hidden="true" />
              )}
              <div className={styles.queryText}>
                <span className={styles.queryLabel}>{extra.queryLabel}</span>
                <span className={styles.queryStatus} aria-live="polite">{statusLine}</span>
              </div>
              <div className={styles.queryActions}>
                <button type="button" className={styles.queryButton} onClick={() => anotherRef.current?.click()} aria-label={copy.searchAnother}>
                  <ImagePlus size={16} aria-hidden="true" />
                  <span className={styles.hideOnPhone}>{copy.searchAnother}</span>
                </button>
                <button type="button" className={styles.queryClose} onClick={handleRemove} aria-label={searching ? extra.cancel : copy.removeImage}>
                  <X size={18} aria-hidden="true" />
                </button>
              </div>
              <input
                ref={anotherRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                hidden
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  event.target.value = '';
                  if (file) search(file);
                }}
              />
              {searching ? <span className={styles.progress} aria-hidden="true" /> : null}
            </div>
            <section className={styles.results} aria-label={copy.resultsRegion} aria-busy={searching || undefined}>
              <Outcome screen={screen} />
            </section>
          </>
        )}
      </div>
      {toastMessage ? <div className={parts.toast} role="status" aria-live="polite">{toastMessage}</div> : null}
    </div>
  );
}

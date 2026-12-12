// PROTOTYPE ONLY (#252), visual search variant C «المقارنة»: the customer's photo stands
// beside its closest product, large, and the other close products follow as a ranked list
// with a match meter. Before a search, the photo panel sits beside how the search works.
// Real wiring: useVisualSearchScreen; the cards are new, the click and logging are the same.
import { memo, useCallback, useRef, useState } from 'react';
import {
  ArrowLeft, ArrowRight, ChevronLeft, ChevronRight, CloudOff, ImageIcon, ImagePlus, ImageUp, RotateCcw, Search, SearchX, Timer,
  Maximize2, TriangleAlert, X,
} from 'lucide-react';
import Modal from '../../../components/Modal.jsx';
import { ResultsPagination } from '../../../components/visualSearch/ResultsPagination.jsx';
import { resolveImageUrl } from '../../../utils/imageUrl.js';
import { ForcedStateRibbon } from '../shared/ForcedStateRibbon.jsx';
import { useVisualSearchScreen } from './useVisualSearchScreen.js';
import { PhotoPicker } from './PhotoPicker.jsx';
import '../shared/surface.css';
import parts from '../shared/parts.module.css';
import styles from './VisualSearchC.module.css';

const LIST_SKELETONS = [0, 1, 2];

function percentOf(score) {
  return Number.isFinite(score) && score >= 0.5 ? Math.round(score * 100) : null;
}

function MatchMeter({ score, copy, extra }) {
  const percent = percentOf(score);
  if (percent == null) return null;
  return (
    <span className={styles.meter} aria-label={copy.matchLabel(percent)}>
      <span className={styles.meterTrack} aria-hidden="true">
        <span className={styles.meterFill} style={{ inlineSize: `${percent}%` }} />
      </span>
      <span className={styles.meterValue} aria-hidden="true">{percent}%</span>
      <span className={parts.srOnly}>{extra.match}</span>
    </span>
  );
}

function productImage(result) {
  return resolveImageUrl(result.matched_image_url) ?? resolveImageUrl(result.product?.thumbnail_url);
}

const RankedRow = memo(function RankedRow({ result, position, copy, extra, english, onOpen, onZoom }) {
  const { product } = result;
  const src = productImage(result);
  const name = product?.name ?? '';
  const open = useCallback(() => onOpen(product, result.rank, result.similarity_score), [onOpen, product, result.rank, result.similarity_score]);
  const zoom = useCallback(() => onZoom({ src, name }), [onZoom, src, name]);
  return (
    <li className={styles.row}>
      <span className={styles.rank} aria-hidden="true">{position}</span>
      {src ? (
        <button type="button" className={styles.rowThumb} onClick={zoom} aria-label={extra.enlargePhoto(name)}>
          <img className={styles.rowImage} src={src} alt="" loading="lazy" decoding="async" />
          <span className={styles.zoomHint} aria-hidden="true"><Maximize2 size={14} /></span>
        </button>
      ) : (
        <span className={styles.rowImage} aria-hidden="true"><ImageIcon size={22} /></span>
      )}
      <button type="button" className={styles.rowOpen} onClick={open} aria-label={copy.viewProduct(name)}>
        <span className={styles.rowText}>
          {product?.category?.name ? <span className={styles.rowCategory}>{product.category.name}</span> : null}
          <span className={styles.rowName}>{name}</span>
          {product?.in_stock === false ? <span className={styles.soldOut}>{copy.outOfStock}</span> : null}
        </span>
        <MatchMeter score={result.similarity_score} copy={copy} extra={extra} />
        <span className={styles.rowPrice}>{extra.price(product?.price)}</span>
        {english ? <ChevronRight className={styles.chevron} size={18} aria-hidden="true" /> : <ChevronLeft className={styles.chevron} size={18} aria-hidden="true" />}
      </button>
    </li>
  );
});

function BestMatch({ screen, best, caption }) {
  const { copy, extra, english, view, handleProductClick, handleRetry, handleTextSearch, reset } = screen;
  const { status, errorKind, slow } = view;

  if (status === 'searching') {
    return (
      <div className={styles.frameBody} aria-busy="true">
        <div className={`${styles.framePlaceholder} ${parts.shimmer}`} />
        <div className={styles.frameStatus} role="status">
          <span>{extra.searchingShort}</span>
          {slow ? <span className={styles.frameSlow}><Timer size={16} aria-hidden="true" />{extra.slow}</span> : null}
        </div>
      </div>
    );
  }

  if (best) {
    const src = productImage(best);
    const { product } = best;
    const below = caption === 'below';
    const arrow = english ? <ArrowRight size={16} aria-hidden="true" /> : <ArrowLeft size={16} aria-hidden="true" />;
    const soldOut = product?.in_stock === false ? <span className={styles.soldOut}>{copy.outOfStock}</span> : null;
    return (
      <button
        type="button"
        className={`${styles.bestButton} ${below ? styles.bestBelow : styles.bestCompact}`}
        onClick={() => handleProductClick(product, best.rank, best.similarity_score)}
        aria-label={copy.viewProduct(product?.name ?? '')}
      >
        <span className={styles.bestMedia}>
          {src ? <img className={styles.frameImage} src={src} alt={product?.name ?? ''} /> : <span className={styles.framePlaceholder} />}
        </span>
        {below ? (
          <span className={styles.bestCaption}>
            {product?.category?.name ? <span className={styles.rowCategory}>{product.category.name}</span> : null}
            <span className={styles.bestName}>{product?.name}</span>
            <MatchMeter score={best.similarity_score} copy={copy} extra={extra} />
            <span className={styles.bestFoot}>
              <span className={styles.bestPrice}>{extra.price(product?.price)}</span>
              {soldOut}
              <span className={styles.bestOpen}>{extra.openProduct}{arrow}</span>
            </span>
          </span>
        ) : (
          <span className={styles.bestCaption}>
            <span className={styles.bestName}>{product?.name}</span>
            <span className={styles.bestFoot}>
              <MatchMeter score={best.similarity_score} copy={copy} extra={extra} />
              <span className={styles.bestPrice}>{extra.price(product?.price)}</span>
              {soldOut}
              <span className={styles.bestArrow}>{arrow}</span>
            </span>
          </span>
        )}
      </button>
    );
  }

  let Icon = SearchX;
  let title = copy.noMatchTitle;
  let hint = copy.noMatchHint;
  let primary = { label: copy.textSearch, icon: Search, onClick: handleTextSearch };
  let secondary = { label: copy.chooseAnother, onClick: reset };
  if (status === 'service_unavailable') {
    Icon = CloudOff;
    title = copy.unavailableTitle;
    hint = copy.unavailableHint;
    primary = { label: copy.retry, icon: RotateCcw, onClick: handleRetry };
    secondary = { label: copy.textSearch, onClick: handleTextSearch };
  } else if (status === 'error') {
    const limited = errorKind === 'rate_limited';
    Icon = limited ? Timer : TriangleAlert;
    title = limited ? extra.limitTitle : extra.errorTitle;
    hint = copy.errors[errorKind] ?? copy.errors.generic;
    primary = { label: copy.retry, icon: RotateCcw, onClick: handleRetry };
  }
  const PrimaryIcon = primary.icon;
  return (
    <div className={`${parts.message} ${styles.frameMessage}`} role={status === 'results' ? 'status' : 'alert'}>
      <span className={`${parts.messageIcon} ${status === 'error' && errorKind !== 'rate_limited' ? parts.messageIconError : ''}`}>
        <Icon size={26} aria-hidden="true" />
      </span>
      <h2 className={parts.messageTitle}>{title}</h2>
      <p className={parts.messageHint}>{hint}</p>
      <div className={parts.messageActions}>
        <button type="button" className={parts.primary} onClick={primary.onClick}>
          <PrimaryIcon size={16} aria-hidden="true" />
          {primary.label}
        </button>
        <button type="button" className={parts.secondary} onClick={secondary.onClick}>{secondary.label}</button>
      </div>
    </div>
  );
}

export default function VisualSearchC({ onNavigate, caption = 'compact' }) {
  const screen = useVisualSearchScreen({ onNavigate });
  const { english, theme, copy, extra, forcedState, view, toastMessage, search, goToPage, handleBack, handleRemove, handleProductClick } = screen;
  const anotherRef = useRef(null);
  // The enlarged photo of an «منتجات قريبة أخرى» row, or null.
  const [zoomed, setZoomed] = useState(null);
  const closeZoom = useCallback(() => setZoomed(null), []);
  const idle = view.status === 'idle';
  const searching = view.status === 'searching';
  // The frame keeps the search's top match (rank 1, from page 1) while the list pages on.
  const page = view.pagination?.page ?? 1;
  const firstPage = page === 1;
  const [topMatch, setTopMatch] = useState({ preview: null, result: null });
  if (view.status === 'results' && firstPage && (topMatch.preview !== view.previewUrl || topMatch.result !== (view.results[0] ?? null))) {
    setTopMatch({ preview: view.previewUrl, result: view.results[0] ?? null });
  }
  const keptTop = !firstPage && topMatch.preview === view.previewUrl ? topMatch.result : null;
  const best = view.status === 'results' ? (firstPage ? view.results[0] ?? null : keptTop ?? view.results[0] ?? null) : null;
  const others = view.status === 'results' ? view.results.filter((result) => result !== best) : [];
  const firstListRank = firstPage || !keptTop ? 2 : 1;
  const pageOffset = view.pagination ? (view.pagination.page - 1) * (view.pagination.per_page ?? view.results.length) : 0;

  return (
    <div className={`smart-surface ${styles.page}`} data-auth-theme={theme} lang={copy.lang} dir={copy.dir}>
      <div className={styles.container}>
        <ForcedStateRibbon state={forcedState} english={english} />
        <div className={styles.head}>
          <button type="button" className={parts.back} onClick={handleBack}>
            {english ? <ArrowLeft size={16} aria-hidden="true" /> : <ArrowRight size={16} aria-hidden="true" />}
            <span>{copy.back}</span>
          </button>
          <h1 className={styles.title}>{copy.title}</h1>
        </div>

        {idle ? (
          <div className={styles.intro}>
            <section aria-label={copy.uploadRegion}>
              <PhotoPicker
                copy={copy}
                extra={extra}
                onFile={search}
                className={styles.picker}
                dropClassName={styles.drop}
                activeClassName={styles.dropActive}
                cameraClassName={styles.camera}
              >
                <ImageUp className={styles.dropIcon} size={34} aria-hidden="true" />
                <span className={styles.dropTitle}>{copy.dropHelper}</span>
                <span className={styles.dropFormats}>{copy.dropFormats}</span>
                <span className={styles.dropButton}>{copy.chooseFromDevice}</span>
              </PhotoPicker>
            </section>
            <section className={styles.how} aria-labelledby="vs-c-how">
              <h2 id="vs-c-how" className={styles.howTitle}>{extra.howTitle}</h2>
              <ol className={styles.howList}>
                {extra.how.map(([title, body]) => (
                  <li key={title}>
                    <strong>{title}</strong>
                    <span>{body}</span>
                  </li>
                ))}
              </ol>
            </section>
          </div>
        ) : (
          <>
            <div className={styles.compare}>
              <figure className={styles.frame} aria-label={copy.previewRegion}>
                <figcaption className={styles.frameLabel}>{extra.yourPhoto}</figcaption>
                <div className={styles.frameBody}>
                  {view.previewUrl ? <img className={styles.frameImage} src={view.previewUrl} alt={copy.previewAlt} /> : <span className={styles.framePlaceholder} />}
                  <div className={styles.photoTools}>
                    <button type="button" className={styles.tool} onClick={() => anotherRef.current?.click()} aria-label={copy.searchAnother}>
                      <ImagePlus size={17} aria-hidden="true" />
                    </button>
                    <button type="button" className={styles.tool} onClick={handleRemove} aria-label={searching ? extra.cancel : copy.removeImage}>
                      <X size={17} aria-hidden="true" />
                    </button>
                  </div>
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
              </figure>
              <section className={styles.frame} aria-label={copy.resultsRegion} aria-live="polite">
                <h2 className={styles.frameLabel}>{extra.bestMatch}</h2>
                <BestMatch screen={screen} best={best} caption={caption} />
              </section>
            </div>

            {searching ? (
              <ol className={`${styles.list} ${styles.listSkeleton}`} aria-hidden="true">
                {LIST_SKELETONS.map((key) => (
                  <li key={key} className={`${styles.rowSkeleton} ${parts.shimmer}`} />
                ))}
              </ol>
            ) : null}

            {others.length ? (
              <section className={styles.others} aria-labelledby="vs-c-others">
                <h2 id="vs-c-others" className={styles.othersTitle}>
                  {extra.otherMatches}
                  <span className={styles.othersCount}>{extra.count(view.pagination?.total ?? view.results.length)}</span>
                </h2>
                <ol className={styles.list}>
                  {others.map((result, index) => (
                    <RankedRow
                      key={`${result.product.id}-${result.product_image_id}`}
                      result={result}
                      position={pageOffset + index + firstListRank}
                      copy={copy}
                      extra={extra}
                      english={english}
                      onOpen={handleProductClick}
                      onZoom={setZoomed}
                    />
                  ))}
                </ol>
              </section>
            ) : null}
            {view.status === 'results' && view.pagination ? (
              <ResultsPagination page={view.pagination.page} totalPages={view.pagination.total_pages} onPageChange={goToPage} copy={copy} />
            ) : null}
          </>
        )}
      </div>
      {toastMessage ? <div className={parts.toast} role="status" aria-live="polite">{toastMessage}</div> : null}
      <Modal
        isOpen={Boolean(zoomed)}
        onClose={closeZoom}
        title={zoomed?.name ?? ''}
        size="lg"
        surfaceClassName="smart-portal"
        theme={theme}
        closeLabel={extra.close}
      >
        {zoomed ? <img className={styles.lightboxImage} src={zoomed.src} alt={zoomed.name} /> : null}
      </Modal>
    </div>
  );
}

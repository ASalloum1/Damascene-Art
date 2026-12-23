// VisualSearchPage: «البحث بالصورة», design C «المقارنة» with caption C1, as the owner approved
// on #252 (prototype c0410f6c). The customer's photo stands beside its closest product, large,
// and the other close products follow as a ranked list with a match meter. Before a search, the
// photo panel sits beside how the search works. Wiring: useVisualSearchScreen.
import TruncatedValue from '../../../shared/TruncatedValue.jsx';
import { memo, useCallback, useRef, useState } from 'react';
import {
  ArrowLeft, ArrowRight, ChevronLeft, ChevronRight, CloudOff, ImageIcon, ImagePlus, ImageUp, RotateCcw, Search, SearchX, Timer,
  Maximize2, TriangleAlert, X,
} from 'lucide-react';
import Modal from '../components/Modal.jsx';
import { PolicyLink } from '../components/PolicyLink.jsx';
import { ResultsPagination } from '../components/visualSearch/ResultsPagination.jsx';
import { categoryLabel } from '../api/catalogApi.js';
import { resolveImageUrl } from '../utils/imageUrl.js';
import { useVisualSearchScreen } from '../components/visualSearch/useVisualSearchScreen.js';
import { PhotoPicker } from '../components/visualSearch/PhotoPicker.jsx';
import '../styles/smartSurface.css';
import parts from '../styles/smartParts.module.css';
import styles from './VisualSearchPage.module.css';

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

/** The link of a result. Each click on it is logged once, also one that opens the product in a new tab. */
function ResultLink({ result, onOpen, onLog, className, children }) {
  const { product } = result;
  const log = () => onLog(product, result.rank, result.similarity_score);
  return (
    <PolicyLink
      page="product"
      params={{ productId: product?.id }}
      onNavigate={() => onOpen(product)}
      onClick={log}
      onAuxClick={(event) => { if (event.button === 1) log(); }}
      className={className}
    >
      {children}
    </PolicyLink>
  );
}

const RankedRow = memo(function RankedRow({ result, position, copy, extra, english, onOpen, onLog, onZoom }) {
  const { product } = result;
  const src = productImage(result);
  const name = product?.name ?? '';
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
      <ResultLink result={result} onOpen={onOpen} onLog={onLog} className={styles.rowOpen}>
        <span className={styles.rowText}>
          {/* A screen reader hears the name first; the category is drawn above it. */}
          <span className={parts.srOnly}>{copy.viewProduct('')}</span>
          <span className={styles.rowName}><TruncatedValue>{name}</TruncatedValue></span>
          {product?.category?.name ? <span className={styles.rowCategory}><bdi>{categoryLabel(product.category, english)}</bdi></span> : null}
          {product?.in_stock === false ? <span className={styles.soldOut}>{copy.outOfStock}</span> : null}
        </span>
        <MatchMeter score={result.similarity_score} copy={copy} extra={extra} />
        {product?.in_stock === false ? null : <span className={styles.rowPrice}><bdi dir="ltr">{extra.price(product?.price)}</bdi></span>}
        {english ? <ChevronRight className={styles.chevron} size={18} aria-hidden="true" /> : <ChevronLeft className={styles.chevron} size={18} aria-hidden="true" />}
      </ResultLink>
    </li>
  );
});

function BestMatch({ screen, best }) {
  const { copy, extra, english, view, openProduct, logClick, handleRetry, handleTextSearch, reset } = screen;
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
    const arrow = english ? <ArrowRight size={16} aria-hidden="true" /> : <ArrowLeft size={16} aria-hidden="true" />;
    // #252 (owner chose C1): one caption row along the photo's bottom edge: name, match with
    // its bar, price, arrow (round 4: the rows' order). On phones the name takes its own line.
    return (
      <ResultLink result={best} onOpen={openProduct} onLog={logClick} className={styles.bestLink}>
        <span className={styles.bestMedia}>
          {src ? <img className={styles.frameImage} src={src} alt="" /> : <span className={styles.framePlaceholder} />}
        </span>
        <span className={styles.bestCaption}>
          <span className={parts.srOnly}>{copy.viewProduct('')}</span>
          <span className={styles.bestName}><TruncatedValue>{product?.name}</TruncatedValue></span>
          <MatchMeter score={best.similarity_score} copy={copy} extra={extra} />
          {product?.in_stock === false
            ? <span className={styles.soldOut}>{copy.outOfStock}</span>
            : <span className={styles.bestPrice}><bdi dir="ltr">{extra.price(product?.price)}</bdi></span>}
          <span className={styles.bestArrow}>{arrow}</span>
        </span>
      </ResultLink>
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

export default function VisualSearchPage({ onNavigate }) {
  const screen = useVisualSearchScreen({ onNavigate });
  const { english, theme, copy, extra, view, toastMessage, search, goToPage, handleBack, handleRemove, openProduct, logClick } = screen;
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
                <BestMatch screen={screen} best={best} />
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
                  <span className={styles.othersCount}>{extra.count(view.pagination?.total_results ?? view.results.length)}</span>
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
                      onOpen={openProduct}
                      onLog={logClick}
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

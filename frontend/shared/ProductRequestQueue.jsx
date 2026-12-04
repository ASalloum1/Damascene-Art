import { useMemo, useState } from 'react';
import { groupProductRequests } from './productRequestGroups.js';
import styles from './ProductRequestQueue.module.css';

function QueueImage({ src, alt, placeholderClassName, PackageIcon }) {
  const [failed, setFailed] = useState(false);
  if (!src || failed) {
    return <span className={placeholderClassName} aria-hidden="true">{PackageIcon ? <PackageIcon size={30} /> : null}</span>;
  }
  return <img src={src} alt={alt} onError={() => setFailed(true)} />;
}

function QueueThumbnail({ src, alt }) {
  const [failed, setFailed] = useState(false);
  return src && !failed ? <img src={src} alt={alt} onError={() => setFailed(true)} /> : null;
}

export default function ProductRequestQueue({
  requests = [],
  lang = 'ar',
  sortBy = 'newest',
  onSortByChange,
  statusFilter = 'open',
  onStatusFilterChange,
  openRequest,
  imageFor = (image) => image || '',
  titleFor,
  storeFor,
  numberFor,
  dateFor,
  statusFor,
  typeFor,
  summaryFor,
  quantityForRow,
  groupCountFor,
  openRequestLabel,
  viewDetailsLabel,
  openOriginalLabel,
  requestedLabel,
  managerEstimateLabel,
  icons = {},
  openStatusLabel,
  allStatusesLabel,
  newestLabel,
  alphabeticalLabel,
  sortLabel,
  statusLabel,
  emptyTitle,
  emptyDescription,
}) {
  const english = lang === 'en';
  const SortIcon = icons.ArrowUpDown;
  const ExternalLinkIcon = icons.ExternalLink;
  const PackageIcon = icons.Package;
  const StoreIcon = icons.Store;
  const newestRequests = useMemo(() => requests.toSorted((left, right) => String(right.created_at || '').localeCompare(String(left.created_at || ''))), [requests]);
  const productGroups = useMemo(() => sortBy === 'name' ? groupProductRequests(requests, lang) : [], [lang, requests, sortBy]);

  function productImage(request) {
    const line = request.lines?.[0];
    return imageFor(line?.product?.image || request.proposal?.image || request.product?.image || request.resolved_product?.image);
  }

  function cardTitle(request) {
    if (titleFor) return titleFor(request);
    if (request.type === 'restock') return (request.lines || []).map((line) => line.product?.name || 'Product').join(' · ');
    return request.proposal?.name || request.product?.name || request.resolved_product?.name || 'Product';
  }

  function openButtonLabel(request) {
    const title = cardTitle(request);
    const number = numberFor?.(request) || request.number || request.id;
    return `${viewDetailsLabel}: ${title} (${number})`;
  }

  return (
    <section className={styles.queue} aria-label={english ? 'Product requests' : 'طلبات المنتجات'}>
      <div className={styles.filterRow}>
        <div className={styles.filterControls}>
          <div className={styles.pillGroup} role="group" aria-label={statusLabel}>
            <button type="button" aria-pressed={statusFilter === 'open'} onClick={() => onStatusFilterChange?.('open')}>{openStatusLabel}</button>
            <button type="button" aria-pressed={statusFilter === 'all'} onClick={() => onStatusFilterChange?.('all')}>{allStatusesLabel}</button>
          </div>
          <div className={styles.pillGroup} role="group" aria-label={sortLabel}>
            <button type="button" aria-pressed={sortBy === 'newest'} onClick={() => onSortByChange?.('newest')}>{SortIcon ? <SortIcon size={13} aria-hidden="true" /> : null}{newestLabel}</button>
            <button type="button" aria-pressed={sortBy === 'name'} onClick={() => onSortByChange?.('name')}>{SortIcon ? <SortIcon size={13} aria-hidden="true" /> : null}{alphabeticalLabel}</button>
          </div>
        </div>
      </div>

      {requests.length === 0 ? (
        <div className={styles.empty} role="status">
          {PackageIcon ? <PackageIcon size={32} aria-hidden="true" /> : null}
          <strong>{emptyTitle}</strong>
          <p>{emptyDescription}</p>
        </div>
      ) : sortBy === 'name' ? (
        <div className={styles.alphaGroups}>
          {productGroups.map((group) => (
            <section key={group.key} className={styles.alphaGroup} aria-label={group.name}>
              <div className={styles.alphaGroupHead}>
                <QueueImage src={imageFor(group.image)} alt="" placeholderClassName={styles.groupImage} PackageIcon={PackageIcon} />
                <h3>{group.name}</h3>
                <span className={styles.groupCount}>{groupCountFor?.(group.requests.length) || group.requests.length}</span>
              </div>
              <div className={styles.alphaRows}>
                {group.requests.map((row) => (
                  <div key={row.key} className={styles.alphaRow}>
                    <div className={styles.alphaRowMeta}>
                      <strong>{row.storeName}</strong>
                      <span className={styles.requestId} dir="ltr">{row.requestNumber}</span>
                      <span className={styles.typeBadge}>{typeFor?.(row.type) || row.type}</span>
                      <span className={styles.requestFact}>
                        {quantityForRow?.(row) || (row.quantity == null ? managerEstimateLabel : `${requestedLabel}: ${row.quantity}`)}
                      </span>
                      <span className={styles.statusBadge}>{statusFor?.(row.status) || row.status}</span>
                    </div>
                    <button type="button" className={styles.alphaOpenBtn} onClick={() => openRequest?.(row.request)}>
                      {ExternalLinkIcon ? <ExternalLinkIcon size={14} aria-hidden="true" /> : null}{openOriginalLabel}
                    </button>
                  </div>
                ))}
              </div>
            </section>
          ))}
        </div>
      ) : (
        <div className={styles.grid}>
          {newestRequests.map((request) => {
            const title = cardTitle(request);
            const number = numberFor?.(request) || request.number || request.id;
            const image = productImage(request);
            const lines = request.lines || [];
            return (
              <article className={styles.card} key={request.id}>
                <div className={styles.media}>
                  <QueueImage src={image} alt={title} placeholderClassName={styles.imagePlaceholder} PackageIcon={PackageIcon} />
                  <span className={styles.statusBadge}>{statusFor?.(request.status, request) || request.status}</span>
                  <span className={styles.typeBadge}>{typeFor?.(request.type) || request.type}</span>
                  {lines.length > 1 ? (
                    <span className={styles.miniThumbs}>
                      {lines.slice(0, 3).map((line) => {
                        const thumb = imageFor(line.product?.image);
                        return thumb ? <QueueThumbnail key={line.id} src={thumb} alt={line.product?.name || ''} /> : null;
                      })}
                      <span>{groupCountFor?.(lines.length) || lines.length}</span>
                    </span>
                  ) : null}
                </div>
                <div className={styles.cardInfo}>
                  <div className={styles.requestMeta}><span dir="ltr">{number}</span><span>{dateFor?.(request) || ''}</span></div>
                  <h3>{title}</h3>
                  <p className={styles.store}>{StoreIcon ? <StoreIcon size={15} aria-hidden="true" /> : null}{storeFor?.(request) || ''}<span>{summaryFor?.(request) || ''}</span></p>
                  <div className={styles.cardBottom}>
                    <strong>{summaryFor?.(request) || ''}</strong>
                    <button type="button" className={styles.cardTrigger} onClick={() => openRequest?.(request)} aria-label={openButtonLabel(request)}>
                      {openRequestLabel}{ExternalLinkIcon ? <ExternalLinkIcon size={15} aria-hidden="true" /> : null}
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}

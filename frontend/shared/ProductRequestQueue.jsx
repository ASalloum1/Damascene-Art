// Ported from the approved #86 prototype (commit 24c50983): ProductRequestCardsPrototype.jsx list views
// and the ProductRequestReviewPrototype.jsx type tabs.
import { useState } from 'react';
import { ArrowLeft, ArrowRight, ArrowUpDown, ExternalLink, Inbox, Package, Store } from 'lucide-react';
import { countWords } from './countWords.mjs';
import { groupProductRequests } from './productRequestGroups.js';
import { storeDisplayName } from './storeDisplayName.mjs';
import {
  isLineOpen, isRequestOpen, lineStatusLabel, moneyText, qtyText,
  requestDateText, requestImage, requestStatusLabel, requestTitle, typeLabel,
} from './productRequestLabels.js';
import { lineStatusClass } from './RestockLineSummary.jsx';
import lineStyles from './restockLine.module.css';
import look from './tabLook.module.css';
import { useTabKeys } from './useTabKeys.js';
import './approvedRestockTheme.css';
import styles from './ProductRequestQueue.module.css';

const panelId = (type) => `request-panel-${type}`;
const TYPE_TABS = {
  restock: ['طلبات تعبئة', 'Restock Requests'],
  addition: ['طلبات إضافة', 'Addition Requests'],
  modification: ['طلبات تعديل', 'Edit Requests'],
};

function QueueImage({ src, alt, placeholderClassName, width, height = width }) {
  const [failed, setFailed] = useState(false);
  if (!src || failed) return <span className={placeholderClassName} aria-hidden="true"><Package size={24} /></span>;
  return <img src={src} alt={alt} width={width} height={height} loading="lazy" onError={() => setFailed(true)} />;
}

export default function ProductRequestQueue({
  requests = [],
  lang = 'ar',
  types = ['restock', 'addition', 'modification'],
  // Both read from the address by `requestFilters`; `onFilterChange({ type, status })` writes them back.
  typeFilter,
  statusFilter,
  onFilterChange,
  sortBy,
  onSortByChange,
  readOnly = false,
  openRequest,
  imageFor = (image) => image || '',
  fallbackStoreName = '',
}) {
  const english = lang === 'en';
  const activeType = typeFilter;
  const { listProps, tabProps } = useTabKeys({ active: activeType, onSelect: (type) => onFilterChange({ type: type === 'all' ? undefined : type }), panelId });
  const pool = requests
    .filter((item) => types.includes(item.type))
    .filter((item) => statusFilter === 'all' || isRequestOpen(item))
    .toSorted((left, right) => String(right.created_at || '').localeCompare(String(left.created_at || '')));
  const items = activeType === 'all' ? pool : pool.filter((item) => item.type === activeType);
  const groups = sortBy === 'name' ? groupProductRequests(items, lang) : [];
  const ForwardArrow = english ? ArrowRight : ArrowLeft;
  const triggerLabel = readOnly ? (english ? 'View Details' : 'عرض التفاصيل') : (english ? 'Review Request' : 'مراجعة الطلب');
  const storeName = (item) => storeDisplayName(item.store ?? item.requester?.store, english) || fallbackStoreName;

  function summary(item) {
    if (item.type === 'restock') {
      if (item.lines?.length !== 1) return countWords('item', item.lines?.length ?? 0, lang);
      return item.lines[0].quantity == null ? (english ? 'No qty' : 'بلا كمية') : qtyText(item.lines[0].quantity, english);
    }
    if (item.type === 'addition') return qtyText(item.quantity, english);
    return english ? 'Shared card edit' : 'تعديل بيانات مشتركة';
  }

  function highlight(item) {
    if (item.type !== 'restock') return moneyText(item.proposal?.price ?? item.product?.price ?? item.resolved_product?.price, english);
    const open = item.lines?.filter(isLineOpen).length ?? 0;
    return countWords('openItem', open, english ? 'en' : 'ar');
  }

  return (
    <section className={styles.queue} aria-label={english ? 'Product requests' : 'طلبات المنتجات'} data-approved-theme="">
      <div {...listProps} className={styles.sectionTabs} aria-label={readOnly ? (english ? 'My request types' : 'نوع طلباتي') : (english ? 'Request type' : 'نوع الطلب')}>
        {['all', ...types].map((type) => (
          <button key={type} {...tabProps(type)} id={`request-tab-${type}`}>
            {type === 'all' ? (english ? 'All' : 'الكل') : TYPE_TABS[type][english ? 1 : 0]}
            <span className="centred-digits">{type === 'all' ? pool.length : pool.filter((item) => item.type === type).length}</span>
          </button>
        ))}
      </div>

      <div id={panelId(activeType)} role="tabpanel" aria-labelledby={`request-tab-${activeType}`} className={styles.panel}>
        <div className={styles.filterRow}>
          <div>
            <h2 className={styles.sectionTitle}>{readOnly ? (english ? 'My Submitted Requests' : 'طلباتي المرسلة') : (english ? 'Incoming Requests for Review' : 'الطلبات الواردة للمراجعة')}</h2>
            <p className={styles.sectionSubtitle}>
              {readOnly
                ? (english ? 'Open any card to track per-item status and decisions.' : 'افتح أي بطاقة لمتابعة تفاصيل البنود وحالتها والقرارات.')
                : (english ? 'Open a request card to inspect photos, compare branches, and decide.' : 'افتح بطاقة الطلب لمراجعة الصور والبيانات ومقارنة الفروع واتخاذ القرار.')}
            </p>
          </div>
          <div className={styles.filterControls}>
            <div className={styles.pillGroup} role="group" aria-label={english ? 'Request status' : 'حالة الطلبات'}>
              <button type="button" className={look.chip} aria-pressed={statusFilter === 'open'} onClick={() => onFilterChange({ status: undefined })}>{english ? 'Open Requests' : 'الطلبات المفتوحة'}</button>
              <button type="button" className={look.chip} aria-pressed={statusFilter === 'all'} onClick={() => onFilterChange({ status: 'all' })}>{english ? 'All Statuses' : 'كل الحالات'}</button>
            </div>
            <div className={styles.pillGroup} role="group" aria-label={english ? 'Sort requests' : 'ترتيب الطلبات'}>
              <button type="button" className={look.chip} aria-pressed={sortBy === 'newest'} onClick={() => onSortByChange('newest')}><ArrowUpDown size={13} aria-hidden="true" />{english ? 'Newest First' : 'الأحدث أولاً'}</button>
              <button type="button" className={look.chip} aria-pressed={sortBy === 'name'} onClick={() => onSortByChange('name')}><ArrowUpDown size={13} aria-hidden="true" />{english ? 'Product Name (A–Z)' : 'اسم المنتج (أبجدي)'}</button>
            </div>
          </div>
        </div>

        {sortBy === 'newest' ? (
          <div className={styles.grid}>
            {items.map((item) => {
              const title = requestTitle(item, english);
              const number = item.number || item.id;
              return (
                <article className={styles.card} key={item.id}>
                  <div className={styles.media}>
                    <QueueImage src={imageFor(requestImage(item))} alt={title} placeholderClassName={styles.imagePlaceholder} width={320} height={240} />
                    <span className={styles.badge}>{requestStatusLabel(item, english)}</span>
                    <span className={styles.typeBadge}>{typeLabel(item.type, english)}</span>
                    {item.type === 'restock' && item.lines?.length > 1 ? (
                      <span className={styles.miniThumbs}>
                        {item.lines.slice(0, 3).map((line) => <QueueImage key={line.id} src={imageFor(line.product?.image)} alt={line.product?.name || ''} placeholderClassName={styles.thumbPlaceholder} width={30} />)}
                        <span>{countWords('item', item.lines.length, lang)}</span>
                      </span>
                    ) : null}
                  </div>
                  <div className={styles.cardInfo}>
                    <span className={styles.requestMeta}><span><bdi dir="ltr">{number}</bdi></span><span>{requestDateText(item, english)}</span></span>
                    <h3><bdi>{title}</bdi></h3>
                    {item.proposal?.marketing_scene?.preview_url ? <span className={styles.sceneMeta}>{english ? 'Marketing scene attached' : 'مشهد تسويقي مرفق'}</span> : null}
                    <p className={styles.store}><Store size={15} aria-hidden="true" /><bdi>{storeName(item)}</bdi><span>{summary(item)}</span></p>
                    <div className={styles.cardBottom}>
                      <strong>{highlight(item)}</strong>
                      <button type="button" className={styles.cardTrigger} onClick={() => openRequest(item)} aria-label={`${triggerLabel}: ${title} (${number})`}>
                        {triggerLabel}<ForwardArrow size={16} aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        ) : (
          <div className={styles.alphaGroups}>
            {groups.map((group) => (
              <section key={group.key} className={styles.alphaGroup} aria-label={group.name}>
                <div className={styles.alphaGroupHead}>
                  <div className={styles.groupProduct}>
                    <QueueImage src={imageFor(group.image)} alt={group.name} placeholderClassName={styles.thumbPlaceholder} width={56} />
                    <strong><bdi>{group.name}</bdi></strong>
                  </div>
                  <span className={lineStyles.statusPill}>{countWords('request', group.requests.length, lang)}</span>
                </div>
                <div className={styles.alphaRows}>
                  {group.requests.map((row) => (
                    <div key={row.key} className={styles.alphaRow}>
                      <div className={styles.alphaRowMeta}>
                        <strong><bdi>{storeName(row.request)}</bdi></strong>
                        <span className={styles.alphaRowId}><bdi dir="ltr">{row.requestNumber}</bdi></span>
                        <span className={lineStyles.statusPill}>{typeLabel(row.type, english)}</span>
                        {row.line ? (
                          <>
                            <span className={lineStyles.restockMetric}>
                              {english ? 'Requested' : 'المطلوب'}: <strong>{row.line.quantity == null ? (english ? 'No qty (Manager decides)' : 'بلا كمية (تقدير المدير)') : qtyText(row.line.quantity, english)}</strong>
                            </span>
                            <span className={lineStatusClass(row.line.status)}>{lineStatusLabel(row.line, english)}</span>
                          </>
                        ) : null}
                      </div>
                      <button type="button" className={styles.alphaOpenBtn} onClick={() => openRequest(row.request)}>
                        <ExternalLink size={14} aria-hidden="true" />{english ? 'Open Original Request' : 'فتح الطلب الأصلي'}
                      </button>
                    </div>
                  ))}
                </div>
              </section>
            ))}
          </div>
        )}

        {items.length === 0 ? (
          <div className={styles.empty} role="status">
            <Inbox size={32} aria-hidden="true" />
            <strong>{english ? 'No requests match the current filters.' : 'لا توجد طلبات مطابقة للفلاتر الحالية.'}</strong>
            <p>{statusFilter === 'open'
              ? (english ? 'Switch to All Statuses to view closed and resolved requests.' : 'يمكنك عرض «كل الحالات» لمشاهدة الطلبات المغلقة والمحسومة أيضاً.')
              : (english ? 'Try another request type.' : 'جرّب تغيير نوع الطلب.')}</p>
          </div>
        ) : null}
      </div>
    </section>
  );
}

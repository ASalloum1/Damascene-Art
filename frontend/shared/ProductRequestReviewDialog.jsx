import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, BadgeCheck, Check, CircleAlert, GitMerge, ImagePlus, Info, Maximize2, Package, Plus, RefreshCw, X } from 'lucide-react';
import LoadFailure from './LoadFailure.jsx';
import ProductGalleryGrid from './ProductGalleryGrid.jsx';
import { DescriptionField, OrderLimitField, PriceField, ProductNames } from './ProductIntakeDialog.jsx';
import { focusFirstInvalid } from './focusFirstInvalid.mjs';
import { draftChanged } from './draftChanged.mjs';
import { useUnsavedChanges } from './unsavedChanges.js';
import useProductDraftCheck from './useProductDraftCheck.js';
import productForm from './ProductForm.module.css';
import ProposalGalleryEditor from './ProposalGalleryEditor.jsx';
import { MAX_GALLERY_IMAGES, activeImagesCount, proposalEntriesToImages } from './productGallery.mjs';
import { moneyText, qtyText, requestTitle } from './productRequestLabels.js';
import { impactRows } from './productImpact.mjs';
import { productCode } from './productCode.mjs';
import { storeDisplayName } from './storeDisplayName.mjs';
import styles from './ProductRequestReviewDialog.module.css';
import ui from './ui/controls.module.css';
import { requestChanges } from './requestModel.mjs';
import { changedFieldName, changeText, requestStateBadge } from './requestWords.mjs';
import Badge from './ui/Badge.jsx';
import table from './ui/table.module.css';
import RequestCategoryField, { RequestCategoryLine } from './requestCategory/RequestCategoryField.jsx';
import { requestCategoryPayload, requestCategoryStart } from './requestCategory/requestCategory.mjs';

// Addition and edit review, ported from prototype commit 24c50983
// (ProductRequestCardsPrototype and ProductRequestReviewPrototype). The
// #98 design A (e13c4f18) proposed gallery replaces the separate scene decision: the reviewer
// edits one gallery with «مضافة» / «مطلوب حذفها» tags, a request scene is added into it with
// «إضافة إلى المعرض», and only the link path keeps the separate scene checkbox.

const isActiveScene = (image) => image.source === 'marketing_scene' && image.draftImageId != null && image.reviewChange !== 'removed';

const REASONS = [
  ['المعلومات غير مكتملة', 'Incomplete information'],
  ['المنتج لا يطابق الوصف', 'Item does not match description'],
  ['سبب آخر', 'Other reason'],
];
const OTHER_REASON = REASONS[2][0];
// The Arabic text is what a rejection stores. Requests rejected before #179 hold the second reason's earlier wording.
const STORED_REASONS = [...REASONS, ['الصنف لا يطابق الوصف', REASONS[1][1]]];

const reasonText = (reason, english) => (english ? STORED_REASONS.find(([ar]) => ar === reason)?.[1] || reason : reason);

function Photo({ src, alt }) {
  const [failed, setFailed] = useState(false);
  if (!src || failed) return <span className={styles.imagePlaceholder} aria-hidden="true"><Package size={26} /></span>;
  return <img src={src} alt={alt} width={64} height={64} loading="lazy" onError={() => setFailed(true)} />;
}

/** Latest-request-wins loader; `key` null means nothing to load. */
function useLocationRows(load, key, productId) {
  const [state, setState] = useState({ key: null, rows: null, failed: false });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (key === null) return undefined;
    let stale = false;
    load(productId)
      .then((rows) => { if (!stale) setState({ key, rows, failed: false }); })
      .catch((error) => {
        console.error('ProductRequestReviewDialog.useLocationRows: location stock failed', { productId, status: error?.status });
        if (!stale) setState({ key, rows: null, failed: true });
      });
    return () => { stale = true; };
    // `load` is recreated by the caller on every render; the key identifies the request.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, productId, attempt]);

  const current = state.key === key ? state : { rows: null, failed: false };
  return {
    rows: current.rows,
    failed: current.failed,
    retry: () => { setState({ key: null, rows: null, failed: false }); setAttempt((value) => value + 1); },
  };
}

function ImpactTable({ rows, failed, onRetry, english }) {
  const title = english ? 'Stock Impact by Location' : 'أثر القرار على كل رصيد';
  const before = rows?.reduce((total, row) => total + row.before, 0);
  const after = rows?.reduce((total, row) => total + row.after, 0);
  return (
    <section className={styles.impactPanel} aria-label={title}>
      <div className={styles.sectionHeading}>
        <div><h3>{title}</h3></div>
        {rows ? <span className={styles.totalImpact}>
          <bdi>{before}</bdi>
          {english ? <ArrowRight size={14} aria-hidden="true" /> : <ArrowLeft size={14} aria-hidden="true" />}
          <bdi>{after}</bdi>
        </span> : null}
      </div>
      {failed ? (
        <LoadFailure inPanel compact title={english ? 'Could not load location balances' : 'تعذّر تحميل أرصدة المواقع'} onRetry={onRetry} />
      ) : !rows ? <p className={styles.impactState} role="status">{english ? 'Loading balances…' : 'جارٍ تحميل الأرصدة…'}</p> : <div className={styles.tableScroll}>
        <table className={styles.impactTable} data-num="2 3">
          <thead>
            <tr>
              <th scope="col">{english ? 'Location' : 'المصدر'}</th>
              <th scope="col" aria-label={english ? 'Before Decision' : 'قبل القرار'}>{english ? 'Before' : 'قبل'}<span>{english ? ' Decision' : ' القرار'}</span></th>
              <th scope="col" aria-label={english ? 'After Decision' : 'بعد القرار'}>{english ? 'After' : 'بعد'}<span>{english ? ' Decision' : ' القرار'}</span></th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id}>
                <th scope="row">{row.kind === 'warehouse_grant' ? (english ? 'Warehouse allowance' : 'منحة المستودع') : <bdi>{storeDisplayName(row, english)}</bdi>}</th>
                <td><bdi dir="ltr">{row.before}</bdi></td>
                <td className={row.before !== row.after ? styles.changedQuantity : ''}><bdi dir="ltr">{row.after}</bdi></td>
              </tr>
            ))}
            <tr>
              <th scope="row">{english ? 'Total' : 'المجموع'}</th>
              <td><bdi dir="ltr">{before}</bdi></td>
              <td><bdi dir="ltr">{after}</bdi></td>
            </tr>
          </tbody>
        </table>
      </div>}
    </section>
  );
}

/** What a change request changes on the card, now and as asked (#404). The fields under it stay editable. */
function ChangesTable({ item, english }) {
  const changes = requestChanges(item);
  const title = english ? 'What Changes' : 'ما الذي يتغيّر';
  return (
    <section className={styles.changes} aria-label={title}>
      <h3>{title}</h3>
      {changes.length ? (
        <table className={table.table}>
          <thead><tr>
            <th scope="col">{english ? 'Field' : 'البيان'}</th>
            <th scope="col">{english ? 'Now' : 'الآن'}</th>
            <th scope="col">{english ? 'Asked for' : 'المطلوب'}</th>
          </tr></thead>
          <tbody>{changes.map((change) => {
            const { from, to } = changeText(change, english);
            return (
              <tr key={change.field}>
                <th scope="row">{changedFieldName(change.field, english)}</th>
                <td><bdi>{from}</bdi></td>
                <td><strong><bdi>{to}</bdi></strong></td>
              </tr>
            );
          })}</tbody>
        </table>
      ) : <p>{english ? 'The values asked for are the ones already on the card.' : 'القيم المطلوبة هي نفسها الموجودة على البطاقة الآن.'}</p>}
    </section>
  );
}

function ResolutionPanel({ item, english }) {
  const rejected = item.status === 'rejected';
  if (item.status === 'pending' || item.status === 'processing') {
    return (
      <section className={styles.decisionPanel} role="status">
        <div className={styles.pendingNote}>
          <span className={styles.resolutionIcon}><Info size={19} aria-hidden="true" /></span>
          <div>
            <h3>{english ? 'Pending Review' : 'بانتظار المراجعة'}</h3>
            <p>{english
              ? 'Awaiting review by the Stores Manager or the Online manager. The decision will appear here once reviewed.'
              : 'بانتظار مراجعة مدير المتاجر أو مدير المتجر الإلكتروني. سيظهر القرار وتفاصيله هنا فور الحسم.'}</p>
          </div>
        </div>
      </section>
    );
  }
  const reviewer = item.reviewer?.name || (english ? 'Reviewer' : 'مراجع');
  const separator = english ? ', ' : '، ';
  const resolution = resolutionText(item, english);
  return (
    <section className={`${styles.resolutionPanel} ${rejected ? styles.rejectedResolution : ''}`} role="status">
      <span className={styles.resolutionIcon}>{rejected ? <CircleAlert size={19} aria-hidden="true" /> : <BadgeCheck size={19} aria-hidden="true" />}</span>
      <div>
        <strong>{rejected ? (english ? 'Request Rejected' : 'الطلب مرفوض') : (english ? 'Request Resolved' : 'الطلب محسوم')}</strong>
        <p>
          {english ? 'Resolved by' : 'حسمه'} <bdi>{reviewer}</bdi>
          {resolution ? <>{separator}{resolution}</> : null}
          {item.rejection_reason ? <>{separator}{english ? 'reason' : 'السبب'}: <bdi>{reasonText(item.rejection_reason, english)}</bdi></> : null}.
        </p>
      </div>
    </section>
  );
}

/** How the request was settled, worded as the approved prototype's resolved panel (#130 gap audit row 47). */
function resolutionText(item, english) {
  switch (item.decision) {
    case 'approve':
      return item.type === 'modification'
        ? (english ? 'Proposed edit approved' : 'اعتماد التعديل المقترح')
        : (english ? 'Approved as submitted' : 'اعتماد كما ورد');
    case 'edit': return english ? 'Edited & approved' : 'تعديل واعتماد';
    case 'link': return item.resolved_product ? <>{english ? 'Linked to' : 'ربط بـ'} <bdi dir="ltr">{productCode(item.resolved_product.id)}</bdi></> : null;
    case 'reject': return english ? 'Rejected with reason' : 'رفض مع السبب';
    case 'direct_add': return english ? 'Direct addition' : 'إضافة مباشرة';
    default: return null;
  }
}

function RejectionPanel({ english, reason, note, onReason, onNote, onConfirm, onBack, busy }) {
  const panelRef = useRef(null);
  const selectRef = useRef(null);
  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      panelRef.current?.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth', block: 'center' });
      selectRef.current?.focus({ preventScroll: true });
    });
    return () => window.cancelAnimationFrame(frame);
  }, []);

  return (
    <section ref={panelRef} className={styles.decisionPanel} aria-label={english ? 'Review Decision' : 'قرار المراجعة'}>
      <div className={styles.sectionHeading}>
        <div>
          <h3>{english ? 'Review Decision' : 'قرار المراجعة'}</h3>
          <p>{english ? 'Recorded once and visible to the other reviewer along with its impact.' : 'يُسجَّل القرار مرة واحدة، ويظهر للمراجع الثاني مع أثره.'}</p>
        </div>
      </div>
      <div className={styles.rejectionForm}>
        <label className={productForm.field}>
          <span>{english ? 'Rejection Reason' : 'سبب الرفض'}</span>
          <select name="rejection_reason" ref={selectRef} aria-label={english ? 'Rejection Reason' : 'سبب الرفض'} value={reason} onChange={(event) => onReason(event.target.value)}>
            <option value="">{english ? 'Select a reason' : 'اختر السبب'}</option>
            {REASONS.map(([ar, en]) => <option key={ar} value={ar}>{english ? en : ar}</option>)}
          </select>
        </label>
        {reason === OTHER_REASON && (
          <DescriptionField name="rejection_details" label={english ? 'Rejection reason details' : 'توضيح سبب الرفض'}
            maxLength={2000} value={note} onChange={onNote} />
        )}
        <div className={styles.actionButtons}>
          <button type="button" className={styles.dangerButton} onClick={onConfirm} disabled={busy || !reason || (reason === OTHER_REASON && !note.trim())}>{english ? 'Confirm Rejection' : 'تأكيد الرفض'}</button>
          <button type="button" className={styles.secondaryButton} onClick={onBack} disabled={busy}>{english ? 'Cancel' : 'رجوع'}</button>
        </div>
      </div>
    </section>
  );
}

export default function ProductRequestReviewDialog({
  Modal,
  item,
  english = false,
  readOnly = false,
  theme,
  products = [],
  imageFor = (url) => url,
  loadLocationStock,
  busy = false,
  error = '',
  onDecide,
  onRetryScene,
  onClose,
  onAddSceneToGallery,
  // Staff category options for the #326 category field ({ id, name, name_en, is_active }).
  categories = [],
}) {
  const pending = item.status === 'pending';
  const reviewing = pending && !readOnly;
  const addition = item.type === 'addition';
  const [mode, setMode] = useState(addition && item.product ? 'link' : 'new');
  const [candidateId, setCandidateId] = useState(item.product?.id ?? null);
  const [query, setQuery] = useState('');
  const [photoExpanded, setPhotoExpanded] = useState(false);
  const [photoFailed, setPhotoFailed] = useState(false);
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState('');
  const [note, setNote] = useState('');
  const [approveScene, setApproveScene] = useState(false);
  // Reviewer edits of the proposed gallery: `{ manifest, files }` once the gallery changed.
  const [galleryDraft, setGalleryDraft] = useState(null);
  const [galleryImages, setGalleryImages] = useState(null);
  const [sceneAdding, setSceneAdding] = useState(false);
  const [sceneError, setSceneError] = useState('');
  const [categoryId, setCategoryId] = useState(() => requestCategoryStart(item));
  const [orderLimit, setOrderLimit] = useState('');
  const fields = useRef(null);
  const [refusals, setRefusals] = useState({});
  const [opened] = useState(() => ({
    name_en: '',
    name: item.proposal?.name || item.product?.name || '',
    details: item.proposal?.details || item.product?.details || '',
    price: String(item.proposal?.price ?? item.product?.price ?? ''),
  }));
  const [draft, setDraft] = useState(opened);
  const { errors: fieldErrors, check } = useProductDraftCheck(draft, refusals, { english, fields: ['name', 'price'] });
  const edited = Boolean(orderLimit || reason || note || galleryDraft) || categoryId !== requestCategoryStart(item) || draftChanged(draft, opened);
  const { requestClose } = useUnsavedChanges(edited, onClose);
  function clearRefusal(field) {
    setRefusals((current) => ({ ...current, [field]: undefined }));
  }
  function changeField(field, value) {
    setDraft((current) => ({ ...current, [field]: value }));
    clearRefusal(field);
  }

  const linking = reviewing && addition && mode === 'link';
  // Hosts send `payload.gallery` (JSON string) and `payload.images` (files) as multipart.
  const gallery = Array.isArray(item.proposal?.gallery?.entries) && item.proposal.gallery.entries.length ? item.proposal.gallery : null;
  // A new card has nothing saved to compare against, so its uploads carry no «مضافة» tag.
  const showGalleryChanges = Boolean(item.product);
  const handleGalleryChange = useCallback((submission, images) => {
    setGalleryDraft(submission);
    setGalleryImages(images);
  }, []);
  const proposedImages = useMemo(() => {
    if (!gallery) return [];
    // An approved or rejected request shows a clean gallery: removals are gone and tags are cleared.
    if (!pending) return proposalEntriesToImages(gallery.entries.filter((entry) => !entry.removed), { showChanges: false });
    return proposalEntriesToImages(gallery.entries, { showChanges: showGalleryChanges });
  }, [gallery, pending, showGalleryChanges]);
  const currentGalleryImages = galleryImages ?? proposedImages;
  const sceneInGallery = currentGalleryImages.some(isActiveScene);
  const galleryFull = activeImagesCount(currentGalleryImages) >= MAX_GALLERY_IMAGES;
  const candidate = linking ? products.find((product) => product.id === candidateId) ?? null : null;
  const showFields = reviewing && (!addition || mode === 'new');

  const impactProductId = linking ? candidate?.id ?? null : addition ? null : item.product?.id ?? null;
  // A new card has no balances anywhere yet; linking waits for a chosen card.
  const needsImpact = reviewing && loadLocationStock && (!linking || candidate);
  const stock = useLocationRows(loadLocationStock, needsImpact ? `${item.id}:${impactProductId ?? 'new'}` : null, impactProductId);
  const matches = linking ? products.filter((product) => `${product.id} QR-${productCode(product.id)} ${product.name} ${product.details || ''}`.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase())) : [];

  const title = requestTitle(item, english);
  const image = imageFor(item.proposal?.image || item.product?.image || item.resolved_product?.image);
  const details = item.proposal?.details || item.product?.details || item.resolved_product?.details;
  const scene = item.proposal?.marketing_scene;
  const sceneImage = scene?.preview_url || scene?.image_url;
  // #131 records a waiting publication on the gallery; older requests keep it on the scene.
  const publicationPending = item.proposal?.gallery_publication?.status === 'approved_pending_publication' || scene?.status === 'approved_pending_publication';

  const liveImpact = reviewing && needsImpact ? <ImpactTable
    english={english}
    rows={stock.rows ? impactRows(stock.rows, item.store.id, addition ? Number(item.quantity || 0) : 0) : null}
    failed={stock.failed}
    onRetry={stock.retry}
  /> : null;
  // A resolved request keeps only the requesting store's snapshot.
  const savedImpact = !reviewing && item.impact?.before && item.impact?.after ? <ImpactTable
    english={english}
    rows={[{ id: item.store.id, name: item.store.name, kind: item.store.kind, before: item.impact.before.quantity, after: item.impact.after.quantity }]}
  /> : null;

  function chooseMode(value) {
    setMode(value);
    setCandidateId(null);
  }

  async function decide(decision) {
    if (decision === 'approve' && showFields && Object.keys(check()).length) {
      focusFirstInvalid(fields);
      return;
    }
    const approvingGallery = gallery && decision === 'approve' && showFields;
    const payload = { decision, approve_scene: approvingGallery ? sceneInGallery || publicationPending : approveScene || publicationPending };
    if (approvingGallery && galleryDraft) {
      payload.gallery = JSON.stringify(galleryDraft.manifest);
      payload.images = galleryDraft.files;
    }
    if (decision === 'link') payload.linked_product_id = candidate.id;
    if (decision === 'reject') payload.rejection_reason = reason === OTHER_REASON ? note.trim() : reason;
    if (decision === 'approve' && showFields) {
      payload.name = draft.name.trim();
      payload.details = draft.details.trim();
      payload.price = Number(draft.price);
      if (addition && !item.product) {
        payload.name_en = draft.name_en.trim() || null;
        payload.max_quantity_per_order = orderLimit.trim() || null;
      }
      Object.assign(payload, requestCategoryPayload(item, categoryId));
    }
    const invalid = await onDecide(payload);
    if (invalid) {
      setRefusals(invalid);
      focusFirstInvalid(fields);
    }
  }

  async function addSceneToGallery() {
    setSceneAdding(true);
    setSceneError('');
    try {
      await onAddSceneToGallery?.();
    } catch (sceneAddError) {
      console.error('ProductRequestReviewDialog.addSceneToGallery: scene add failed', { requestId: item.id, status: sceneAddError?.status });
      setSceneError(sceneAddError?.status === 422
        ? (english ? 'The gallery is full. Remove a photo, then add the scene.' : 'المعرض مكتمل. احذف صورة ثم أضف المشهد.')
        : (english ? 'Could not add the scene to the gallery. Try again.' : 'تعذّر إضافة المشهد إلى المعرض. حاول مجدداً.'));
    } finally {
      setSceneAdding(false);
    }
  }

  const rejectButton = <button type="button" className={styles.reject} disabled={busy} onClick={() => setRejecting(true)}><X size={17} aria-hidden="true" />{english ? 'Reject with Reason' : 'رفض مع السبب'}</button>;
  const rejectionPanel = rejecting ? <RejectionPanel english={english} reason={reason} note={note} onReason={setReason} onNote={setNote} onConfirm={() => decide('reject')} onBack={() => setRejecting(false)} busy={busy} /> : null;

  const footerDir = english ? 'ltr' : 'rtl';
  const footerContext = addition ? <div className={styles.footerContext}>
    <strong><bdi>{storeDisplayName(item.store, english)}</bdi></strong>
    <span>{linking && !candidate
      ? (english ? 'Select the existing product to link' : 'اختر المنتج الذي ستُضاف كميته إلى هذا المتجر')
      : (english ? `Add ${qtyText(item.quantity, true)} to this site only` : `إضافة ${qtyText(item.quantity, false, { afterPreposition: true })} إلى رصيد هذا المتجر فقط`)}</span>
  </div> : null;

  const categoryField = <RequestCategoryField item={item} categories={categories} value={categoryId} error={fieldErrors.category_id}
    onChange={(value) => { setCategoryId(value); clearRefusal('category_id'); }} english={english} theme={theme} />;

  const footer = !reviewing ? null : rejecting ? (
    <div className={`${styles.footer} ${styles.rejectFooter}`} dir={footerDir}>
      <span className={styles.footerHint}><CircleAlert size={16} aria-hidden="true" />{english ? 'Choose a rejection reason above to confirm, or cancel to go back.' : 'اختر سبب الرفض في النموذج أعلاه للتأكيد، أو اضغط إلغاء للرجوع.'}</span>
      <button type="button" className={styles.secondary} onClick={() => setRejecting(false)}>{english ? 'Cancel & Go Back' : 'إلغاء والرجوع'}</button>
    </div>
  ) : (
    <div className={`${styles.footer} ${linking ? styles.linkingFooter : styles.decisionFooter} ${addition ? '' : styles.modificationFooter}`} dir={footerDir}>
      {footerContext}
      {linking ? <div className={styles.linkDecisionButtons}>
        {rejectButton}
        <button type="button" className={styles.primary} disabled={busy || !candidate} onClick={() => decide('link')}><GitMerge size={17} aria-hidden="true" />{english ? 'Confirm Link & Add Stock' : 'تأكيد الربط وإضافة الكمية'}</button>
      </div> : <div className={styles.footerActions}>
        <button type="button" className={styles.primary} disabled={busy} onClick={() => decide('approve')}><Check size={17} aria-hidden="true" />{english ? 'Approve' : 'قبول'}</button>
        {rejectButton}
      </div>}
    </div>
  );

  const heading = readOnly ? (english ? 'Request Details' : 'تفاصيل الطلب') : (english ? 'Review Request' : 'مراجعة الطلب');

  return (
    <Modal isOpen onClose={busy ? undefined : requestClose} title={<>{heading} <bdi dir="ltr">{item.number}</bdi></>} size="xl" variant="approved-restock" theme={theme} dir={english ? 'ltr' : 'rtl'} closeLabel={english ? 'Close' : 'إغلاق'} footer={footer}>
      <div className={styles.review} dir={english ? 'ltr' : 'rtl'} lang={english ? 'en' : 'ar'} data-edited={edited}>
        {error ? <p className={styles.error} role="alert">{error}</p> : null}
        <div className={`${styles.summary} ${photoExpanded ? styles.summaryExpanded : ''}`}>
          {image && !photoFailed ? (
            <button type="button" className={styles.photoPreview} aria-expanded={photoExpanded} onClick={() => setPhotoExpanded((value) => !value)} aria-label={photoExpanded ? (english ? 'Shrink photo' : 'تصغير صورة المنتج') : (english ? 'Expand photo' : 'تكبير صورة المنتج')}>
              <img src={image} alt={title} onError={() => { setPhotoFailed(true); setPhotoExpanded(false); }} />
              <span><Maximize2 size={13} aria-hidden="true" />{photoExpanded ? (english ? 'Shrink Photo' : 'تصغير الصورة') : (english ? 'Zoom Photo' : 'تكبير الصورة')}</span>
            </button>
          ) : <Photo alt="" />}
          <div>
            <Badge {...requestStateBadge(item, item.status, english)} />
            <h3><bdi>{title}</bdi></h3>
            <p>{english ? 'Submitted by' : 'المتجر المقدّم'}: <strong><bdi>{storeDisplayName(item.store, english)}</bdi></strong></p>
            {addition ? <p>{english ? 'Quantity to add' : 'الكمية المطلوب إضافتها'}: {qtyText(item.quantity, english)}</p> : null}
            {reviewing ? null : <RequestCategoryLine item={item} english={english} />}
            {details ? <p><bdi>{details}</bdi></p> : null}
          </div>
        </div>

        {pending && !addition ? <ChangesTable item={item} english={english} /> : null}

        {gallery && (pending || readOnly) && !(reviewing && linking) ? (readOnly || !pending ? <ProductGalleryGrid
          images={proposedImages}
          readOnly
          english={english}
          productName={title}
          title={addition
            ? (english ? 'Submitted Product Photos' : 'صور الطلب المرفوعة')
            : pending ? (english ? 'Proposed Photos' : 'الصور المقترحة') : (english ? 'Proposed / Approved Photos' : 'الصور المقترحة / المعتمدة')}
        /> : <ProposalGalleryEditor
          baseFingerprint={gallery.base_fingerprint ?? null}
          baseRevision={gallery.revision ?? 0}
          initialEntries={gallery.entries}
          showChanges={showGalleryChanges}
          onChange={handleGalleryChange}
          busy={busy || sceneAdding}
          productName={title}
          heading={addition
            ? (english ? 'Submitted Product Photos' : 'صور الطلب المرفوعة')
            : (english ? 'Proposed Photos (Editable before Approval)' : 'الصور المقترحة (قابلة للتعديل قبل الاعتماد)')}
        />) : null}
        {gallery && !pending && !readOnly ? <ProductGalleryGrid
          images={proposedImages}
          readOnly
          english={english}
          productName={title}
          title={english ? 'Proposed / Approved Photos' : 'الصور المقترحة / المعتمدة'}
        /> : null}

        {gallery && reviewing && !linking && scene?.status === 'pending' && !sceneInGallery ? <section className={styles.sceneAttachment} aria-label={english ? 'Attached marketing scene' : 'المشهد التسويقي المرفق'}>
          <div>
            <h3>{english ? 'Attached Marketing Scene' : 'المشهد التسويقي المرفق'}</h3>
            <p>{galleryFull
              ? (english ? 'Remove a photo above to make room, then add the scene to the gallery.' : 'احذف صورة من المعرض أعلاه لإفساح مكان، ثم أضف المشهد إليه.')
              : (english ? 'Add the scene to the proposed gallery to approve it with the photos; it never becomes primary on its own.' : 'أضف المشهد إلى المعرض المقترح ليُعتمد مع الصور، ولن يصبح أساسياً تلقائياً.')}</p>
            {sceneError ? <p className={styles.error} role="alert">{sceneError}</p> : null}
            <button type="button" className={styles.secondaryButton} disabled={busy || sceneAdding || galleryFull || !onAddSceneToGallery} onClick={addSceneToGallery}>
              <ImagePlus size={14} aria-hidden="true" />{sceneAdding ? (english ? 'Adding…' : 'جارٍ الإضافة…') : (english ? 'Add to gallery' : 'إضافة إلى المعرض')}
            </button>
          </div>
          {sceneImage ? <img src={imageFor(sceneImage)} alt={`${english ? 'Marketing scene for request' : 'المشهد التسويقي للطلب'} ${item.number}`} /> : null}
        </section> : null}

        {scene && (!gallery || publicationPending || (!reviewing && scene.status === 'pending' && !sceneInGallery)) ? <section className={`${styles.sceneAttachment} ${sceneImage ? '' : styles.sceneTextOnly}`} aria-label={english ? 'Attached marketing scene' : 'المشهد التسويقي المرفق'}>
          <div>
            <h3>{english ? 'Attached Marketing Scene' : 'المشهد التسويقي المرفق'}</h3>
            <p>{scene.status === 'approved'
              ? (english ? 'The marketing scene was added to the product gallery.' : 'أُضيف المشهد التسويقي إلى معرض المنتج.')
              : publicationPending
                ? (english ? 'The request was approved, but the scene is waiting to publish. Its image is saved for a retry.' : 'اعتمد الطلب، لكن المشهد ينتظر النشر. بقيت صورته محفوظة للمحاولة مجدداً.')
                : scene.status === 'not_approved' || scene.status === 'rejected'
                  ? (english ? 'The marketing scene was not approved.' : 'لم يُعتمد المشهد التسويقي.')
                  : (english ? 'Review alongside product photo before deciding.' : 'راجعه مع صورة المنتج قبل اتخاذ القرار.')}</p>
            {reviewing && !gallery && scene.status === 'pending' ? <label className={styles.sceneApproval}>
              <input type="checkbox" aria-label={`${english ? 'Approve the scene and add it to the product gallery' : 'اعتماد المشهد وإضافته إلى معرض المنتج'} ${item.number}`} checked={approveScene} onChange={(event) => setApproveScene(event.target.checked)} />
              {english ? 'Approve the scene and add it to the product gallery' : 'اعتماد المشهد وإضافته إلى معرض المنتج'}
            </label> : null}
            {!readOnly && publicationPending && onRetryScene ? <button type="button" className={styles.secondaryButton} disabled={busy} onClick={onRetryScene}><RefreshCw size={14} aria-hidden="true" />{english ? 'Retry scene publishing' : 'إكمال نشر المشهد'}</button> : null}
          </div>
          {sceneImage ? <img src={imageFor(sceneImage)} alt={`${english ? 'Marketing scene for request' : 'المشهد التسويقي للطلب'} ${item.number}`} /> : null}
        </section> : null}

        {reviewing && addition ? <>
          <div className={styles.choices} role="group" aria-label={english ? 'Handling mode' : 'طريقة معالجة الطلب'}>
            <button type="button" disabled={Boolean(item.product)} aria-pressed={mode === 'new'} onClick={() => chooseMode('new')}>
              <Plus size={20} aria-hidden="true" />
              <span><strong>{english ? 'Add New Product' : 'إضافة منتج جديد'}</strong><small>{english ? 'New shared catalog card' : 'بطاقة جديدة في الكتالوج المشترك'}</small></span>
              {mode === 'new' ? <Check size={17} aria-hidden="true" /> : null}
            </button>
            <button type="button" aria-pressed={mode === 'link'} onClick={() => chooseMode('link')}>
              <GitMerge size={20} aria-hidden="true" />
              <span><strong>{english ? 'Link to Existing Product' : 'ربط بمنتج موجود'}</strong><small>{english ? 'Same item, add to site stock' : 'نفس المنتج، مع إضافة رصيد المتجر'}</small></span>
              {mode === 'link' ? <Check size={17} aria-hidden="true" /> : null}
            </button>
          </div>
          {linking ? <section className={styles.linkSection} aria-label={english ? 'Select existing product' : 'اختيار المنتج الموجود'}>
            <h3>{english ? 'Search and select matching product' : 'ابحث عن المنتج المطابق واختره'}</h3>
            <label>
              {english ? 'Search catalog' : 'البحث في الكتالوج'}
              <input className={ui.field} type="search" name="catalog_search" autoComplete="off" dir="auto" value={query} onChange={(event) => setQuery(event.target.value)} placeholder={english ? 'Name, number, or details…' : 'اسم المنتج أو رقمه أو مواصفاته…'} />
            </label>
            <div className={styles.results}>
              {matches.map((product) => (
                <button type="button" key={product.id} aria-pressed={candidate?.id === product.id} onClick={() => setCandidateId(product.id)}>
                  <Photo src={imageFor(product.image)} alt="" />
                  <span>
                    <strong><bdi>{product.name}</bdi></strong>
                    <small><bdi dir="ltr">{productCode(product.id)}</bdi> · <bdi dir="ltr">{moneyText(product.price, english)}</bdi></small>
                    {product.details ? <small><bdi>{product.details}</bdi></small> : null}
                  </span>
                  {candidate?.id === product.id ? <Check className={styles.selectedCheck} size={20} aria-hidden="true" /> : null}
                </button>
              ))}
              {!matches.length ? <p role="status">{english ? 'No matching products.' : 'لا توجد منتجات مطابقة.'}</p> : null}
            </div>
            {gallery && scene?.status === 'pending' ? <section className={styles.sceneAttachment} aria-label={english ? 'Attached marketing scene' : 'المشهد التسويقي المرفق'}>
              <div>
                <h3>{english ? 'Attached Marketing Scene' : 'المشهد التسويقي المرفق'}</h3>
                <p>{english
                  ? 'Linking keeps the existing card photos and primary. The scene is appended only if you choose it.'
                  : 'الربط يُبقي صور البطاقة الموجودة وصورتها الأساسية كما هي. لا يُضاف المشهد إلا إذا اخترته.'}</p>
                <label className={styles.sceneApproval}>
                  <input type="checkbox" aria-label={`${english ? 'Approve the scene and add it to the product gallery' : 'اعتماد المشهد وإضافته إلى معرض المنتج'} ${item.number}`} checked={approveScene} onChange={(event) => setApproveScene(event.target.checked)} />
                  {english ? 'Approve the scene and add it to the product gallery' : 'اعتماد المشهد وإضافته إلى معرض المنتج'}
                </label>
              </div>
              {sceneImage ? <img src={imageFor(sceneImage)} alt={`${english ? 'Marketing scene for request' : 'المشهد التسويقي للطلب'} ${item.number}`} /> : null}
            </section> : null}
            {liveImpact}
          </section> : null}
        </> : null}

        {showFields ? <>
          <section className={styles.productFields} aria-label={addition ? (english ? 'Proposed Card Details' : 'بيانات البطاقة المقترحة') : (english ? 'Values After Decision' : 'القيم بعد القرار')}>
            <div className={styles.sectionHeading}>
              <div>
                <h3>{addition ? (english ? 'Proposed Card Details' : 'بيانات البطاقة المقترحة') : (english ? 'Values After Decision' : 'القيم بعد القرار')}</h3>
                <p>{english ? 'Adjust values here if needed, then approve in the same decision.' : 'عدّل القيم هنا إذا لزم الأمر، ثم اعتمدها بالقرار نفسه.'}</p>
              </div>
            </div>
            <fieldset ref={fields} className={styles.fieldsGrid} disabled={rejecting}>
              <div className={addition ? styles.namePair : undefined}>
                <ProductNames nameLabel={english ? 'Product Name' : 'اسم البطاقة'} draft={draft} english={english}
                  withEnglishName={addition} busy={busy}
                  errors={fieldErrors} change={changeField} />
              </div>
              {addition && (
                <>
                  <div>{categoryField}</div>
                  <OrderLimitField english={english} busy={busy} value={orderLimit} error={fieldErrors.max_quantity_per_order}
                    onChange={(value) => { setOrderLimit(value); clearRefusal('max_quantity_per_order'); }} />
                </>
              )}
              <PriceField label={english ? 'Price' : 'السعر'} className={addition ? `${productForm.field} ${styles.fieldWide}` : undefined}
                value={draft.price} error={fieldErrors.price} onChange={(price) => changeField('price', price)} />
              <DescriptionField label={english ? 'Specifications' : 'المواصفات'} className={`${productForm.field} ${styles.fieldWide}`}
                value={draft.details} error={fieldErrors.details} onChange={(details) => changeField('details', details)} />
              {!addition && categoryField}
            </fieldset>
          </section>
          {liveImpact}
        </> : null}

        {reviewing ? rejectionPanel : <><ResolutionPanel item={item} english={english} />{savedImpact}</>}
      </div>
    </Modal>
  );
}

/** Accepted product-request review prototype extended for Issue #86: multi-item restock requests, branch comparison, type/status filters, and alphabetical product sort. */
import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, BadgeCheck, CircleAlert, Info, RotateCcw } from 'lucide-react';
import styles from './ProductRequestReviewPrototype.module.css';
import ProductRequestCardsPrototype from './ProductRequestCardsPrototype.jsx';
import { isRequestOpen } from './productRequestPrototypeState.js';
import { displayDetails, displayName, displaySite } from './qrLabelPrototypeUtils.jsx';
import {
  MAX_PRODUCT_IMAGES,
  diffProposalImagesAgainstCard,
  finalizeReviewedImages,
  makePrototypeImage,
  mergeSceneIntoImages,
  normalizeImages,
  primaryImageOf,
} from './productMultiImagesPrototypeData.js';
import vaseSource from '../assets/marketing-vase-source-prototype.png';
import platePhoto from '../assets/product-catalog-demo.png';
import mosaicPhoto from '../assets/mosaic-box-prototype.png';
import vaseScene from '../assets/marketing-vase-scene-prototype.png';
import mosaicScene from '../assets/marketing-mosaic-scene-prototype.png';

const REVIEWERS = ['مدير المتاجر', 'مدير الأونلاين'];
const LOCATIONS = ['الميدان', 'باب توما', 'الأونلاين', 'المستودع'];

function initialCatalog() {
  return [
    {
      id: 'DA-331',
      kind: 'catalog',
      family: 'copper-tray',
      name: 'صينية نحاس مطروقة',
      price: 180,
      details: 'نحاس أحمر، قطر 28 سم',
      image: platePhoto,
      images: [
        makePrototypeImage({ id: 'da331-1', url: platePhoto, isPrimary: true, sortOrder: 0, source: 'uploaded', name: 'الوجه الأمامي للصينية', nameEn: 'Tray front view', fileSizeBytes: 2723515 }),
        makePrototypeImage({ id: 'da331-2', url: mosaicPhoto, isPrimary: false, sortOrder: 1, source: 'uploaded', name: 'تفصيل الحفر اليدوي', nameEn: 'Hand engraving detail', fileSizeBytes: 676011 }),
      ],
      stockByLocation: { الميدان: 1, 'باب توما': 7, الأونلاين: 1, المستودع: 2 },
      salesByPeriod: {
        '7d': { الميدان: 3, 'باب توما': 1, الأونلاين: 2, المستودع: 0 },
        '30d': { الميدان: 11, 'باب توما': 2, الأونلاين: 6, المستودع: 0 },
        '90d': { الميدان: 29, 'باب توما': 6, الأونلاين: 17, المستودع: 0 },
      },
    },
    {
      id: 'DA-412',
      kind: 'catalog',
      family: 'copper-tray',
      name: 'صحن نحاس مزخرف',
      price: 65,
      details: 'نقش هندسي دمشقي، قطر 22 سم',
      image: platePhoto,
      images: [
        makePrototypeImage({ id: 'da412-1', url: platePhoto, isPrimary: true, sortOrder: 0, source: 'uploaded', name: 'صحن نحاس مزخرف', nameEn: 'Engraved copper plate', fileSizeBytes: 2723515 }),
      ],
      stockByLocation: { الميدان: 0, 'باب توما': 1, الأونلاين: 0, المستودع: 0 },
      salesByPeriod: {
        '7d': { الميدان: 4, 'باب توما': 2, الأونلاين: 2, المستودع: 0 },
        '30d': { الميدان: 14, 'باب توما': 6, الأونلاين: 7, المستودع: 0 },
        '90d': { الميدان: 38, 'باب توما': 18, الأونلاين: 21, المستودع: 0 },
      },
    },
    {
      id: 'DA-318',
      kind: 'catalog',
      family: 'jasmine-incense',
      name: 'مبخرة نحاس مزخرفة',
      price: 230,
      details: 'نحاس أصفر، ارتفاع 18 سم، زخرفة يدوية',
      image: platePhoto,
      images: [
        makePrototypeImage({ id: 'da318-1', url: platePhoto, isPrimary: true, sortOrder: 0, source: 'uploaded', name: 'مبخرة نحاس مزخرفة', nameEn: 'Ornate copper burner', fileSizeBytes: 1850000 }),
        makePrototypeImage({ id: 'da318-2', url: vaseSource, isPrimary: false, sortOrder: 1, source: 'uploaded', name: 'زاوية جانبية', nameEn: 'Side angle', fileSizeBytes: 1916120 }),
      ],
      stockByLocation: { الميدان: 2, 'باب توما': 3, الأونلاين: 0, المستودع: 5 },
      salesByPeriod: {
        '7d': { الميدان: 1, 'باب توما': 1, الأونلاين: 1, المستودع: 0 },
        '30d': { الميدان: 4, 'باب توما': 3, الأونلاين: 2, المستودع: 0 },
        '90d': { الميدان: 12, 'باب توما': 9, الأونلاين: 6, المستودع: 0 },
      },
    },
    {
      id: 'DA-518',
      kind: 'catalog',
      family: 'mosaic-box',
      name: 'صندوق موزاييك يدوي',
      price: 95,
      details: 'خشب زيتون، تطعيم فسيفساء يدوية',
      image: mosaicPhoto,
      images: [
        makePrototypeImage({ id: 'da518-1', url: mosaicPhoto, isPrimary: true, sortOrder: 0, source: 'uploaded', name: 'صندوق موزاييك يدوي', nameEn: 'Handcrafted mosaic box', fileSizeBytes: 676011 }),
        makePrototypeImage({ id: 'da518-2', url: mosaicScene, isPrimary: false, sortOrder: 1, source: 'marketing_scene', name: 'مشهد تسويقي معتمد', nameEn: 'Approved marketing scene', fileSizeBytes: 2760951 }),
      ],
      stockByLocation: { الميدان: 5, 'باب توما': 1, الأونلاين: 0, المستودع: 4 },
      salesByPeriod: {
        '7d': { الميدان: 2, 'باب توما': 1, الأونلاين: 1, المستودع: 0 },
        '30d': { الميدان: 5, 'باب توما': 4, الأونلاين: 3, المستودع: 0 },
        '90d': { الميدان: 16, 'باب توما': 11, الأونلاين: 9, المستودع: 0 },
      },
    },
    {
      id: 'DA-604',
      kind: 'catalog',
      family: 'glass-vase',
      name: 'مزهرية زجاج منفوخ',
      price: 120,
      details: 'زجاج أزرق منفوخ يدوياً، بطوق بلون العسل',
      image: vaseSource,
      images: [
        makePrototypeImage({ id: 'da604-1', url: vaseSource, isPrimary: true, sortOrder: 0, source: 'uploaded', name: 'لقطة الاستوديو للمزهرية', nameEn: 'Vase studio shot', fileSizeBytes: 1916120 }),
        makePrototypeImage({ id: 'da604-2', url: vaseScene, isPrimary: false, sortOrder: 1, source: 'marketing_scene', name: 'مشهد تسويقي معتمد', nameEn: 'Approved marketing scene', fileSizeBytes: 2433172 }),
        makePrototypeImage({ id: 'da604-3', url: platePhoto, isPrimary: false, sortOrder: 2, source: 'uploaded', name: 'تفصيل الزجاج والطوق', nameEn: 'Glass rim detail', fileSizeBytes: 2723515 }),
      ],
      stockByLocation: { الميدان: 1, 'باب توما': 4, الأونلاين: 2, المستودع: 0 },
      salesByPeriod: {
        '7d': { الميدان: 2, 'باب توما': 0, الأونلاين: 1, المستودع: 0 },
        '30d': { الميدان: 6, 'باب توما': 1, الأونلاين: 4, المستودع: 0 },
        '90d': { الميدان: 18, 'باب توما': 3, الأونلاين: 12, المستودع: 0 },
      },
    },
  ].map((card) => ({ ...card, locations: LOCATIONS }));
}

function emptyStock() {
  return Object.fromEntries(LOCATIONS.map((location) => [location, 0]));
}

const ADD_203_IMAGES = [
  makePrototypeImage({ id: 'add203-scene', url: vaseScene, isPrimary: true, sortOrder: 0, source: 'marketing_scene', name: 'مشهد تسويقي مرفق', nameEn: 'Attached marketing scene', fileSizeBytes: 1842310 }),
  makePrototypeImage({ id: 'add203-1', url: platePhoto, isPrimary: false, sortOrder: 1, source: 'uploaded', name: 'لقطة أمامية للمبخرة', nameEn: 'Front view', fileSizeBytes: 2723515 }),
  makePrototypeImage({ id: 'add203-2', url: mosaicPhoto, isPrimary: false, sortOrder: 2, source: 'uploaded', name: 'تفصيل النقش اليدوي', nameEn: 'Hand engraving detail', fileSizeBytes: 676011 }),
  makePrototypeImage({ id: 'add203-3', url: vaseSource, isPrimary: false, sortOrder: 3, source: 'uploaded', name: 'زاوية جانبية في الإضاءة', nameEn: 'Side lighting angle', fileSizeBytes: 1916120 }),
];

const EDIT_037_IMAGES = [
  makePrototypeImage({ id: 'edit037-1', url: vaseSource, isPrimary: true, sortOrder: 0, source: 'uploaded', name: 'لقطة جديدة مقترحة', nameEn: 'New proposed angle', fileSizeBytes: 1916120, reviewChange: 'added' }),
  makePrototypeImage({ id: 'edit037-2', url: platePhoto, isPrimary: false, sortOrder: 1, source: 'uploaded', name: 'الوجه الأمامي للصينية', nameEn: 'Tray front view', fileSizeBytes: 2723515 }),
  makePrototypeImage({ id: 'edit037-3', url: mosaicPhoto, isPrimary: false, sortOrder: 2, source: 'uploaded', name: 'تفصيل الحفر اليدوي', nameEn: 'Hand engraving detail', fileSizeBytes: 676011, reviewChange: 'removed' }),
];

function createInitialRequests() {
  return [
    {
      id: 'REP-041',
      type: 'restock',
      store: 'الميدان',
      submittedAt: 'اليوم، 11:15',
      submittedAtEn: 'Today, 11:15',
      createdOrder: 100,
      lines: [
        {
          lineId: 'REP-041-1',
          productId: 'DA-331',
          productName: 'صينية نحاس مطروقة',
          requestedQty: null,
          transferredQty: 0,
          receivedQty: 0,
          closedRemainder: 0,
          status: 'open',
          closeReason: '',
          transferIds: [],
        },
        {
          lineId: 'REP-041-2',
          productId: 'DA-412',
          productName: 'صحن نحاس مزخرف',
          requestedQty: 5,
          transferredQty: 0,
          receivedQty: 0,
          closedRemainder: 0,
          status: 'open',
          closeReason: '',
          transferIds: [],
        },
      ],
    },
    {
      id: 'REP-040',
      type: 'restock',
      store: 'الأونلاين',
      submittedAt: 'اليوم، 10:50',
      submittedAtEn: 'Today, 10:50',
      createdOrder: 90,
      lines: [
        {
          lineId: 'REP-040-1',
          productId: 'DA-331',
          productName: 'صينية نحاس مطروقة',
          requestedQty: 3,
          transferredQty: 0,
          receivedQty: 0,
          closedRemainder: 0,
          status: 'open',
          closeReason: '',
          transferIds: [],
        },
      ],
    },
    {
      id: 'ADD-203',
      type: 'addition',
      family: 'jasmine-incense',
      status: 'pending',
      store: 'الميدان',
      quantity: 3,
      productName: 'مبخرة نحاسية بنقش الياسمين',
      productNameEn: 'Jasmine Engraved Copper Incense Burner',
      price: 240,
      details: 'نحاس أصفر، ارتفاع 18 سم، زخرفة ياسمين',
      detailsEn: 'Yellow copper, 18 cm height, jasmine engraving',
      image: vaseScene,
      images: ADD_203_IMAGES,
      sceneImage: vaseScene,
      submittedAt: 'اليوم، 09:24',
      submittedAtEn: 'Today, 09:24',
      createdOrder: 80,
    },
    {
      id: 'EDIT-037',
      type: 'modification',
      status: 'pending',
      store: 'باب توما',
      productId: 'DA-331',
      productName: 'صينية نحاس مطروقة',
      productNameEn: 'Hammered Copper Tray',
      image: vaseSource,
      images: EDIT_037_IMAGES,
      proposal: {
        name: 'صينية نحاسية مطروقة',
        nameEn: 'Hammered Copper Tray',
        price: 195,
        details: 'نحاس أصفر مطروق، قطر 28 سم',
        detailsEn: 'Hand-hammered copper, 28 cm diameter',
        images: EDIT_037_IMAGES,
      },
      submittedAt: 'اليوم، 10:46',
      submittedAtEn: 'Today, 10:46',
      createdOrder: 75,
    },
    {
      id: 'REP-039',
      type: 'restock',
      store: 'باب توما',
      submittedAt: 'أمس، 16:20',
      submittedAtEn: 'Yesterday, 16:20',
      createdOrder: 60,
      lines: [
        {
          lineId: 'REP-039-1',
          productId: 'DA-518',
          productName: 'صندوق موزاييك يدوي',
          requestedQty: 5,
          transferredQty: 3,
          receivedQty: 3,
          closedRemainder: 0,
          status: 'partial',
          closeReason: '',
          transferIds: ['TR-0201'],
        },
        {
          lineId: 'REP-039-2',
          productId: 'DA-604',
          productName: 'مزهرية زجاج منفوخ',
          requestedQty: 2,
          transferredQty: 0,
          receivedQty: 0,
          closedRemainder: 0,
          status: 'awaiting_purchase',
          closeReason: '',
          transferIds: [],
        },
      ],
    },
    {
      id: 'REP-035',
      type: 'restock',
      store: 'الميدان',
      submittedAt: 'قبل 3 أيام',
      submittedAtEn: '3 days ago',
      createdOrder: 40,
      lines: [
        {
          lineId: 'REP-035-1',
          productId: 'DA-318',
          productName: 'مبخرة نحاس مزخرفة',
          requestedQty: 4,
          transferredQty: 2,
          receivedQty: 2,
          closedRemainder: 2,
          status: 'closed_partial',
          closeReason: 'المتبقي متوقف مؤقتاً من الورشة',
          closeReasonEn: 'Remainder temporarily paused by workshop',
          transferIds: ['TR-0194'],
        },
      ],
    },
  ];
}

function createInitialDrafts() {
  return {
    'ADD-203': {
      name: 'مبخرة نحاسية بنقش الياسمين',
      nameEn: 'Jasmine Engraved Copper Incense Burner',
      price: '240',
      details: 'نحاس أصفر، ارتفاع 18 سم، زخرفة ياسمين',
      detailsEn: 'Yellow copper, 18 cm height, jasmine engraving',
      images: normalizeImages(ADD_203_IMAGES),
    },
    'EDIT-037': {
      name: 'صينية نحاسية مطروقة',
      nameEn: 'Hammered Copper Tray',
      price: '195',
      details: 'نحاس أصفر مطروق، قطر 28 سم',
      detailsEn: 'Hand-hammered copper, 28 cm diameter',
      images: normalizeImages(EDIT_037_IMAGES),
    },
  };
}

function quantity(value) {
  return String(value ?? 0);
}

function localizeReviewer(name, isEn) {
  if (!name) return '';
  if (isEn) {
    if (name === 'مدير المتاجر') return 'Stores Manager';
    if (name === 'مدير الأونلاين') return 'Online Manager';
    return name;
  }
  if (name === 'Stores Manager') return 'مدير المتاجر';
  if (name === 'Online Manager') return 'مدير الأونلاين';
  return name;
}

function localizeResolution(resolution, isEn) {
  if (!resolution || !isEn) return resolution;
  if (resolution.startsWith('ربط بـ ')) return `Linked to ${resolution.slice('ربط بـ '.length)}`;
  const map = {
    'تعديل واعتماد': 'Edited & approved',
    'اعتماد كما ورد': 'Approved as submitted',
    'اعتماد التعديل المقترح': 'Proposed edit approved',
    'رفض مع السبب': 'Rejected with reason',
    'إضافة مباشرة': 'Direct addition',
  };
  return map[resolution] || resolution;
}

function localizeRejectionReason(reason, isEn) {
  if (!reason || !isEn) return reason;
  const map = {
    'المعلومات غير مكتملة': 'Incomplete information',
    'الصنف لا يطابق الوصف': 'Item does not match description',
    'سبب آخر': 'Other reason',
  };
  return map[reason] || reason;
}

function ProductFields({ request, draft, card, editable, onChange, lang = 'ar' }) {
  if (!request || request.type === 'restock') return null;
  const isEn = lang === 'en';
  const nameField = isEn && draft.nameEn !== undefined ? 'nameEn' : 'name';
  const detailsField = isEn && draft.detailsEn !== undefined ? 'detailsEn' : 'details';
  const nameValue = editable
    ? (isEn ? (draft.nameEn ?? draft.name) : draft.name)
    : (card ? displayName(card, lang) : (isEn ? (draft.nameEn ?? draft.name) : draft.name));
  const detailsValue = editable
    ? (isEn ? (draft.detailsEn ?? draft.details) : draft.details)
    : (card ? displayDetails(card, lang) : (isEn ? (draft.detailsEn ?? draft.details) : draft.details));
  return (
    <section className={styles.productFields} aria-labelledby="review-fields-title">
      <div className={styles.sectionHeading}>
        <div>
          <h3 id="review-fields-title">
            {request.type === 'addition'
              ? (isEn ? 'Proposed Card Details' : 'بيانات البطاقة المقترحة')
              : (isEn ? 'Values After Decision' : 'القيم بعد القرار')}
          </h3>
          {request.type === 'addition' && (
            <p>
              {editable
                ? (isEn ? 'Adjust values here if needed, then approve in the same decision.' : 'عدّل القيم هون إذا لزم، ثم اعتمدها بنفس القرار.')
                : (isEn ? 'Values finalized when the request was resolved.' : 'القيم التي حُسم عليها الطلب.')}
            </p>
          )}
        </div>
      </div>
      <div className={styles.fieldsGrid}>
        <label className={styles.field}>
          <span>{isEn ? 'Product Name' : 'اسم البطاقة'}</span>
          <input
            aria-label={isEn ? 'Product Name' : 'اسم البطاقة'}
            value={nameValue || ''}
            disabled={!editable}
            onChange={(e) => onChange(nameField, e.target.value)}
          />
        </label>
        <label className={styles.field}>
          <span>{isEn ? 'Price' : 'السعر'}</span>
          <span className={styles.priceInput}>
            <input
              aria-label={isEn ? 'Price' : 'السعر'}
              type="number"
              min="0"
              step="1"
              value={editable ? draft.price : card?.price ?? draft.price}
              disabled={!editable}
              onChange={(e) => onChange('price', e.target.value)}
            />
            <span>$</span>
          </span>
        </label>
        <label className={`${styles.field} ${styles.fieldWide}`}>
          <span>{isEn ? 'Specifications' : 'المواصفات'}</span>
          <textarea
            aria-label={isEn ? 'Specifications' : 'المواصفات'}
            rows="2"
            value={detailsValue || ''}
            disabled={!editable}
            onChange={(e) => onChange(detailsField, e.target.value)}
          />
        </label>
      </div>
    </section>
  );
}

function ImpactTable({ request, impact, lang = 'ar' }) {
  if (!request || request.type === 'restock') return null;
  const isEn = lang === 'en';
  const beforeTotal = LOCATIONS.reduce((total, location) => total + (impact.before[location] || 0), 0);
  const afterTotal = LOCATIONS.reduce((total, location) => total + (impact.after[location] || 0), 0);
  return (
    <section className={styles.impactPanel} aria-labelledby="review-impact-title">
      <div className={styles.sectionHeading}>
        <div>
          <h3 id="review-impact-title">{isEn ? 'Stock Impact by Location' : 'أثر القرار على كل رصيد'}</h3>
        </div>
        <span className={styles.totalImpact} dir={isEn ? 'ltr' : 'rtl'}>
          <bdi>{quantity(beforeTotal)}</bdi>
          {isEn ? <ArrowRight size={14} aria-hidden="true" /> : <ArrowLeft size={14} aria-hidden="true" />}
          <bdi>{quantity(afterTotal)}</bdi>
        </span>
      </div>
      <div className={styles.tableScroll}>
        <table className={styles.impactTable}>
          <thead>
            <tr>
              <th scope="col">{isEn ? 'Location' : 'المصدر'}</th>
              <th scope="col">{isEn ? 'Before Decision' : 'قبل القرار'}</th>
              <th scope="col">{isEn ? 'After Decision' : 'بعد القرار'}</th>
            </tr>
          </thead>
          <tbody>
            {LOCATIONS.map((location) => (
              <tr key={location}>
                <th scope="row">{displaySite(location, lang)}</th>
                <td dir="ltr">{quantity(impact.before[location] || 0)}</td>
                <td dir="ltr" className={impact.before[location] !== impact.after[location] ? styles.changedQuantity : ''}>
                  {quantity(impact.after[location] || 0)}
                </td>
              </tr>
            ))}
            <tr className={styles.totalRow}>
              <th scope="row">{isEn ? 'Total' : 'المجموع'}</th>
              <td dir="ltr">{quantity(beforeTotal)}</td>
              <td dir="ltr">{quantity(afterTotal)}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>
  );
}

function DecisionPanel({ model, readOnly = false, lang = 'ar' }) {
  const isEn = lang === 'en';
  const { selectedRequest: request, rejecting, rejectionReason, rejectionNote, setRejecting, setRejectionReason, setRejectionNote, rejectRequest } = model;
  const panelRef = useRef(null);
  const reasonSelectRef = useRef(null);
  const requestId = request?.id;
  const requestType = request?.type;
  const requestStatus = request?.status;

  useEffect(() => {
    if (readOnly || !rejecting || !requestId || requestType === 'restock' || requestStatus !== 'pending') return;
    const frameId = window.requestAnimationFrame(() => {
      panelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      reasonSelectRef.current?.focus({ preventScroll: true });
    });
    return () => window.cancelAnimationFrame(frameId);
  }, [readOnly, rejecting, requestId, requestType, requestStatus]);

  if (!request || request.type === 'restock') return null;
  if (request.status !== 'pending') {
    return (
      <section className={styles.resolutionPanel + (request.status === 'rejected' ? ' ' + styles.rejectedResolution : '')} role="status">
        <span className={styles.resolutionIcon}>
          {request.status === 'rejected' ? <CircleAlert size={19} aria-hidden="true" /> : <BadgeCheck size={19} aria-hidden="true" />}
        </span>
        <div>
          <strong>
            {request.status === 'rejected'
              ? (isEn ? 'Request Rejected' : 'الطلب مرفوض')
              : (isEn ? 'Request Resolved' : 'الطلب محسوم')}
          </strong>
          <p>
            {isEn
              ? `Resolved by ${localizeReviewer(request.resolvedBy, true)}`
              : `حسمه ${localizeReviewer(request.resolvedBy, false)}`}
            {request.resolution
              ? (isEn ? `, ${localizeResolution(request.resolution, true)}` : '، ' + request.resolution)
              : ''}
            {request.rejectionReason
              ? (isEn ? `, reason: ${localizeRejectionReason(request.rejectionReason, true)}` : '، السبب: ' + request.rejectionReason)
              : ''}.
          </p>
        </div>
      </section>
    );
  }
  if (readOnly) {
    return (
      <section className={styles.decisionPanel} role="status" aria-live="polite">
        <div className={styles.sectionHeading} style={{ marginBlockEnd: 0 }}>
          <div style={{ display: 'flex', alignItems: 'flex-start', gap: 'var(--space-3)' }}>
            <span className={styles.resolutionIcon} style={{ color: 'var(--accent-strong)' }}>
              <Info size={19} aria-hidden="true" />
            </span>
            <div>
              <h3>{isEn ? 'Pending Review' : 'بانتظار المراجعة'}</h3>
              <p>
                {isEn
                  ? 'Awaiting review by Stores or Online Manager. The decision will appear here once reviewed.'
                  : 'بانتظار مراجعة مدير المتاجر أو مدير الأونلاين. سيظهر القرار وتفاصيله هنا فور الحسم.'}
              </p>
            </div>
          </div>
        </div>
      </section>
    );
  }
  return (
    <section ref={panelRef} className={styles.decisionPanel} aria-labelledby="review-decision-title">
      <div className={styles.sectionHeading}>
        <div>
          <h3 id="review-decision-title">{isEn ? 'Review Decision' : 'قرار المراجعة'}</h3>
          <p>
            {isEn
              ? 'Recorded once and visible to the other reviewer along with its impact.'
              : 'القرار يسجّل مرة واحدة، وبيظهر للمراجع الثاني مع أثره.'}
          </p>
        </div>
      </div>
      <div className={styles.rejectionForm}>
        <label className={styles.field}>
          <span>{isEn ? 'Rejection Reason' : 'سبب الرفض'}</span>
          <select
            ref={reasonSelectRef}
            aria-label={isEn ? 'Rejection Reason' : 'سبب الرفض'}
            value={rejectionReason}
            onChange={(e) => setRejectionReason(e.target.value)}
          >
            <option value="">{isEn ? 'Select a reason' : 'اختر السبب'}</option>
            <option value="المعلومات غير مكتملة">{isEn ? 'Incomplete information' : 'المعلومات غير مكتملة'}</option>
            <option value="الصنف لا يطابق الوصف">{isEn ? 'Item does not match description' : 'الصنف لا يطابق الوصف'}</option>
            <option value="سبب آخر">{isEn ? 'Other reason' : 'سبب آخر'}</option>
          </select>
        </label>
        {rejectionReason === 'سبب آخر' && (
          <label className={styles.field}>
            <span>{isEn ? 'Explain the reason' : 'وضّح السبب'}</span>
            <textarea aria-label={isEn ? 'Rejection reason details' : 'توضيح سبب الرفض'} rows="2" value={rejectionNote} onChange={(e) => setRejectionNote(e.target.value)} />
          </label>
        )}
        <div className={styles.actionButtons}>
          <button type="button" className={styles.dangerButton} onClick={rejectRequest} disabled={!rejectionReason || (rejectionReason === 'سبب آخر' && !rejectionNote.trim())}>
            {isEn ? 'Confirm Rejection' : 'تأكيد الرفض'}
          </button>
          <button type="button" className={styles.secondaryButton} onClick={() => setRejecting(false)}>
            {isEn ? 'Cancel' : 'رجوع'}
          </button>
        </div>
      </div>
    </section>
  );
}

export default function ProductRequestReviewPrototype({ renderWorkspace, reviewerRole, role = 'stores', lang = 'ar', transfers = [], onTransferCreated, onOpenTransfers }) {
  const isEn = lang === 'en';
  const fallbackTransferSeqRef = useRef(9000);
  const [section, setSection] = useState('all');
  const [mySection, setMySection] = useState('all');
  const [statusFilter, setStatusFilter] = useState('open');
  const [myStatusFilter, setMyStatusFilter] = useState('open');
  const [sortBy, setSortBy] = useState('newest');
  const [mySortBy, setMySortBy] = useState('newest');
  const [period, setPeriod] = useState('30d');

  const [requests, setRequests] = useState(createInitialRequests);
  const [catalogCards, setCatalogCards] = useState(initialCatalog);
  const [drafts, setDrafts] = useState(createInitialDrafts);
  const [selectedRequestId, setSelectedRequestId] = useState('REP-041');
  const [rejecting, setRejecting] = useState(false);
  const [rejectionReason, setRejectionReason] = useState('');
  const [rejectionNote, setRejectionNote] = useState('');
  const [linkTargetId, setLinkTargetId] = useState('');

  const reviewer = reviewerRole || (isEn ? 'Stores Manager' : REVIEWERS[0]);
  const canReviewRestock = role === 'stores';
  const ownSite = role === 'online' ? 'الأونلاين' : 'الميدان';

  const reviewTypes = canReviewRestock
    ? [
        ['all', isEn ? 'All' : 'الكل'],
        ['restock', isEn ? 'Restock Requests' : 'طلبات تعبئة'],
        ['addition', isEn ? 'Addition Requests' : 'طلبات إضافة'],
        ['modification', isEn ? 'Edit Requests' : 'طلبات تعديل'],
      ]
    : [
        ['all', isEn ? 'All' : 'الكل'],
        ['addition', isEn ? 'Addition Requests' : 'طلبات إضافة'],
        ['modification', isEn ? 'Edit Requests' : 'طلبات تعديل'],
      ];

  const myTypes = [
    ['all', isEn ? 'All' : 'الكل'],
    ['restock', isEn ? 'Restock Requests' : 'طلبات تعبئة'],
    ['addition', isEn ? 'Addition Requests' : 'طلبات إضافة'],
    ['modification', isEn ? 'Edit Requests' : 'طلبات تعديل'],
  ];

  const activeReviewSection = reviewTypes.some(([k]) => k === section) ? section : 'all';

  const reviewPool = useMemo(() => {
    const allowed = canReviewRestock ? requests : requests.filter((r) => r.type !== 'restock');
    const byStatus = statusFilter === 'open' ? allowed.filter(isRequestOpen) : allowed;
    return [...byStatus].sort((a, b) => (b.createdOrder || 0) - (a.createdOrder || 0));
  }, [requests, canReviewRestock, statusFilter]);

  const visibleReviewRequests = useMemo(
    () => (activeReviewSection === 'all' ? reviewPool : reviewPool.filter((r) => r.type === activeReviewSection)),
    [reviewPool, activeReviewSection]
  );

  const myPool = useMemo(() => {
    const mine = requests.filter((r) => r.store === ownSite);
    const byStatus = myStatusFilter === 'open' ? mine.filter(isRequestOpen) : mine;
    return [...byStatus].sort((a, b) => (b.createdOrder || 0) - (a.createdOrder || 0));
  }, [requests, ownSite, myStatusFilter]);

  const visibleMyRequests = useMemo(
    () => (mySection === 'all' ? myPool : myPool.filter((r) => r.type === mySection)),
    [myPool, mySection]
  );

  const selectedRequest = requests.find((r) => r.id === selectedRequestId) || visibleReviewRequests[0] || requests[0];
  const selectedDraft = (selectedRequest && drafts[selectedRequest.id]) || { name: '', price: '', details: '' };
  const selectedCard =
    selectedRequest?.type === 'modification'
      ? catalogCards.find((c) => c.id === selectedRequest.productId)
      : selectedRequest?.resolvedProductId
      ? catalogCards.find((c) => c.id === selectedRequest.resolvedProductId)
      : null;
  const candidate =
    selectedRequest?.type === 'addition' && selectedRequest?.status === 'pending'
      ? catalogCards.find((c) => c.id === (linkTargetId || selectedRequest.existingProductId))
      : null;

  function getImpact(request) {
    if (!request || request.type === 'restock') return { before: emptyStock(), after: emptyStock() };
    if (request.impactSnapshot) return request.impactSnapshot;
    if (request.type === 'modification') {
      const card = catalogCards.find((item) => item.id === request.productId);
      const stock = card ? card.stockByLocation : emptyStock();
      return { before: { ...stock }, after: { ...stock } };
    }
    const matching = request.id === selectedRequest?.id ? candidate : null;
    const before = matching ? { ...matching.stockByLocation } : emptyStock();
    const after = { ...before, [request.store]: (before[request.store] || 0) + request.quantity };
    return { before, after };
  }

  function updateDraft(field, value) {
    setDrafts((current) => ({
      ...current,
      [selectedRequest.id]: { ...current[selectedRequest.id], [field]: value },
    }));
  }

  function selectRequest(id) {
    setLinkTargetId('');
    setSelectedRequestId(id);
    setRejecting(false);
    setRejectionReason('');
    setRejectionNote('');
  }

  function updateRequest(id, changes) {
    setRequests((current) => current.map((r) => (r.id === id ? { ...r, ...changes } : r)));
    setRejecting(false);
    setRejectionReason('');
    setRejectionNote('');
  }

  function approveAddition(edited, reviewOptions = {}) {
    if (selectedRequest.status !== 'pending') return;
    if (selectedRequest.existingProductId && candidate) {
      linkDuplicate(reviewOptions);
      return;
    }
    const draft = drafts[selectedRequest.id] || {};
    const number = 504 + catalogCards.filter((card) => card.kind === 'reviewed').length;
    const productId = 'DA-' + number;
    const before = emptyStock();
    const after = { ...before, [selectedRequest.store]: selectedRequest.quantity };
    const finalImages = finalizeReviewedImages(draft.images || selectedRequest.images || []);
    const approvedSceneUrl = finalImages.find((img) => img.source === 'marketing_scene')?.url || '';
    const primaryUrl = primaryImageOf({ images: finalImages, image: selectedRequest.image });
    const newCard = {
      id: productId,
      kind: 'reviewed',
      family: selectedRequest.family,
      image: primaryUrl,
      images: finalImages,
      marketingScene: approvedSceneUrl,
      name: edited ? draft.name : selectedRequest.productName,
      nameEn: edited ? (draft.nameEn || draft.name) : (selectedRequest.productNameEn || selectedRequest.productName),
      price: edited ? Number(draft.price) : selectedRequest.price,
      details: edited ? draft.details : selectedRequest.details,
      detailsEn: edited ? (draft.detailsEn || draft.details) : (selectedRequest.detailsEn || selectedRequest.details),
      stockByLocation: after,
      locations: [selectedRequest.store],
    };
    setCatalogCards((current) => [...current, newCard]);
    updateRequest(selectedRequest.id, {
      status: 'approved',
      resolvedBy: reviewer,
      resolution: edited ? 'تعديل واعتماد' : 'اعتماد كما ورد',
      productName: newCard.name,
      productNameEn: newCard.nameEn,
      image: primaryUrl,
      images: finalImages,
      resolvedProductId: productId,
      impactSnapshot: { before, after: { ...after } },
    });
  }

  function linkDuplicate(reviewOptions = {}) {
    if (selectedRequest.status !== 'pending' || !candidate) return;
    const before = { ...candidate.stockByLocation };
    const after = { ...before, [selectedRequest.store]: (before[selectedRequest.store] || 0) + selectedRequest.quantity };
    const canAttachScene =
      Boolean(selectedRequest.sceneImage) &&
      Boolean(reviewOptions.linkAttachScene) &&
      (candidate.images?.length || 1) < MAX_PRODUCT_IMAGES;
    const updatedImages = canAttachScene
      ? mergeSceneIntoImages(candidate.images || [], selectedRequest.sceneImage, {
          attach: true,
          promotePrimary: Boolean(reviewOptions.linkPromoteScene),
        })
      : candidate.images;
    setCatalogCards((current) =>
      current.map((card) =>
        card.id === candidate.id
          ? {
              ...card,
              stockByLocation: after,
              locations: [...new Set([...(card.locations || []), selectedRequest.store])],
              ...(canAttachScene
                ? {
                    images: updatedImages,
                    image: primaryImageOf({ images: updatedImages, image: card.image }),
                    marketingScene: selectedRequest.sceneImage,
                  }
                : {}),
            }
          : card
      )
    );
    updateRequest(selectedRequest.id, {
      status: 'linked',
      resolvedBy: reviewer,
      resolution: 'ربط بـ ' + candidate.id,
      resolvedProductId: candidate.id,
      impactSnapshot: { before, after: { ...after } },
    });
  }

  function approveModification(edited) {
    if (selectedRequest.status !== 'pending' || !selectedCard) return;
    const draft = drafts[selectedRequest.id] || {};
    const values = edited ? draft : (selectedRequest.proposal || {});
    const nextNameEn = values.nameEn !== undefined ? values.nameEn : (selectedRequest.proposal?.nameEn ?? selectedCard.nameEn);
    const nextDetailsEn = values.detailsEn !== undefined ? values.detailsEn : (selectedRequest.proposal?.detailsEn ?? selectedCard.detailsEn);
    const finalImages = finalizeReviewedImages(draft.images || selectedRequest.proposal?.images || selectedCard.images || []);
    const approvedSceneUrl = finalImages.find((img) => img.source === 'marketing_scene')?.url || '';
    const primaryUrl = primaryImageOf({ images: finalImages, image: values.image || selectedRequest.image || selectedCard.image });
    const before = { ...selectedCard.stockByLocation };
    setCatalogCards((current) =>
      current.map((card) =>
        card.id === selectedCard.id
          ? {
              ...card,
              name: values.name,
              ...(nextNameEn !== undefined ? { nameEn: nextNameEn } : {}),
              price: Number(values.price),
              details: values.details,
              ...(nextDetailsEn !== undefined ? { detailsEn: nextDetailsEn } : {}),
              image: primaryUrl,
              images: finalImages,
              marketingScene: approvedSceneUrl,
            }
          : card
      )
    );
    updateRequest(selectedRequest.id, {
      status: 'approved',
      resolvedBy: reviewer,
      resolution: edited ? 'تعديل واعتماد' : 'اعتماد التعديل المقترح',
      productName: values.name,
      ...(nextNameEn !== undefined ? { productNameEn: nextNameEn } : {}),
      ...(nextDetailsEn !== undefined ? { detailsEn: nextDetailsEn } : {}),
      image: primaryUrl,
      images: finalImages,
      resolvedProductId: selectedCard.id,
      impactSnapshot: { before, after: { ...before } },
    });
  }

  function rejectRequest() {
    if (!rejectionReason || (rejectionReason === 'سبب آخر' && !rejectionNote.trim())) return;
    const currentImpact = getImpact(selectedRequest);
    const reason = rejectionReason === 'سبب آخر' ? rejectionNote.trim() : rejectionReason;
    updateRequest(selectedRequest.id, {
      status: 'rejected',
      resolvedBy: reviewer,
      resolution: 'رفض مع السبب',
      rejectionReason: reason,
      impactSnapshot: { before: { ...currentImpact.before }, after: { ...currentImpact.before } },
    });
  }

  function submitRestock(items, store) {
    const id = `REP-${String(42 + requests.filter((r) => r.type === 'restock').length).padStart(3, '0')}`;
    const newReq = {
      id,
      type: 'restock',
      store,
      submittedAt: 'الآن',
      submittedAtEn: 'Just now',
      createdOrder: Math.max(...requests.map((r) => r.createdOrder || 0), 100) + 10,
      lines: items.map((item, idx) => {
        const card = catalogCards.find((c) => c.id === item.productId);
        const parsed = item.qty === '' || item.qty === null ? null : Math.max(1, parseInt(item.qty, 10));
        return {
          lineId: `${id}-${idx + 1}`,
          productId: item.productId,
          productName: card?.name || item.productId,
          requestedQty: Number.isNaN(parsed) ? null : parsed,
          transferredQty: 0,
          receivedQty: 0,
          closedRemainder: 0,
          status: 'open',
          closeReason: '',
          transferIds: [],
        };
      }),
    };
    setRequests((current) => [newReq, ...current]);
    return id;
  }

  function createRestockTransfer({ requestId, lineId, productId, sender, receiver, quantity: qty }) {
    const card = catalogCards.find((c) => c.id === productId);
    const trId =
      onTransferCreated?.({ requestId, productId, productName: card?.name || productId, sender, receiver, quantity: qty })
      || (() => {
        fallbackTransferSeqRef.current += 1;
        return `TR-${String(fallbackTransferSeqRef.current).padStart(4, '0')}`;
      })();
    // Do NOT deduct stock from catalogCards here: transfer starts as awaiting_sender,
    // is reserved on confirmShipment, and deducted/added ONCE on confirmReceipt.
    setRequests((current) =>
      current.map((r) => {
        if (r.id !== requestId) return r;
        return {
          ...r,
          lines: r.lines.map((l) => {
            if (l.lineId !== lineId) return l;
            const nextTransferred = (l.transferredQty || 0) + qty;
            const rem = l.requestedQty === null ? 0 : Math.max(0, l.requestedQty - nextTransferred - (l.closedRemainder || 0));
            return {
              ...l,
              transferredQty: nextTransferred,
              status: l.requestedQty === null ? 'partial' : rem === 0 ? 'fulfilled' : 'partial',
              transferIds: [...(l.transferIds || []), trId],
            };
          }),
        };
      })
    );
    return trId;
  }

  function recordTransferReceipt(requestId, productId, amount, transferId = null) {
    if (!requestId || !productId || !Number.isInteger(amount) || amount <= 0) return;
    setRequests((current) =>
      current.map((r) => {
        if (r.id !== requestId || r.type !== 'restock') return r;
        let matchedIndex = -1;
        if (transferId) {
          matchedIndex = r.lines.findIndex((l) => l.transferIds?.includes(transferId));
        }
        if (matchedIndex === -1) {
          matchedIndex = r.lines.findIndex(
            (l) => l.productId === productId && (l.receivedQty || 0) < (l.transferredQty || 0)
          );
        }
        if (matchedIndex === -1) {
          matchedIndex = r.lines.findIndex((l) => l.productId === productId);
        }
        if (matchedIndex === -1) return r;
        return {
          ...r,
          lines: r.lines.map((l, idx) =>
            idx === matchedIndex ? { ...l, receivedQty: (l.receivedQty || 0) + amount } : l
          ),
        };
      })
    );
  }

  function markLineAwaitingPurchase(requestId, lineId) {
    setRequests((current) =>
      current.map((r) =>
        r.id !== requestId
          ? r
          : { ...r, lines: r.lines.map((l) => (l.lineId === lineId ? { ...l, status: 'awaiting_purchase' } : l)) }
      )
    );
  }

  function markLineFulfilled(requestId, lineId) {
    setRequests((current) =>
      current.map((r) =>
        r.id !== requestId
          ? r
          : { ...r, lines: r.lines.map((l) => (l.lineId === lineId ? { ...l, status: 'fulfilled' } : l)) }
      )
    );
  }

  function revertLineToPending(requestId, lineId) {
    setRequests((current) =>
      current.map((r) =>
        r.id !== requestId
          ? r
          : {
              ...r,
              lines: r.lines.map((l) =>
                l.lineId === lineId
                  ? { ...l, status: (l.transferredQty || 0) > 0 ? 'partial' : 'open' }
                  : l
              ),
            }
      )
    );
  }

  function closeRestockLine(requestId, lineId, reason) {
    setRequests((current) =>
      current.map((r) =>
        r.id !== requestId
          ? r
          : {
              ...r,
              lines: r.lines.map((l) => {
                if (l.lineId !== lineId) return l;
                const rem = l.requestedQty === null ? 0 : Math.max(0, l.requestedQty - (l.transferredQty || 0) - (l.closedRemainder || 0));
                return {
                  ...l,
                  status: l.transferredQty > 0 ? 'closed_partial' : 'closed_unfulfilled',
                  closedRemainder: rem,
                  closeReason: reason,
                };
              }),
            }
      )
    );
  }

  function resetCatalog() {
    setCatalogCards(initialCatalog());
  }

  function resetPrototype() {
    setLinkTargetId('');
    setRequests(createInitialRequests());
    setCatalogCards(initialCatalog());
    setDrafts(createInitialDrafts());
    setSelectedRequestId('REP-041');
    setSection('all');
    setStatusFilter('open');
    setSortBy('newest');
    setRejecting(false);
  }

  const baseModel = {
    setLinkTargetId,
    selectedRequest,
    selectedDraft,
    selectedCard,
    candidate,
    catalogCards,
    reviewer,
    rejecting,
    rejectionReason,
    rejectionNote,
    impact: getImpact(selectedRequest),
    getImpact,
    selectRequest,
    updateDraft,
    setRejecting,
    setRejectionReason,
    setRejectionNote,
    approveAddition,
    linkDuplicate,
    approveModification,
    rejectRequest,
  };

  const reviewModel = { ...baseModel, visibleRequests: visibleReviewRequests };
  const myModel = {
    ...baseModel,
    visibleRequests: visibleMyRequests,
    rejecting: false,
    setRejecting: () => {},
    rejectRequest: () => {},
  };

  const review = (
    <div className={styles.page}>
      <div className={styles.pageToolbar}>
        <div className={styles.sectionTabs} role="tablist" aria-label={isEn ? 'Request type' : 'نوع الطلب'}>
          {reviewTypes.map(([key, label]) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={activeReviewSection === key}
              className={activeReviewSection === key ? styles.activeTab : ''}
              onClick={() => setSection(key)}
            >
              {label}
              <span>{isEn ? (key === 'all' ? reviewPool.length : reviewPool.filter((r) => r.type === key).length) : quantity(key === 'all' ? reviewPool.length : reviewPool.filter((r) => r.type === key).length)}</span>
            </button>
          ))}
        </div>
        <button type="button" className={styles.resetButton} onClick={resetPrototype}>
          <RotateCcw size={15} aria-hidden="true" />
          {isEn ? 'Reset Demo Data' : 'إعادة بيانات التجربة'}
        </button>
      </div>

      <ProductRequestCardsPrototype
        model={reviewModel}
        lang={lang}
        transfers={transfers}
        canReviewRestock={canReviewRestock}
        statusFilter={statusFilter}
        onStatusFilterChange={setStatusFilter}
        sortBy={sortBy}
        onSortByChange={setSortBy}
        period={period}
        onPeriodChange={setPeriod}
        onCreateTransfer={createRestockTransfer}
        onMarkPurchase={markLineAwaitingPurchase}
        onMarkFulfilled={markLineFulfilled}
        onRevertPending={revertLineToPending}
        onCloseLine={closeRestockLine}
        onOpenTransfers={onOpenTransfers}
        fields={<ProductFields request={selectedRequest} draft={selectedDraft} card={selectedCard} editable={selectedRequest?.status === 'pending'} onChange={updateDraft} lang={lang} />}
        impact={<ImpactTable request={selectedRequest} impact={reviewModel.impact} lang={lang} />}
        decision={<DecisionPanel model={reviewModel} lang={lang} />}
      />
    </div>
  );

  const myRequestsView = (
    <div className={styles.page}>
      <div className={styles.pageToolbar}>
        <div className={styles.sectionTabs} role="tablist" aria-label={isEn ? 'My request types' : 'نوع طلباتي'}>
          {myTypes.map(([key, label]) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={mySection === key}
              className={mySection === key ? styles.activeTab : ''}
              onClick={() => setMySection(key)}
            >
              {label}
              <span>{isEn ? (key === 'all' ? myPool.length : myPool.filter((r) => r.type === key).length) : quantity(key === 'all' ? myPool.length : myPool.filter((r) => r.type === key).length)}</span>
            </button>
          ))}
        </div>
      </div>

      <ProductRequestCardsPrototype
        model={myModel}
        lang={lang}
        transfers={transfers}
        readOnly
        canReviewRestock={false}
        statusFilter={myStatusFilter}
        onStatusFilterChange={setMyStatusFilter}
        sortBy={mySortBy}
        onSortByChange={setMySortBy}
        period={period}
        onPeriodChange={setPeriod}
        fields={<ProductFields request={selectedRequest} draft={selectedDraft} card={selectedCard} editable={false} onChange={updateDraft} lang={lang} />}
        impact={<ImpactTable request={selectedRequest} impact={myModel.impact} lang={lang} />}
        decision={<DecisionPanel model={myModel} lang={lang} readOnly />}
      />
    </div>
  );

  function submitIntake(draft, actorRole) {
    const target = actorRole === 'branch' ? 'الميدان' : actorRole === 'online' ? 'الأونلاين' : draft.location;
    const existing = catalogCards.find((card) => card.id === draft.productId);
    const id = 'ADD-' + (205 + requests.length);
    const direct = actorRole !== 'branch';
    const rawImages = normalizeImages(draft.images || []);
    const finalNewImages = mergeSceneIntoImages(rawImages, draft.sceneImage, {
      attach: Boolean(draft.includeMarketingScene),
      promotePrimary: draft.promoteSceneAsPrimary !== false,
    });
    const values =
      draft.kind === 'existing'
        ? existing
        : {
            name: draft.name,
            family: draft.family || 'glass-vase',
            price: Number(draft.price),
            details: draft.details,
            images: finalNewImages,
            image: primaryImageOf({ images: finalNewImages, image: draft.image }),
            marketingScene: finalNewImages.find((image) => image.source === 'marketing_scene')?.url || '',
          };
    const before = existing && draft.kind === 'existing' ? { ...existing.stockByLocation } : emptyStock();
    const after = { ...before, [target]: (before[target] || 0) + Number(draft.quantity) };
    const productId = draft.kind === 'existing' ? existing.id : 'DA-' + (504 + catalogCards.filter((card) => card.kind === 'reviewed').length);
    if (direct) {
      setCatalogCards((current) =>
        draft.kind === 'existing'
          ? current.map((card) => (card.id === productId ? { ...card, stockByLocation: after, locations: [...new Set([...(card.locations || []), target])] } : card))
          : [...current, { ...values, id: productId, kind: 'reviewed', stockByLocation: after, locations: [target] }]
      );
    }
    const request = {
      id,
      type: 'addition',
      status: direct ? 'approved' : 'pending',
      store: target,
      quantity: Number(draft.quantity),
      family: values.family,
      productName: values.name,
      price: values.price,
      details: values.details,
      image: values.image,
      images: finalNewImages,
      sceneImage: finalNewImages.find((image) => image.source === 'marketing_scene')?.url || '',
      submittedAt: 'الآن',
      submittedAtEn: 'Just now',
      createdOrder: Math.max(...requests.map((r) => r.createdOrder || 0), 100) + 10,
      existingProductId: draft.kind === 'existing' ? existing.id : null,
      ...(direct ? { resolvedBy: actorRole === 'online' ? REVIEWERS[1] : REVIEWERS[0], resolution: 'إضافة مباشرة', resolvedProductId: productId, impactSnapshot: { before, after } } : {}),
    };
    setRequests((current) => [request, ...current]);
    setDrafts((current) => ({
      ...current,
      [id]: { name: values.name, price: String(values.price), details: values.details, images: finalNewImages },
    }));
    return id;
  }

  function updateLocationStock(productId, stockByLocation) {
    setCatalogCards((current) =>
      current.map((card) =>
        card.id === productId
          ? { ...card, stockByLocation, locations: [...new Set([...(card.locations || []), ...Object.keys(stockByLocation).filter((site) => stockByLocation[site] > 0)])] }
          : card
      )
    );
  }

  function updateProductDirect(productId, proposal) {
    const baseImages = normalizeImages(proposal.images || []);
    const finalImages = mergeSceneIntoImages(baseImages, proposal.sceneImage, {
      attach: Boolean(proposal.includeMarketingScene),
      promotePrimary: proposal.promoteSceneAsPrimary !== false,
    });
    const primaryUrl = primaryImageOf({ images: finalImages, image: proposal.image });
    setCatalogCards((current) =>
      current.map((card) =>
        card.id === productId
          ? {
              ...card,
              name: proposal.name,
              price: Number(proposal.price),
              details: proposal.details,
              images: finalImages,
              image: primaryUrl,
              marketingScene: finalImages.find((image) => image.source === 'marketing_scene')?.url || '',
            }
          : card
      )
    );
    return productId;
  }

  function submitModification(productId, proposal, actorRole) {
    const card = catalogCards.find((item) => item.id === productId);
    const id = 'EDIT-' + (38 + requests.length);
    const baseProposed = normalizeImages(proposal.images || card?.images || []);
    const proposedWithScene = proposal.includeMarketingScene && proposal.sceneImage
      ? mergeSceneIntoImages(baseProposed, proposal.sceneImage, {
          attach: true,
          promotePrimary: proposal.promoteSceneAsPrimary !== false,
        })
      : baseProposed;
    const diffImages = diffProposalImagesAgainstCard(proposedWithScene, card?.images || []);
    const nextProposal = {
      ...proposal,
      images: diffImages,
      image: primaryImageOf({ images: diffImages, image: proposal.image || card?.image }),
    };
    setRequests((current) => [
      {
        id,
        type: 'modification',
        status: 'pending',
        store: actorRole === 'online' ? 'الأونلاين' : 'الميدان',
        productId,
        productName: card.name,
        family: card.family,
        image: nextProposal.image,
        images: diffImages,
        sceneImage: proposal.includeMarketingScene ? proposal.sceneImage : '',
        proposal: nextProposal,
        submittedAt: 'الآن',
        submittedAtEn: 'Just now',
        createdOrder: Math.max(...current.map((r) => r.createdOrder || 0), 100) + 10,
      },
      ...current,
    ]);
    setDrafts((current) => ({ ...current, [id]: nextProposal }));
    return id;
  }

  return renderWorkspace
    ? renderWorkspace({ review, myRequestsView, catalogCards, requests, submitIntake, submitModification, updateProductDirect, submitRestock, updateLocationStock, recordTransferReceipt, resetCatalog })
    : review;
}

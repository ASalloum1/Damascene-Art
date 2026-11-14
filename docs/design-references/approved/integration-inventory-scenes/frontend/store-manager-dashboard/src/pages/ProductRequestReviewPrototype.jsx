/** Accepted product-request review prototype. Decisions remain in memory. */
import { useState } from 'react';
import { ArrowLeft, BadgeCheck, CircleAlert, Info, RotateCcw } from 'lucide-react';
import { toArabicNum } from '../utils/formatters.js';
import styles from './ProductRequestReviewPrototype.module.css';
import ProductRequestCardsPrototype from './ProductRequestCardsPrototype.jsx';

const REVIEWERS = ['مدير المتاجر', 'مدير الأونلاين'];
const LOCATIONS = ['الميدان', 'باب توما', 'الأونلاين', 'المستودع'];

const INITIAL_EDIT_CARD = {
  id: 'DA-331',
  kind: 'catalog',
  family: 'copper-tray',
  name: 'صينية نحاس مطروقة',
  price: 180,
  details: 'نحاس أحمر، قطر ٢٨ سم',
  stockByLocation: { الميدان: 4, 'باب توما': 2, الأونلاين: 1, المستودع: 0 },
};

const TRANSFER_EXAMPLE = {
  id: 'DA-518', kind: 'catalog', family: 'mosaic-box', name: 'صندوق موزاييك يدوي', price: 95,
  details: 'خشب زيتون، تطعيم فسيفساء يدوية',
  stockByLocation: { الميدان: 5, 'باب توما': 1, الأونلاين: 0, المستودع: 0 },
};

function initialCatalog() {
  return [{ ...INITIAL_EDIT_CARD, stockByLocation: { ...INITIAL_EDIT_CARD.stockByLocation } }, {
    id: 'DA-318', kind: 'catalog', family: 'jasmine-incense', name: 'مبخرة نحاس مزخرفة', price: 230,
    details: 'نحاس أصفر، ارتفاع ١٨ سم، زخرفة يدوية',
    stockByLocation: { الميدان: 2, 'باب توما': 3, الأونلاين: 0, المستودع: 5 },
  }, { ...TRANSFER_EXAMPLE, stockByLocation: { ...TRANSFER_EXAMPLE.stockByLocation } }].map(card=>({...card,locations:LOCATIONS}));
}

function emptyStock() {
  return Object.fromEntries(LOCATIONS.map((location) => [location, 0]));
}

function createInitialRequests() {
  return [
    {
      id: 'ADD-203',
      type: 'addition',
      family: 'jasmine-incense',
      status: 'pending',
      store: 'الميدان',
      quantity: 3,
      productName: 'مبخرة نحاسية بنقش الياسمين',
      price: 240,
      details: 'نحاس أصفر، ارتفاع ١٨ سم، زخرفة ياسمين',
      submittedAt: 'اليوم، ٠٩:٢٤',
    },
    {
      id: 'ADD-204',
      type: 'addition',
      family: 'jasmine-incense',
      status: 'pending',
      store: 'باب توما',
      quantity: 2,
      productName: 'مبخرة ياسمين مطعّمة',
      price: 245,
      details: 'نحاس أصفر، ارتفاع ١٨ سم، زخرفة ياسمين',
      submittedAt: 'اليوم، ١٠:٠٦',
    },
    {
      id: 'EDIT-037',
      type: 'modification',
      status: 'pending',
      store: 'باب توما',
      productId: 'DA-331',
      productName: 'صينية نحاس مطروقة',
      proposal: {
        name: 'صينية نحاسية مطروقة',
        price: 195,
        details: 'نحاس أصفر مطروق، قطر ٢٨ سم',
      },
      submittedAt: 'اليوم، ١٠:٤٦',
    },
  ];
}

function createInitialDrafts() {
  return {
    'ADD-203': {
      name: 'مبخرة نحاسية بنقش الياسمين',
      price: '240',
      details: 'نحاس أصفر، ارتفاع ١٨ سم، زخرفة ياسمين',
    },
    'ADD-204': {
      name: 'مبخرة ياسمين مطعّمة',
      price: '245',
      details: 'نحاس أصفر، ارتفاع ١٨ سم، زخرفة ياسمين',
    },
    'EDIT-037': {
      name: 'صينية نحاسية مطروقة',
      price: '195',
      details: 'نحاس أصفر مطروق، قطر ٢٨ سم',
    },
  };
}

function quantity(value) {
  return toArabicNum(value ?? 0);
}

function ProductFields({ request, draft, card, editable, onChange }) {
  return (
    <section className={styles.productFields} aria-labelledby="review-fields-title">
      <div className={styles.sectionHeading}>
        <div>
          <h3 id="review-fields-title">{request.type === 'addition' ? 'بيانات البطاقة المقترحة' : 'القيم بعد القرار'}</h3>
          {request.type === 'addition' && <p>{editable ? 'عدّل القيم هون إذا لزم، ثم اعتمدها بنفس القرار.' : 'القيم التي حُسم عليها الطلب.'}</p>}
        </div>
      </div>
      <div className={styles.fieldsGrid}>
        <label className={styles.field}>
          <span>اسم البطاقة</span>
          <input
            aria-label="اسم البطاقة"
            value={editable ? draft.name : (card?.name || draft.name)}
            disabled={!editable}
            onChange={(event) => onChange('name', event.target.value)}
          />
        </label>
        <label className={styles.field}>
          <span>السعر</span>
          <span className={styles.priceInput}>
            <input
              aria-label="السعر"
              type="number"
              min="0"
              step="1"
              value={editable ? draft.price : (card?.price ?? draft.price)}
              disabled={!editable}
              onChange={(event) => onChange('price', event.target.value)}
            />
            <span>$</span>
          </span>
        </label>
        <label className={styles.field + ' ' + styles.fieldWide}>
          <span>المواصفات</span>
          <textarea
            aria-label="المواصفات"
            rows="2"
            value={editable ? draft.details : (card?.details || draft.details)}
            disabled={!editable}
            onChange={(event) => onChange('details', event.target.value)}
          />
        </label>
      </div>

    </section>
  );
}

function ImpactTable({ request, impact }) {
  const beforeTotal = LOCATIONS.reduce((total, location) => total + (impact.before[location] || 0), 0);
  const afterTotal = LOCATIONS.reduce((total, location) => total + (impact.after[location] || 0), 0);
  const message = request.status === 'rejected'
    ? 'الرفض ما غيّر أي رصيد.'
    : request.type === 'modification'
      ? 'تعديل بيانات البطاقة ما يغيّر كمية أي موقع.'
      : request.status === 'linked'
        ? 'أُضيفت القطع إلى موقع الطلب على البطاقة نفسها.'
        : request.status === 'approved'
          ? 'أُضيفت الكمية للبطاقة المعتمدة، والأرصدة ظاهرة لكل موقع.'
          : 'المعاينة تبيّن أثر الاعتماد قبل تثبيت القرار.';

  return (
    <section className={styles.impactPanel} aria-labelledby="review-impact-title">
      <div className={styles.sectionHeading}>
        <div>
          <h3 id="review-impact-title">أثر القرار على كل رصيد</h3>
          {request.type !== 'modification' ? <p>{message}</p> : null}
        </div>
        <span className={styles.totalImpact} dir="rtl" aria-label={`قبل القرار ${quantity(beforeTotal)}، بعد القرار ${quantity(afterTotal)}`}>
          <bdi>{quantity(beforeTotal)}</bdi>
          <ArrowLeft size={14} aria-hidden="true" />
          <bdi>{quantity(afterTotal)}</bdi>
        </span>
      </div>
      <div className={styles.tableScroll}>
        <table className={styles.impactTable}>
          <thead>
            <tr>
              <th scope="col">المصدر</th>
              <th scope="col">قبل القرار</th>
              <th scope="col">بعد القرار</th>
            </tr>
          </thead>
          <tbody>
            {LOCATIONS.map((location) => (
              <tr key={location}>
                <th scope="row">{location}</th>
                <td dir="ltr">{quantity(impact.before[location] || 0)}</td>
                <td dir="ltr" className={impact.before[location] !== impact.after[location] ? styles.changedQuantity : ''}>
                  {quantity(impact.after[location] || 0)}
                </td>
              </tr>
            ))}
            <tr className={styles.totalRow}>
              <th scope="row">المجموع</th>
              <td dir="ltr">{quantity(beforeTotal)}</td>
              <td dir="ltr">{quantity(afterTotal)}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>
  );
}

function DecisionPanel({ model }) {
  const {
    selectedRequest: request,
    reviewer,
    rejectionReason,
    rejectionNote,
    setRejecting,
    setRejectionReason,
    setRejectionNote,
    rejectRequest,
  } = model;

  if (request.status !== 'pending') {
    const isSecondReviewer = reviewer !== request.resolvedBy;
    return (
      <section className={styles.resolutionPanel + (request.status === 'rejected' ? ' ' + styles.rejectedResolution : '')} role="status">
        <span className={styles.resolutionIcon}>
          {request.status === 'rejected' ? <CircleAlert size={19} aria-hidden="true" /> : <BadgeCheck size={19} aria-hidden="true" />}
        </span>
        <div>
          <strong>{request.status === 'rejected' ? 'الطلب مرفوض' : 'الطلب محسوم'}</strong>
          <p>
            حسمه {request.resolvedBy}
            {request.resolution ? '، ' + request.resolution : ''}
            {request.rejectionReason ? '، السبب: ' + request.rejectionReason : ''}.
            {isSecondReviewer ? ' المراجع الثاني بيشوف القرار نفسه وما بيعيد تنفيذ الإضافة.' : ' يظهر القرار نفسه للمراجع الثاني.'}
            {request.status === 'approved' && request.sceneImage ? ' أُضيف المشهد التسويقي إلى معرض الصنف.' : ''}
          </p>
        </div>
      </section>
    );
  }

  return (
    <section className={styles.decisionPanel} aria-labelledby="review-decision-title">
      <div className={styles.sectionHeading}>
        <div>
          <h3 id="review-decision-title">قرار المراجعة</h3>
          <p>القرار يسجّل مرة واحدة، وبيظهر للمراجع الثاني مع أثره.</p>
        </div>
      </div>
        <div className={styles.rejectionForm}>
          <label className={styles.field}>
            <span>سبب الرفض</span>
            <select
              aria-label="سبب الرفض"
              value={rejectionReason}
              onChange={(event) => setRejectionReason(event.target.value)}
            >
              <option value="">اختر السبب</option>
              <option value="المعلومات غير مكتملة">المعلومات غير مكتملة</option>
              <option value="الصنف لا يطابق الوصف">الصنف لا يطابق الوصف</option>
              <option value="سبب آخر">سبب آخر</option>
            </select>
          </label>
          {rejectionReason === 'سبب آخر' ? (
            <label className={styles.field}>
              <span>وضّح السبب</span>
              <textarea
                aria-label="توضيح سبب الرفض"
                rows="2"
                value={rejectionNote}
                onChange={(event) => setRejectionNote(event.target.value)}
              />
            </label>
          ) : null}
          <div className={styles.actionButtons}>
            <button
              type="button"
              className={styles.dangerButton}
              onClick={rejectRequest}
              disabled={!rejectionReason || (rejectionReason === 'سبب آخر' && !rejectionNote.trim())}
            >
              تأكيد الرفض
            </button>
            <button type="button" className={styles.secondaryButton} onClick={() => setRejecting(false)}>
              رجوع
            </button>
          </div>
        </div>

    </section>
  );
}

export default function ProductRequestReviewPrototype({ renderWorkspace, reviewerRole, onReviewerChange }) {
  const [section, setSection] = useState('addition');
  const [requests, setRequests] = useState(createInitialRequests);
  const [catalogCards, setCatalogCards] = useState(initialCatalog);
  const [drafts, setDrafts] = useState(createInitialDrafts);
  const [selectedRequestId, setSelectedRequestId] = useState('ADD-203');
  const [localReviewer, setReviewer] = useState(REVIEWERS[0]);
  const reviewer = reviewerRole || localReviewer;
  const [rejecting, setRejecting] = useState(false);
  const [rejectionReason, setRejectionReason] = useState('');
  const [rejectionNote, setRejectionNote] = useState('');
  const [linkTargetId, setLinkTargetId] = useState('');

  const visibleRequests = requests.filter((request) => request.type === section);
  const selectedRequest = requests.find((request) => request.id === selectedRequestId) || visibleRequests[0];
  const selectedDraft = drafts[selectedRequest.id] || { name: '', price: '', details: '' };
  const selectedCard = selectedRequest.type === 'modification'
    ? catalogCards.find((card) => card.id === selectedRequest.productId)
    : selectedRequest.resolvedProductId
      ? catalogCards.find((card) => card.id === selectedRequest.resolvedProductId)
      : null;
  const candidate = selectedRequest.type === 'addition' && selectedRequest.status === 'pending'
    ? catalogCards.find((card) => card.id === (linkTargetId || selectedRequest.existingProductId))
    : null;

  function getImpact(request) {
    if (request.impactSnapshot) return request.impactSnapshot;
    if (request.type === 'modification') {
      const card = catalogCards.find((item) => item.id === request.productId);
      const stock = card ? card.stockByLocation : emptyStock();
      return { before: { ...stock }, after: { ...stock } };
    }
    const matching = request.id === selectedRequest.id ? candidate : null;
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

  function changeSection(nextSection) {
    setSection(nextSection);
    const nextRequest = requests.find((request) => request.type === nextSection);
    if (nextRequest) selectRequest(nextRequest.id);
  }

  function updateRequest(id, changes) {
    setRequests((current) => current.map((request) => (
      request.id === id ? { ...request, ...changes } : request
    )));
    setRejecting(false);
    setRejectionReason('');
    setRejectionNote('');
  }

  function approveAddition(edited) {
    if (selectedRequest.status !== 'pending') return;
    if (selectedRequest.existingProductId && candidate) { linkDuplicate(); return; }
    const draft = drafts[selectedRequest.id];
    const number = 504 + catalogCards.filter((card) => card.kind === 'reviewed').length;
    const productId = 'DA-' + number;
    const before = emptyStock();
    const after = { ...before, [selectedRequest.store]: selectedRequest.quantity };
    const newCard = {
      id: productId,
      kind: 'reviewed',
      family: selectedRequest.family,
      image: selectedRequest.image,
      marketingScene: selectedRequest.sceneImage || '',
      name: edited ? draft.name : selectedRequest.productName,
      price: edited ? Number(draft.price) : selectedRequest.price,
      details: edited ? draft.details : selectedRequest.details,
      stockByLocation: after,
      locations: [selectedRequest.store],
    };
    setCatalogCards((current) => [...current, newCard]);
    updateRequest(selectedRequest.id, {
      status: 'approved',
      resolvedBy: reviewer,
      resolution: edited ? 'تعديل واعتماد' : 'اعتماد كما ورد',
      productName: newCard.name,
      resolvedProductId: productId,
      impactSnapshot: { before, after: { ...after } },
    });
  }

  function linkDuplicate() {
    if (selectedRequest.status !== 'pending' || !candidate) return;
    const before = { ...candidate.stockByLocation };
    const after = {
      ...before,
      [selectedRequest.store]: (before[selectedRequest.store] || 0) + selectedRequest.quantity,
    };
    setCatalogCards((current) => current.map((card) => (
      card.id === candidate.id ? { ...card, stockByLocation: after, locations:[...new Set([...(card.locations || []),selectedRequest.store])] } : card
    )));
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
    const values = edited ? drafts[selectedRequest.id] : selectedRequest.proposal;
    const before = { ...selectedCard.stockByLocation };
    setCatalogCards((current) => current.map((card) => (
      card.id === selectedCard.id
        ? {
            ...card,
            name: values.name,
            price: Number(values.price),
            details: values.details,
            image: values.image || selectedRequest.image || card.image,
            marketingScene: selectedRequest.sceneImage || card.marketingScene || '',
          }
        : card
    )));
    updateRequest(selectedRequest.id, {
      status: 'approved',
      resolvedBy: reviewer,
      resolution: edited ? 'تعديل واعتماد' : 'اعتماد التعديل المقترح',
      productName: values.name,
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
      impactSnapshot: {
        before: { ...currentImpact.before },
        after: { ...currentImpact.before },
      },
    });
  }

  function resetPrototype() {
    setLinkTargetId('');
    setRequests(createInitialRequests());
    setCatalogCards(initialCatalog());
    setDrafts(createInitialDrafts());
    setSelectedRequestId(section === 'addition' ? 'ADD-203' : 'EDIT-037');
    setReviewer(REVIEWERS[0]);
    setRejecting(false);
    setRejectionReason('');
    setRejectionNote('');
  }

  const model = {
    setLinkTargetId,
    visibleRequests,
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

  const review = (
    <div className={styles.page}>
      {!renderWorkspace && <header className={styles.pageHeader}>
        <div className={styles.titleBlock}>
          <h1>مراجعة طلبات إضافة المنتجات وتعديلها</h1>
          <p>راجع البطاقة المشتركة، ثم تأكد من أثر القرار على رصيد كل موقع.</p>
          <div className={styles.demoNote}>
            <Info size={16} aria-hidden="true" />
            <span>نموذج تفاعلي ببيانات تجريبية، القرارات تبقى في الذاكرة.</span>
          </div>
        </div>
        <div className={styles.roleControl} role="group" aria-label="المراجع الحالي">
          <span>المراجع</span>
          <div className={styles.roleButtons}>
            {REVIEWERS.map((name) => (
              <button
                key={name}
                type="button"
                aria-pressed={reviewer === name}
                className={reviewer === name ? styles.currentRole : ''}
                onClick={() => { setReviewer(name); onReviewerChange?.(name); }}
              >
                {name}
              </button>
            ))}
          </div>
        </div>
      </header>}

      <div className={styles.pageToolbar}>
        <div className={styles.sectionTabs} role="tablist" aria-label="نوع الطلب">
          <button
            type="button"
            role="tab"
            aria-selected={section === 'addition'}
            className={section === 'addition' ? styles.activeTab : ''}
            onClick={() => changeSection('addition')}
          >
            طلبات الإضافة
            <span>{quantity(requests.filter((request) => request.type === 'addition').length)}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={section === 'modification'}
            className={section === 'modification' ? styles.activeTab : ''}
            onClick={() => changeSection('modification')}
          >
            تعديلات الكتالوج
            <span>{quantity(requests.filter((request) => request.type === 'modification').length)}</span>
          </button>
        </div>
        <button type="button" className={styles.resetButton} onClick={resetPrototype}>
          <RotateCcw size={15} aria-hidden="true" />
          إعادة بيانات التجربة
        </button>
      </div>

      <ProductRequestCardsPrototype model={model} fields={<ProductFields request={selectedRequest} draft={selectedDraft} card={selectedCard} editable={selectedRequest.status === 'pending'} onChange={updateDraft} />} impact={<ImpactTable request={selectedRequest} impact={model.impact} />} decision={<DecisionPanel model={model} />} />
    </div>
  );
  function submitIntake(draft, role) {
    const target = role === 'branch' ? 'الميدان' : role === 'online' ? 'الأونلاين' : draft.location;
    const existing = catalogCards.find(card => card.id === draft.productId);
    const id = 'ADD-' + (205 + requests.length);
    const direct = role !== 'branch';
    const values = draft.kind === 'existing' ? existing : { name: draft.name, family:draft.family || 'glass-vase', price: Number(draft.price), details: draft.details, image: draft.image, marketingScene:draft.includeMarketingScene ? draft.sceneImage : '' };
    const before = existing && draft.kind === 'existing' ? {...existing.stockByLocation} : emptyStock();
    const after = {...before, [target]: (before[target] || 0) + Number(draft.quantity)};
    const productId = draft.kind === 'existing' ? existing.id : 'DA-' + (504 + catalogCards.filter(card => card.kind === 'reviewed').length);
    if (direct) setCatalogCards(current => draft.kind === 'existing'
      ? current.map(card => card.id === productId ? {...card, stockByLocation: after, locations:[...new Set([...(card.locations || []),target])]} : card)
      : [...current, {...values, id: productId, kind: 'reviewed', stockByLocation: after, locations:[target]}]);
    const request = { id, type: 'addition', status: direct ? 'approved' : 'pending', store: target, quantity: Number(draft.quantity), family:values.family, productName: values.name, price: values.price, details: values.details, image: values.image, sceneImage: draft.includeMarketingScene ? draft.sceneImage : '', submittedAt: 'الآن', existingProductId: draft.kind === 'existing' ? existing.id : null,
      ...(direct ? {resolvedBy: role === 'online' ? REVIEWERS[1] : REVIEWERS[0], resolution: 'إضافة مباشرة', resolvedProductId: productId, impactSnapshot: {before, after}} : {}) };
    setRequests(current => [request, ...current]);
    setDrafts(current => ({...current, [id]: {name: values.name, price: String(values.price), details: values.details}}));
    return id;
  }
  function updateLocationStock(productId, stockByLocation) {
    setCatalogCards(current => current.map(card => card.id === productId ? { ...card, stockByLocation, locations:[...new Set([...(card.locations || []),...Object.keys(stockByLocation).filter(site=>stockByLocation[site]>0)])] } : card));
  }
  function submitModification(productId, proposal, role) {
    const card = catalogCards.find(item => item.id === productId);
    const id = 'EDIT-' + (38 + requests.length);
    setRequests(current => [{ id, type: 'modification', status: 'pending', store: role === 'online' ? 'الأونلاين' : 'الميدان', productId, productName: card.name, family: card.family, image: proposal.image || card.image, sceneImage: proposal.includeMarketingScene ? proposal.sceneImage : '', proposal, submittedAt: 'الآن' }, ...current]);
    setDrafts(current => ({ ...current, [id]: proposal }));
    return id;
  }
  return renderWorkspace ? renderWorkspace({ review, catalogCards, requests, submitIntake, submitModification, updateLocationStock }) : review;
}


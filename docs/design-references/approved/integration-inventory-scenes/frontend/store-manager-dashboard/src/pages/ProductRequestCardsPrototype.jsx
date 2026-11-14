/** Accepted photo-card prototype with focused review and manual catalog linking. */
import { useState } from 'react';
import { ArrowLeft, Check, CircleCheck, GitMerge, History, Inbox, Maximize2, Plus, Store, X } from 'lucide-react';
import { formatCurrency } from '../utils/formatters.js';
import Modal from '../components/ui/Modal.jsx';
import { quantityLabel, prototypePhoto } from './productRequestPrototypePhotos.js';
import styles from './ProductRequestCardsPrototype.module.css';
import reviewStyles from './ProductRequestReviewPrototype.module.css';

export default function ProductRequestCardsPrototype({ model, fields, impact, decision }) {
  const [open, setOpen] = useState(false);
  const [history, setHistory] = useState(false);
  const [mode, setMode] = useState('new');
  const [query, setQuery] = useState('');
  const [photoExpanded, setPhotoExpanded] = useState(false);
  const request = model.selectedRequest;
  const pending = model.visibleRequests.filter(item => item.status === 'pending');
  const items = history ? model.visibleRequests.filter(item => item.status !== 'pending') : pending;
  const matches = model.catalogCards.filter(card => `${card.id} ${card.name} ${card.details}`.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()));
  function chooseMode(value) {
    setMode(value);
    model.setLinkTargetId('');
  }
  function show(item) {
    setPhotoExpanded(false);
    model.selectRequest(item.id);
    setMode(item.existingProductId ? 'link' : 'new');
    model.setLinkTargetId(item.existingProductId || '');
    setQuery('');
    setOpen(true);
  }
  const status = item => ({ pending: 'بانتظار المراجعة', approved: 'تم الاعتماد', linked: 'تم الربط بمنتج موجود', rejected: 'مرفوض' }[item.status]);
  const isLinking = mode === 'link' && request.type === 'addition';
  const footerClassName = `${styles.footer} ${request.status === 'pending' && !isLinking ? styles.decisionFooter : ''} ${isLinking ? styles.linkingFooter : ''} ${request.type === 'modification' ? styles.modificationFooter : ''}`;
  const footer = request.status !== 'pending'
    ? <div className={footerClassName}><span className={styles.footerHint}><CircleCheck size={18} aria-hidden="true" />القرار محفوظ في سجل المراجعة</span><button type="button" className={styles.primary} onClick={() => setOpen(false)}>العودة إلى الطلبات<ArrowLeft size={16} aria-hidden="true" /></button></div>
    : model.rejecting ? null : <div className={footerClassName}>
      {request.type === 'addition' && <div className={styles.footerContext}><strong>{request.store}</strong><span>{isLinking && !model.candidate ? 'اختر المنتج الذي ستُضاف كميته إلى هذا المتجر' : `إضافة ${quantityLabel(request.quantity)} إلى رصيد هذا المتجر فقط`}</span></div>}
      {isLinking ? <div className={styles.linkActions}>
        <div className={styles.linkDecisionButtons}>
          <button className={styles.reject} type="button" onClick={() => model.setRejecting(true)}>رفض مع السبب</button>
          <button className={styles.primary} type="button" disabled={!model.candidate} onClick={model.linkDuplicate}>تأكيد الربط وإضافة الكمية<GitMerge size={16} aria-hidden="true" /></button>
        </div>
      </div> : <div className={styles.footerActions}>
        <button type="button" className={styles.primary} onClick={() => request.type === 'addition' ? model.approveAddition(true) : model.approveModification(true)}><Check size={17} aria-hidden="true" />قبول</button>
        <button type="button" className={styles.reject} onClick={() => model.setRejecting(true)}><X size={17} aria-hidden="true" />رفض مع السبب</button>
      </div>}
    </div>;
  return <div className={styles.cardsPage}>
    <div className={styles.toolbar}>
      <div><h2>المنتجات الواردة للمراجعة</h2><p>افتح بطاقة المنتج لمراجعة الصور والبيانات واتخاذ القرار.</p></div>
      <button type="button" onClick={() => setHistory(!history)}><History size={16} aria-hidden="true" />{history ? 'العودة للطلبات المنتظرة' : 'عرض سجل القرارات'}</button>
    </div>
    <div className={styles.grid}>
      {items.map(item => <button type="button" className={styles.card} key={item.id} onClick={() => show(item)} aria-label={`مراجعة ${item.id}`}>
        <span className={styles.media}><img src={prototypePhoto(item)} alt={item.productName} /><span className={styles.badge}>{status(item)}</span></span>
        <div className={styles.cardInfo}>
          <span className={styles.requestMeta}><span dir="ltr">{item.id}</span><span>{item.submittedAt}</span></span>
          <h3>{item.productName}</h3>
          {item.sceneImage && <span className={styles.sceneMeta}>مشهد تسويقي مرفق</span>}
          <p className={styles.store}><Store size={15} aria-hidden="true" />{item.store}<span>{item.type === 'addition' ? quantityLabel(item.quantity) : 'تعديل بيانات مشتركة'}</span></p>
          <div className={styles.cardBottom}><strong>{formatCurrency(item.price || item.proposal.price)}</strong><span className={styles.open}>مراجعة الطلب<ArrowLeft size={16} aria-hidden="true" /></span></div>
        </div>
      </button>)}
    </div>
    {!items.length && <div className={styles.empty} role="status"><Inbox size={32} aria-hidden="true" /><strong>{history ? 'لا توجد قرارات بعد.' : 'انتهت مراجعة الطلبات.'}</strong><p>{history ? 'الطلبات التي تعتمدها أو تربطها أو ترفضها ستظهر هنا.' : 'كل القرارات محفوظة، وتقدر ترجع لها من سجل القرارات.'}</p></div>}
    <Modal isOpen={open} onClose={() => setOpen(false)} title={`مراجعة الطلب ${request.id}`} size="xl" footer={footer}>
      <div className={`${reviewStyles.page} ${styles.review}`} dir="rtl">
        <div className={`${styles.summary} ${photoExpanded ? styles.summaryExpanded : ''}`}>
          <button type="button" className={styles.photoPreview} aria-expanded={photoExpanded} onClick={() => setPhotoExpanded(!photoExpanded)} aria-label={photoExpanded ? 'تصغير صورة المنتج' : 'تكبير صورة المنتج'}><img src={prototypePhoto(request)} alt={request.productName} /><span><Maximize2 size={13} aria-hidden="true" />{photoExpanded ? 'تصغير الصورة' : 'تكبير الصورة'}</span></button>
          <div><p>{status(request)}</p><h3>{request.productName}</h3><p>المتجر المقدّم: <strong>{request.store}</strong></p>{request.type === 'addition' && <p>الكمية المطلوب إضافتها: {quantityLabel(request.quantity)}</p>}<p>{request.details || request.proposal.details}</p></div>
        </div>
        {request.sceneImage && <section className={styles.sceneAttachment} aria-label="المشهد التسويقي المرفق">
          <div>
            <h3>المشهد التسويقي المرفق</h3>
            <p>{request.status === 'approved' ? 'تم اعتماده وسيظهر في معرض الصنف.' : request.status === 'rejected' ? 'رُفض الطلب، ولن يُضاف المشهد إلى الصنف.' : 'راجعه مع صورة القطعة قبل اتخاذ القرار.'}</p>
          </div>
          <img src={request.sceneImage} alt="معاينة المشهد التسويقي المرفق" />
        </section>}
        {request.status === 'pending' && request.type === 'addition' && <>
          <div className={styles.choices} role="group" aria-label="طريقة معالجة الطلب">
            <button type="button" disabled={Boolean(request.existingProductId)} aria-label="إضافة منتج جديد" aria-pressed={mode === 'new'} onClick={() => chooseMode('new')}><Plus size={20} aria-hidden="true" /><span><strong>إضافة منتج جديد</strong><small>بطاقة جديدة في الكتالوج المشترك</small></span>{mode === 'new' && <Check size={17} aria-hidden="true" />}</button>
            <button type="button" aria-label="ربط بمنتج موجود" aria-pressed={mode === 'link'} onClick={() => chooseMode('link')}><GitMerge size={20} aria-hidden="true" /><span><strong>ربط بمنتج موجود</strong><small>نفس الصنف، مع إضافة رصيد المتجر</small></span>{mode === 'link' && <Check size={17} aria-hidden="true" />}</button>
          </div>
          {mode === 'link' && <section className={styles.linkSection} aria-label="اختيار المنتج الموجود">
            <h3>ابحث واختر المنتج الذي يمثّل نفس الصنف</h3>
            <p>ابحث بالاسم أو رقم المنتج أو المواصفات، ثم قارن الصور والتفاصيل. المنتجات المعتمدة منذ قليل تظهر هنا مباشرة.</p>
            <label>البحث في الكتالوج<input aria-label="البحث في الكتالوج" value={query} onChange={event => setQuery(event.target.value)} placeholder="اسم المنتج أو رقمه أو مواصفاته" /></label>
            <div className={styles.results}>{matches.map(card => <button type="button" key={card.id} aria-pressed={model.candidate?.id === card.id} onClick={() => { model.setLinkTargetId(card.id); }}>
              <img src={prototypePhoto(card)} alt={card.name} /><span><strong>{card.name}</strong><small>{card.id} · {formatCurrency(card.price)} · {card.kind === 'reviewed' ? 'اعتُمد خلال هذه المراجعة' : 'موجود في الكتالوج'}</small><small>{card.details}</small></span>{model.candidate?.id === card.id && <Check className={styles.selectedCheck} size={20} aria-hidden="true" />}
            </button>)}</div>
            {!matches.length && <p role="status">لا توجد نتائج. جرّب كلمة أخرى أو رقم المنتج، أو ارجع لإضافة منتج جديد.</p>}
            {model.candidate && <div className={styles.confirm}>
              <h3>نتيجة الربط مع {model.candidate.id}</h3>
              <p>ستُستخدم بطاقة «{model.candidate.name}» بسعرها ومواصفاتها الحالية. ستُضاف {quantityLabel(request.quantity)} إلى رصيد {request.store} فقط. لن يُنشأ منتج آخر، ولن تتغير أرصدة المواقع الأخرى.</p>
              {impact}
              <p>يخرج الطلب من قائمة الانتظار ويُحفظ في سجل القرارات باسم «تم الربط بمنتج موجود».</p>
            </div>}
          </section>}
        </>}
        {(mode === 'new' || request.type === 'modification') && request.status === 'pending' && <>{fields}{impact}{model.rejecting && decision}</>}
        {mode === 'link' && request.status === 'pending' && model.rejecting && decision}
        {request.status !== 'pending' && <>{decision}{impact}<p>{request.status === 'rejected' ? 'الطلب محفوظ في السجل، ولم تُضف كميته إلى أي رصيد.' : 'الطلب محفوظ في السجل. الاعتماد أو الربط لا يمكن تنفيذه مرة ثانية.'}</p></>}
      </div>
    </Modal>
  </div>;
}


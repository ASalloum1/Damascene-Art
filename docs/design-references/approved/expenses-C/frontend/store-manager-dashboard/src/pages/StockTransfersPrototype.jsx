// Temporary transfer-flow model. State stays in memory and shares the intake catalog balances.
import { useRef, useState } from 'react';
import { ArrowLeft, Check, CheckCircle2, CircleAlert, Clock3, MapPin, Package, Plus, RotateCcw, Search, Truck } from 'lucide-react';
import gsap from 'gsap';
import { Flip } from 'gsap/Flip';
import { useGSAP } from '@gsap/react';
import Modal from '../components/ui/Modal.jsx';
import { prototypePhoto, quantityLabel } from './productRequestPrototypePhotos.js';
import styles from './StockTransfersPrototype.module.css';

gsap.registerPlugin(useGSAP, Flip);

const LOCATIONS = ['الميدان', 'باب توما', 'الأونلاين', 'المستودع'];
const ROLE_NAMES = { branch: 'مدير الفرع', stores: 'مدير المتاجر', online: 'مدير الأونلاين' };
const TRANSFER_PRODUCT = 'DA-518';
const initialTransfers = () => [{
  id: 'TR-0204', productId: TRANSFER_PRODUCT, productName: 'صندوق فسيفساء صغير',
  creator: 'مدير المتاجر', sender: 'الميدان', receiver: 'باب توما', sentQuantity: 2,
  receivedQuantity: 0, status: 'awaiting_sender',
}];

const statusLabel = {
  awaiting_sender: 'بانتظار تأكيد المرسل',
  in_transit: 'بالطريق',
  shortage: 'نقص قيد التحقق',
  received: 'اكتمل الاستلام',
};
const statusTone = {
  awaiting_sender: 'statusWaiting',
  in_transit: 'statusMoving',
  shortage: 'statusAttention',
  received: 'statusComplete',
};

function availableAt(product, location, transfers) {
  const physical = product?.stockByLocation?.[location] || 0;
  const reserved = transfers.reduce((sum, transfer) => {
    if (transfer.productId !== product?.id || transfer.sender !== location || !['in_transit', 'shortage'].includes(transfer.status)) return sum;
    return sum + Math.max(0, transfer.sentQuantity - transfer.receivedQuantity);
  }, 0);
  return Math.max(0, physical - reserved);
}

function actualActor(location) {
  if (location === 'الأونلاين') return 'مدير الأونلاين';
  if (location === 'المستودع') return 'مدير المتاجر';
  return `مدير فرع ${location}`;
}

export default function StockTransfersPrototype({ role, catalogCards, updateLocationStock, sharedTransfers, onTransfersChange, creationDraft, onCreationDraftChange, creationOpen, onCreationOpenChange }) {
  const [branchLocation, setBranchLocation] = useState('الميدان');
  const [localTransfers, setLocalTransfers] = useState(initialTransfers);
  const transfers = sharedTransfers || localTransfers;
  const setTransfers = onTransfersChange || setLocalTransfers;
  const [localDraft, setLocalDraft] = useState({ productId: TRANSFER_PRODUCT, sender: 'الميدان', receiver: 'باب توما', quantity: '2' });
  const draft = creationDraft || localDraft;
  const setDraft = onCreationDraftChange || setLocalDraft;
  const [receiptDrafts, setReceiptDrafts] = useState({});
  const [notice, storeNotice] = useState(null);
  const [localCreateOpen, setLocalCreateOpen] = useState(false);
  const createOpen = creationOpen ?? localCreateOpen;
  const setCreateOpen = onCreationOpenChange || setLocalCreateOpen;
  const [productSearch, setProductSearch] = useState('');
  const receiptTokens = useRef(new Set());
  const root = useRef(null);
  const flipState = useRef(null);
  const productById = new Map(catalogCards.map(card => [card.id, card]));
  const visibleLocation = role === 'branch' ? branchLocation : role === 'online' ? 'الأونلاين' : null;
  const ownTransfers = transfers.filter(transfer => (
    role === 'stores'
      || (role === 'online' && (transfer.sender === 'الأونلاين' || transfer.receiver === 'الأونلاين'))
      || (role === 'branch' && (transfer.sender === branchLocation || transfer.receiver === branchLocation))
  ));
  const product = productById.get(draft.productId);
  const searchableProducts = catalogCards.filter(card => card.stockByLocation && `${card.name} ${card.id}`.toLocaleLowerCase().includes(productSearch.trim().toLocaleLowerCase()));
  const senderChoices = role === 'stores' ? LOCATIONS : [visibleLocation];
  const effectiveSender = role === 'stores' ? draft.sender : visibleLocation;
  const effectiveReceiver = draft.receiver === effectiveSender ? LOCATIONS.find(location => location !== effectiveSender) : draft.receiver;
  const receiverChoices = LOCATIONS.filter(location => location !== effectiveSender);
  const free = availableAt(product, effectiveSender, transfers);
  const quantity = Number(draft.quantity);
  const transferState = transfers.map(item => `${item.id}:${item.status}:${item.receivedQuantity}`).join('|');

  useGSAP(() => {
    const media = gsap.matchMedia();
    media.add('(prefers-reduced-motion: no-preference)', () => {
      gsap.from(`.${styles.movement}`, { y: 10, autoAlpha: 0.7, duration: 0.42, stagger: 0.07, ease: 'expo.out' });
    });
    return () => media.revert();
  }, { scope: root, dependencies: [], revertOnUpdate: true });

  useGSAP(() => {
    const state = flipState.current;
    flipState.current = null;
    const media = gsap.matchMedia();
    media.add('(prefers-reduced-motion: no-preference)', () => {
      if (!state) return;
      Flip.from(state, {
        targets: root.current.querySelectorAll('[data-flip-id]'),
        duration: 0.62,
        ease: 'power3.inOut',
        absolute: true,
        fade: true,
      });
      root.current.querySelectorAll(`.${styles.routeProgress}`).forEach((line) => {
        const target = Number(line.style.getPropertyValue('--route-progress'));
        const previous = Number(line.dataset.previousProgress ?? target);
        gsap.fromTo(line, { '--route-progress': previous }, {
          '--route-progress': target,
          duration: 0.62,
          ease: 'power3.inOut',
          clearProps: 'transform',
        });
        delete line.dataset.previousProgress;
      });
    });
    return () => media.revert();
  }, { scope: root, dependencies: [transferState], revertOnUpdate: true });

  function setNotice(text, transferId = null) {
    storeNotice({ text, transferId });
  }

  function actorCanSend(transfer) {
    if (role === 'stores') return transfer.sender === 'المستودع';
    if (role === 'online') return transfer.sender === 'الأونلاين';
    return transfer.sender === branchLocation;
  }

  function actorCanReceive(transfer) {
    if (role === 'stores') return transfer.receiver === 'المستودع';
    if (role === 'online') return transfer.receiver === 'الأونلاين';
    return transfer.receiver === branchLocation;
  }

  function createTransfer(event) {
    event.preventDefault();
    const currentProduct = productById.get(draft.productId);
    if (!currentProduct || effectiveSender === effectiveReceiver || !Number.isInteger(quantity) || quantity < 1 || quantity > availableAt(currentProduct, effectiveSender, transfers)) {
      setNotice('الكمية أكبر من المتاح أو بيانات المسار غير مكتملة. راجع الرصيد والوجهة.');
      return;
    }
    const id = `TR-${String(205 + transfers.length).padStart(4, '0')}`;
    const transfer = {
      id, productId: currentProduct.id, productName: currentProduct.name,
      creator: ROLE_NAMES[role], sender: effectiveSender, receiver: effectiveReceiver,
      sentQuantity: quantity, receivedQuantity: 0, status: 'awaiting_sender',
    };
    setTransfers(current => current.some(item => item.id === id) ? current : [...current, transfer]);
    setDraft(current => ({ ...current, quantity: '1' }));
    setNotice(`انفتح التحويل ${id}. الكمية ما انحجزت بعد، المرسل الفعلي لازم يؤكّد الإرسال.`, id);
    setCreateOpen(false);
  }

  function confirmShipment(transferId) {
    const transfer = transfers.find(item => item.id === transferId);
    if (!transfer || transfer.status !== 'awaiting_sender' || !actorCanSend(transfer)) return;
    const currentProduct = productById.get(transfer.productId);
    if (availableAt(currentProduct, transfer.sender, transfers) < transfer.sentQuantity) {
      setNotice('الرصيد المتاح ما عاد بكفّي. ما تم حجز الكمية.', transferId);
      return;
    }
    captureJourney(transferId);
    setTransfers(current => current.map(item => item.id === transferId && item.status === 'awaiting_sender'
      ? { ...item, status: 'in_transit' }
      : item));
    setNotice(`تأكد إرسال ${quantityLabel(transfer.sentQuantity)} من ${transfer.sender}. بقيت محجوزة خارج المتاح.`, transferId);
  }

  function confirmReceipt(transfer) {
    const draftReceipt = receiptDrafts[transfer.id] || { quantity: '1', token: 1 };
    const token = `${transfer.id}:${draftReceipt.token}`;
    const remaining = transfer.sentQuantity - transfer.receivedQuantity;
    const amount = Number(draftReceipt.quantity);
    if (!['in_transit', 'shortage'].includes(transfer.status) || !Number.isInteger(amount) || amount < 1 || amount > remaining || receiptTokens.current.has(token)) {
      setNotice(`الكمية المستلمة لازم تكون بين ١ و${quantityLabel(remaining)}. ما تغيّر أي رصيد.`, transfer.id);
      return;
    }
    receiptTokens.current.add(token);
    const newReceived = transfer.receivedQuantity + amount;
    const newStatus = newReceived === transfer.sentQuantity ? 'received' : 'shortage';
    const currentProduct = productById.get(transfer.productId);
    captureJourney(transfer.id);
    updateLocationStock(transfer.productId, {
      ...currentProduct.stockByLocation,
      [transfer.sender]: currentProduct.stockByLocation[transfer.sender] - amount,
      [transfer.receiver]: currentProduct.stockByLocation[transfer.receiver] + amount,
    });
    setTransfers(current => current.map(item => item.id === transfer.id && ['in_transit', 'shortage'].includes(item.status)
      ? { ...item, receivedQuantity: newReceived, status: newStatus }
      : item));
    setReceiptDrafts(current => ({ ...current, [transfer.id]: { quantity: String(Math.max(1, remaining - amount)), token: draftReceipt.token + 1 } }));
    setNotice(newStatus === 'shortage'
      ? `استلم ${quantityLabel(amount)}. الباقي ${quantityLabel(remaining - amount)} محجوز وقيد التحقق.`
      : `اكتمل استلام ${transfer.id}. انخصمت الكمية المستلمة من المصدر وانضافت للوجهة مرة واحدة.`, transfer.id);
  }

  function captureJourney(transferId) {
    const article = root.current?.querySelector(`[data-transfer-id="${transferId}"]`);
    if (!article) return;
    const targets = root.current.querySelectorAll('[data-flip-id]');
    flipState.current = Flip.getState(targets);
    const line = article.querySelector(`.${styles.routeProgress}`);
    if (line) line.dataset.previousProgress = line.style.getPropertyValue('--route-progress');
  }

  function resetExample() {
    setTransfers(initialTransfers());
    setReceiptDrafts({});
    receiptTokens.current.clear();
    setBranchLocation('الميدان');
    setDraft({ productId: TRANSFER_PRODUCT, sender: 'الميدان', receiver: 'باب توما', quantity: '2' });
    setProductSearch('');
    setNotice('رجعنا المثال لحالته الأولى: رصيد الميدان ٥، وباب توما ١.');
  }

  function balanceView() {
    const card = productById.get(TRANSFER_PRODUCT);
    if (!card) return null;
    const names = role === 'stores' ? LOCATIONS : [visibleLocation];
    return <section className={styles.balance} aria-label="الأرصدة حسب الصلاحية">
      <div className={styles.balanceHeading}><div><h3>رصيد صندوق الفسيفساء</h3><p>{role === 'stores' ? 'مدير المتاجر يشوف كل المواقع.' : 'المعروض رصيد موقعك فقط. أسماء الوجهات ما بتكشف أرصدتها.'}</p></div><Package size={20}/></div>
      <div className={styles.balanceRows}>{names.map(name => <div key={name}><span>{name}</span><strong>{quantityLabel(card.stockByLocation[name] || 0)}</strong><small>المتاح للتحويل {quantityLabel(availableAt(card, name, transfers))}</small></div>)}</div>
    </section>;
  }

  function actionPanel(transfer) {
    const canSend = transfer.status === 'awaiting_sender' && actorCanSend(transfer);
    const canReceive = ['in_transit', 'shortage'].includes(transfer.status) && actorCanReceive(transfer);
    const remaining = transfer.sentQuantity - transfer.receivedQuantity;
    const receiptDraft = receiptDrafts[transfer.id] || { quantity: '1', token: 1 };
    return <footer className={styles.movementFooter}>
      {canSend && <div className={styles.actionBlock}><p><strong>إجراء المرسل الفعلي:</strong> {actualActor(transfer.sender)} يثبت التسليم. الحجز يصير بعد التأكيد.</p><button type="button" onClick={() => confirmShipment(transfer.id)}><Truck size={17}/>تأكيد إرسال {quantityLabel(transfer.sentQuantity)}</button></div>}
      {canReceive && <div className={`${styles.actionBlock} ${styles.receiptControls}`}>
        <div className={styles.receiptEntry}>
          <h4><label htmlFor={`receipt-${transfer.id}`}>الكمية المستلمة الآن</label></h4>
          <div className={styles.receiptQuantity}>
            <input id={`receipt-${transfer.id}`} aria-label={`الكمية المستلمة الآن ${transfer.id}`} type="number" min="1" max={remaining} value={receiptDraft.quantity} onChange={event => setReceiptDrafts(current => ({ ...current, [transfer.id]: { quantity: event.target.value, token: (current[transfer.id]?.token || 0) + 1 } }))}/>
            <span className={styles.remainder}>باقي محجوز للتحقق: {quantityLabel(remaining)}</span>
          </div>
        </div>
        <button type="button" onClick={() => confirmReceipt(transfer)}><Check size={17}/>تأكيد استلام الكمية</button>
      </div>}
      {!canSend && !canReceive && <p className={styles.waiting}>{transfer.status === 'received' ? <CheckCircle2 size={18}/> : <Clock3 size={18}/>}<span>{transfer.status === 'awaiting_sender' ? `بانتظار ${actualActor(transfer.sender)} لتأكيد الإرسال.` : transfer.status === 'in_transit' || transfer.status === 'shortage' ? `بانتظار ${actualActor(transfer.receiver)} ليعدّ الشحنة.` : 'الاستلام مؤكّد بعد العدّ.'}</span></p>}
    </footer>;
  }

  function route(transfer) {
    const current = transfer.status === 'awaiting_sender' ? 0 : transfer.status === 'in_transit' ? 1 : 2;
    const progress = transfer.status === 'awaiting_sender' ? 0 : transfer.status === 'in_transit' ? 0.5 : transfer.status === 'shortage' ? 0.75 : 1;
    const transitCaption = transfer.status === 'awaiting_sender' ? 'بانتظار التأكيد' : transfer.status === 'in_transit' ? 'الكمية محجوزة' : transfer.status === 'shortage' ? 'قيد التحقق' : 'اكتمل النقل';
    const receiverCaption = transfer.status === 'received' ? 'استلم الكمية' : transfer.status === 'shortage' ? 'وصل جزء، والباقي قيد التحقق' : 'بانتظار الاستلام';
    const steps = [
      { title: transfer.sender, caption: 'محجوز في المصدر', icon: <Package size={21}/> },
      { title: 'النقل', caption: transitCaption, icon: <Truck size={21}/> },
      { title: transfer.receiver, caption: transfer.status === 'received' ? `مستلم لدى ${transfer.receiver}` : receiverCaption, icon: <MapPin size={21}/> },
    ];
    return <div className={styles.route} aria-label={`مسار ${transfer.productName}`}>
      <span className={styles.routeProgress} style={{ '--route-progress': progress }} />
      {steps.map((step, index) => {
        const complete = transfer.status === 'received' || index < current;
        const active = index === current;
        return <div className={`${styles.stop} ${index <= current ? styles.stopReached : ''}`} key={step.title} aria-current={active ? 'step' : undefined}>
          <span className={styles.markerSlot}>
            {active
              ? <span className={styles.locationMarker} data-flip-id={`transfer-${transfer.id}-location`} aria-label={`الموقع الحالي: ${statusLabel[transfer.status]}`}><Package size={18}/><span>هنا الآن</span></span>
              : <span className={`${styles.stopIcon} ${complete ? styles.stopDone : ''}`}>{complete ? <CheckCircle2 size={21}/> : step.icon}</span>}
          </span>
          <span className={styles.stopLabel}><strong>{step.title}</strong><span>{step.caption}</span></span>
        </div>;
      })}
    </div>;
  }

  function transferSummary(transfer) {
    const pending = transfer.sentQuantity - transfer.receivedQuantity;
    return <header className={styles.transferSummary}>
      <div className={styles.productHeading}>
        <span className={styles.productIcon}><Package size={26}/></span>
      <span className={styles.productDetails}>
          <strong>{transfer.productName}</strong>
          <span className={styles.productMeta}>{transfer.id} · أنشأه {transfer.creator} · من {transfer.sender} · الكمية: {quantityLabel(transfer.sentQuantity)} · وصل {quantityLabel(transfer.receivedQuantity)}{pending > 0 ? ` · باقي ${quantityLabel(pending)}` : ''}</span>
        </span>
      </div>
      <span className={`${styles.status} ${styles[statusTone[transfer.status]]}`}><span className={styles.statusDot}/>{statusLabel[transfer.status]}</span>
    </header>;
  }

  function movement(transfer) {
    return <div className={styles.movementGroup} key={transfer.id}><article className={styles.movement} data-status={transfer.status} data-transfer-id={transfer.id}>
      {transferSummary(transfer)}
      {route(transfer)}
      {actionPanel(transfer)}
    </article>{notice?.transferId === transfer.id && <p className={styles.notice} role="status"><Check size={17}/>{notice.text}</p>}</div>;
  }

  function changeDraft(field, value) {
    setDraft(current => {
      const next = { ...current, [field]: value };
      if (field === 'sender' && next.receiver === value) next.receiver = LOCATIONS.find(location => location !== value);
      return next;
    });
  }

  return <section ref={root} className={styles.workspace} aria-labelledby="transfers-heading">
    <header className={styles.heading}><div><h2 id="transfers-heading">تحويلات البضاعة</h2><p>كل حركة إلها منشئ، ومرسل فعلي، ومستلم فعلي. الرصيد بيتغيّر بعد العدّ.</p></div><button className={styles.reset} type="button" onClick={resetExample}><RotateCcw size={16}/>إعادة المثال</button></header>
    <div className={styles.roleRow}><span>الموقع الذي تديره</span>{role === 'branch' ? <select aria-label="فرعك الحالي" value={branchLocation} onChange={event => setBranchLocation(event.target.value)}><option>الميدان</option><option>باب توما</option></select> : <strong>{role === 'online' ? 'الأونلاين' : 'كل المواقع والمستودع'}</strong>}<span className={styles.permission}><CircleAlert size={15}/>{role === 'stores' ? 'صلاحية مدير المتاجر: كل الأرصدة' : 'ما بتشوف إلا رصيد موقعك'}</span></div>
    <div className={styles.tools}><div><h3>التحويلات</h3><p>الوارد والصادر بيعرضوا اسم الوجهة من دون كشف رصيدها.</p></div><button className={styles.openTransfer} type="button" onClick={() => setCreateOpen(true)}><Plus size={17}/>نقل بضاعة</button></div>
    <Modal isOpen={createOpen} onClose={() => { setCreateOpen(false); setProductSearch(''); }} title="نقل بضاعة" size="lg" footer={<div className={styles.transferFooter}><span>الكمية بتنحجز بعد تأكيد المرسل الفعلي.</span><button className={styles.submitTransfer} type="submit" form="transfer-form" disabled={!free || !Number.isInteger(quantity) || quantity < 1 || quantity > free}>إنشاء تحويل<ArrowLeft size={17}/></button></div>}>
      <form id="transfer-form" className={styles.createForm} onSubmit={createTransfer}>
        <div className={styles.productPicker}>
          <label htmlFor="transfer-product-search">ابحث عن الصنف بالاسم أو الرقم</label>
          <div className={styles.productSearch}><Search size={18} aria-hidden="true"/><input id="transfer-product-search" type="search" placeholder="مثال: صندوق فسيفساء أو DA-518" value={productSearch} onChange={event => setProductSearch(event.target.value)} autoComplete="off"/></div>
          {productSearch.trim() && <div className={styles.productResults} role="listbox" aria-label="نتائج البحث عن الأصناف">
            {searchableProducts.map(card => <button key={card.id} type="button" role="option" aria-selected={draft.productId === card.id} onClick={() => { changeDraft('productId', card.id); setProductSearch(''); }}>
              <img src={prototypePhoto(card)} alt={card.name}/><span><strong>{card.name}</strong><small>{card.id}</small></span>{draft.productId === card.id && <Check size={17} aria-label="الصنف المحدد"/>}
            </button>)}
            {!searchableProducts.length && <p>ما لقينا صنف بهالاسم أو الرقم.</p>}
          </div>}
          {product && <div className={styles.selectedProduct}><img src={prototypePhoto(product)} alt={product.name}/><span><strong>{product.name}</strong><small>{product.id}</small></span><Check size={17} aria-hidden="true"/></div>}
        </div>
        <div className={styles.transferFields}>
          <label>من موقع<select aria-label="مصدر التحويل" value={effectiveSender} onChange={event => changeDraft('sender', event.target.value)}>{senderChoices.filter(Boolean).map(location => <option key={location}>{location}</option>)}</select></label>
          <label>إلى موقع<select aria-label="وجهة التحويل" value={effectiveReceiver} onChange={event => changeDraft('receiver', event.target.value)}>{receiverChoices.map(location => <option key={location}>{location}</option>)}</select></label>
        </div>
        <label>الكمية<input aria-label="كمية التحويل" type="number" min="1" max={free} step="1" value={draft.quantity} onChange={event => changeDraft('quantity', event.target.value)} /></label>
        <p className={styles.transferAvailability}>المتاح من {effectiveSender}: {quantityLabel(free)}. اسم الوجهة ظاهر، ورصيدها مخفي حسب الصلاحية.</p>
      </form>
      <div className={styles.modalBalances}>{balanceView()}</div>
    </Modal>
    {ownTransfers.length ? <div className={styles.journeyList}>{ownTransfers.map(item => movement(item))}</div> : <p className={styles.empty}>ما في تحويلات ظاهرة لهالدور. جرّب موقعًا آخر أو أنشئ تحويلًا جديدًا.</p>}
    {notice && !notice.transferId && <p className={styles.notice} role="status"><Check size={17}/>{notice.text}</p>}
  </section>;
}

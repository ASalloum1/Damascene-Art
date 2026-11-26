// Temporary transfer-flow model. State stays in memory and shares the intake catalog balances.
// Extended with full AR/EN i18n, unified English numerals (0-9), and Dark Theme compatibility.
import { useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Check, CheckCircle2, CircleAlert, Clock3, MapPin, Package, Plus, RotateCcw, Search, Truck } from 'lucide-react';
import gsap from 'gsap';
import { Flip } from 'gsap/Flip';
import { useGSAP } from '@gsap/react';
import Modal from '../components/ui/Modal.jsx';
import { prototypePhoto, quantityLabel } from './productRequestPrototypePhotos.js';
import { PRODUCT_EN_NAMES, ROLE_LABELS, displayName, displaySite } from './qrLabelPrototypeUtils.jsx';
import styles from './StockTransfersPrototype.module.css';

gsap.registerPlugin(useGSAP, Flip);

const LOCATIONS = ['الميدان', 'باب توما', 'الأونلاين', 'المستودع'];
const TRANSFER_PRODUCT = 'DA-518';
const initialTransfers = () => [{
  id: 'TR-0204', productId: TRANSFER_PRODUCT, productName: 'صندوق موزاييك يدوي',
  creator: 'مدير المتاجر', sender: 'الميدان', receiver: 'باب توما', sentQuantity: 2,
  receivedQuantity: 0, status: 'awaiting_sender',
}];

const statusLabel = {
  ar: {
    awaiting_sender: 'بانتظار تأكيد المرسل',
    in_transit: 'بالطريق',
    shortage: 'نقص قيد التحقق',
    received: 'اكتمل الاستلام',
  },
  en: {
    awaiting_sender: 'Awaiting Sender',
    in_transit: 'In Transit',
    shortage: 'Shortage Under Review',
    received: 'Received',
  },
};
const statusTone = {
  awaiting_sender: 'statusWaiting',
  in_transit: 'statusMoving',
  shortage: 'statusAttention',
  received: 'statusComplete',
};

function creatorName(creator, isEn) {
  if (!isEn) return creator;
  if (creator === 'مدير المتاجر') return 'Stores Manager';
  if (creator === 'مدير الأونلاين') return 'Online Manager';
  if (creator === 'مدير الفرع') return 'Branch Manager';
  return creator;
}

function availableAt(product, location, transfers) {
  const physical = product?.stockByLocation?.[location] || 0;
  const reserved = transfers.reduce((sum, transfer) => {
    if (transfer.productId !== product?.id || transfer.sender !== location || !['in_transit', 'shortage'].includes(transfer.status)) return sum;
    return sum + Math.max(0, transfer.sentQuantity - transfer.receivedQuantity);
  }, 0);
  return Math.max(0, physical - reserved);
}

function actualActor(location, isEn) {
  if (isEn) {
    if (location === 'الأونلاين') return 'Online Manager';
    if (location === 'المستودع') return 'Stores Manager';
    return `${displaySite(location, 'en')} Branch Manager`;
  }
  if (location === 'الأونلاين') return 'مدير الأونلاين';
  if (location === 'المستودع') return 'مدير المتاجر';
  return `مدير فرع ${location}`;
}

function nextTransferId(transfers, seqRef) {
  const maxExisting = transfers.reduce((max, item) => {
    const match = /^TR-(\d+)$/.exec(item?.id || '');
    return match ? Math.max(max, Number(match[1])) : max;
  }, 204);
  const next = Math.max(seqRef.current, maxExisting) + 1;
  seqRef.current = next;
  return `TR-${String(next).padStart(4, '0')}`;
}

export default function StockTransfersPrototype({
  role,
  lang = 'ar',
  catalogCards,
  updateLocationStock,
  sharedTransfers,
  onTransfersChange,
  creationDraft,
  onCreationDraftChange,
  creationOpen,
  onCreationOpenChange,
  onReceiptConfirmed,
  allocateTransferId,
  onResetCatalog,
}) {
  const isEn = lang === 'en';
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
  const transferSeqRef = useRef(204);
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
  const searchableProducts = catalogCards.filter(card => card.stockByLocation && `${card.name} ${PRODUCT_EN_NAMES[card.id]?.name || ''} ${card.id}`.toLocaleLowerCase().includes(productSearch.trim().toLocaleLowerCase()));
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
      setNotice(isEn ? 'Quantity exceeds available stock or route is incomplete.' : 'الكمية أكبر من المتاح أو بيانات المسار غير مكتملة. راجع الرصيد والوجهة.');
      return;
    }
    const id = allocateTransferId ? allocateTransferId() : nextTransferId(transfers, transferSeqRef);
    const transfer = {
      id, productId: currentProduct.id, productName: currentProduct.name,
      creator: ROLE_LABELS.ar[role], sender: effectiveSender, receiver: effectiveReceiver,
      sentQuantity: quantity, receivedQuantity: 0, status: 'awaiting_sender',
    };
    setTransfers(current => current.some(item => item.id === id) ? current : [transfer, ...current]);
    setDraft(current => ({ ...current, quantity: '1' }));
    setNotice(
      isEn
        ? `Transfer ${id} created. Stock is reserved once the sender confirms dispatch.`
        : `انفتح التحويل ${id}. الكمية ما انحجزت بعد، المرسل الفعلي لازم يؤكّد الإرسال.`,
      id
    );
    setCreateOpen(false);
  }

  function confirmShipment(transferId) {
    const transfer = transfers.find(item => item.id === transferId);
    if (!transfer || transfer.status !== 'awaiting_sender' || !actorCanSend(transfer)) return;
    const currentProduct = productById.get(transfer.productId);
    if (availableAt(currentProduct, transfer.sender, transfers) < transfer.sentQuantity) {
      setNotice(isEn ? 'Available stock is no longer enough.' : 'الرصيد المتاح ما عاد بكفّي. ما تم حجز الكمية.', transferId);
      return;
    }
    captureJourney(transferId);
    setTransfers(current => current.map(item => item.id === transferId && item.status === 'awaiting_sender'
      ? { ...item, status: 'in_transit' }
      : item));
    setNotice(
      isEn
        ? `Dispatch confirmed for ${quantityLabel(transfer.sentQuantity, 'en')} from ${displaySite(transfer.sender, 'en')}. Reserved until counted receipt.`
        : `تأكد إرسال ${quantityLabel(transfer.sentQuantity)} من ${displaySite(transfer.sender, 'ar')}. بقيت محجوزة خارج المتاح.`,
      transferId
    );
  }

  function confirmReceipt(transfer) {
    const draftReceipt = receiptDrafts[transfer.id] || { quantity: '1', token: 1 };
    const token = `${transfer.id}:${draftReceipt.token}`;
    const remaining = transfer.sentQuantity - transfer.receivedQuantity;
    const amount = Number(draftReceipt.quantity);
    if (!['in_transit', 'shortage'].includes(transfer.status) || !Number.isInteger(amount) || amount < 1 || amount > remaining || receiptTokens.current.has(token)) {
      setNotice(
        isEn
          ? `Received quantity must be between 1 and ${remaining}.`
          : `الكمية المستلمة لازم تكون بين 1 و${quantityLabel(remaining)}. ما تغيّر أي رصيد.`,
        transfer.id
      );
      return;
    }
    receiptTokens.current.add(token);
    const newReceived = transfer.receivedQuantity + amount;
    const newStatus = newReceived === transfer.sentQuantity ? 'received' : 'shortage';
    const currentProduct = productById.get(transfer.productId);
    if (!currentProduct) return;
    captureJourney(transfer.id);
    updateLocationStock(transfer.productId, {
      ...currentProduct.stockByLocation,
      [transfer.sender]: Math.max(0, (currentProduct.stockByLocation[transfer.sender] || 0) - amount),
      [transfer.receiver]: (currentProduct.stockByLocation[transfer.receiver] || 0) + amount,
    });
    setTransfers(current => current.map(item => item.id === transfer.id && ['in_transit', 'shortage'].includes(item.status)
      ? { ...item, receivedQuantity: newReceived, status: newStatus }
      : item));
    if (transfer.requestId) {
      onReceiptConfirmed?.(transfer.requestId, transfer.productId, amount, transfer.id);
    }
    setReceiptDrafts(current => ({ ...current, [transfer.id]: { quantity: String(Math.max(1, remaining - amount)), token: draftReceipt.token + 1 } }));
    setNotice(
      newStatus === 'shortage'
        ? isEn
          ? `Received ${quantityLabel(amount, 'en')}. Remaining ${quantityLabel(remaining - amount, 'en')} stays reserved under verification.`
          : `استلم ${quantityLabel(amount)}. الباقي ${quantityLabel(remaining - amount)} محجوز وقيد التحقق.`
        : isEn
        ? `Transfer ${transfer.id} completed. Stock moved from source to destination once.`
        : `اكتمل استلام ${transfer.id}. انخصمت الكمية المستلمة من المصدر وانضافت للوجهة مرة واحدة.`,
      transfer.id
    );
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
    onResetCatalog?.();
    setReceiptDrafts({});
    receiptTokens.current.clear();
    setBranchLocation('الميدان');
    setDraft({ productId: TRANSFER_PRODUCT, sender: 'الميدان', receiver: 'باب توما', quantity: '2' });
    setProductSearch('');
    setNotice(isEn ? 'Example reset to initial state.' : 'رجعنا المثال لحالته الأولى: رصيد الميدان 5، وباب توما 1.');
  }

  function balanceView() {
    const card = productById.get(draft.productId) || productById.get(TRANSFER_PRODUCT);
    if (!card) return null;
    const names = role === 'stores' ? LOCATIONS : [visibleLocation];
    const cardTitle = displayName(card, lang);
    return (
      <section className={styles.balance} aria-label={isEn ? 'Balances by permission' : 'الأرصدة حسب الصلاحية'}>
        <div className={styles.balanceHeading}>
          <div>
            <h3>{isEn ? `${cardTitle} Stock` : `رصيد ${cardTitle}`}</h3>
            <p>{role === 'stores' ? (isEn ? 'Stores Manager sees all locations.' : 'مدير المتاجر يشوف كل المواقع.') : (isEn ? 'Only your site balance is shown.' : 'المعروض رصيد موقعك فقط. أسماء الوجهات ما بتكشف أرصدتها.')}</p>
          </div>
          <Package size={20} />
        </div>
        <div className={styles.balanceRows}>
          {names.map(name => (
            <div key={name}>
              <span>{displaySite(name, lang)}</span>
              <strong>{quantityLabel(card.stockByLocation?.[name] || 0, lang)}</strong>
              <small>{isEn ? 'Available:' : 'المتاح للتحويل'} {quantityLabel(availableAt(card, name, transfers), lang)}</small>
            </div>
          ))}
        </div>
      </section>
    );
  }

  function actionPanel(transfer) {
    const canSend = transfer.status === 'awaiting_sender' && actorCanSend(transfer);
    const canReceive = ['in_transit', 'shortage'].includes(transfer.status) && actorCanReceive(transfer);
    const remaining = transfer.sentQuantity - transfer.receivedQuantity;
    const receiptDraft = receiptDrafts[transfer.id] || { quantity: '1', token: 1 };
    return (
      <footer className={styles.movementFooter}>
        {canSend && (
          <div className={styles.actionBlock}>
            <p>
              <strong>{isEn ? 'Sender action:' : 'إجراء المرسل الفعلي:'}</strong>{' '}
              {isEn ? `${actualActor(transfer.sender, true)} confirms handover. Stock is reserved upon confirmation.` : `${actualActor(transfer.sender, false)} يثبت التسليم. الحجز يصير بعد التأكيد.`}
            </p>
            <button type="button" onClick={() => confirmShipment(transfer.id)}>
              <Truck size={17} />
              {isEn ? `Confirm Dispatch (${quantityLabel(transfer.sentQuantity, 'en')})` : `تأكيد إرسال ${quantityLabel(transfer.sentQuantity)}`}
            </button>
          </div>
        )}
        {canReceive && (
          <div className={`${styles.actionBlock} ${styles.receiptControls}`}>
            <div className={styles.receiptEntry}>
              <h4><label htmlFor={`receipt-${transfer.id}`}>{isEn ? 'Quantity received now' : 'الكمية المستلمة الآن'}</label></h4>
              <div className={styles.receiptQuantity}>
                <input id={`receipt-${transfer.id}`} aria-label={isEn ? `Received qty ${transfer.id}` : `الكمية المستلمة الآن ${transfer.id}`} type="number" min="1" max={remaining} value={receiptDraft.quantity} onChange={event => setReceiptDrafts(current => ({ ...current, [transfer.id]: { quantity: event.target.value, token: (current[transfer.id]?.token || 0) + 1 } }))} />
                <span className={styles.remainder}>{isEn ? 'Reserved remaining:' : 'باقي محجوز للتحقق:'} {quantityLabel(remaining, lang)}</span>
              </div>
            </div>
            <button type="button" onClick={() => confirmReceipt(transfer)}>
              <Check size={17} />
              {isEn ? 'Confirm Received Qty' : 'تأكيد استلام الكمية'}
            </button>
          </div>
        )}
        {!canSend && !canReceive && (
          <p className={styles.waiting}>
            {transfer.status === 'received' ? <CheckCircle2 size={18} /> : <Clock3 size={18} />}
            <span>
              {transfer.status === 'awaiting_sender'
                ? isEn ? `Waiting for ${actualActor(transfer.sender, true)} to confirm dispatch.` : `بانتظار ${actualActor(transfer.sender, false)} لتأكيد الإرسال.`
                : transfer.status === 'in_transit' || transfer.status === 'shortage'
                ? isEn ? `Waiting for ${actualActor(transfer.receiver, true)} to count the shipment.` : `بانتظار ${actualActor(transfer.receiver, false)} ليعدّ الشحنة.`
                : isEn ? 'Receipt confirmed after count.' : 'الاستلام مؤكّد بعد العدّ.'}
            </span>
          </p>
        )}
      </footer>
    );
  }

  function route(transfer) {
    const current = transfer.status === 'awaiting_sender' ? 0 : transfer.status === 'in_transit' ? 1 : 2;
    const progress = transfer.status === 'awaiting_sender' ? 0 : transfer.status === 'in_transit' ? 0.5 : transfer.status === 'shortage' ? 0.75 : 1;
    const transitCaption = isEn
      ? { awaiting_sender: 'Awaiting confirmation', in_transit: 'Reserved in transit', shortage: 'Under verification', received: 'Transfer complete' }[transfer.status]
      : { awaiting_sender: 'بانتظار التأكيد', in_transit: 'الكمية محجوزة', shortage: 'قيد التحقق', received: 'اكتمل النقل' }[transfer.status];
    const receiverCaption = isEn
      ? transfer.status === 'received' ? `Received at ${displaySite(transfer.receiver, 'en')}` : transfer.status === 'shortage' ? 'Partially received, remainder under review' : 'Awaiting receipt'
      : transfer.status === 'received' ? `مستلم لدى ${displaySite(transfer.receiver, 'ar')}` : transfer.status === 'shortage' ? 'وصل جزء، والباقي قيد التحقق' : 'بانتظار الاستلام';
    const steps = [
      { title: displaySite(transfer.sender, lang), caption: isEn ? 'Held at source' : 'محجوز في المصدر', icon: <Package size={21} /> },
      { title: isEn ? 'Transit' : 'النقل', caption: transitCaption, icon: <Truck size={21} /> },
      { title: displaySite(transfer.receiver, lang), caption: receiverCaption, icon: <MapPin size={21} /> },
    ];
    return (
      <div className={styles.route} aria-label={isEn ? `Route for ${displayName({ id: transfer.productId, name: transfer.productName }, 'en')}` : `مسار ${transfer.productName}`}>
        <span className={styles.routeProgress} style={{ '--route-progress': progress }} />
        {steps.map((step, index) => {
          const complete = transfer.status === 'received' || index < current;
          const active = index === current;
          return (
            <div className={`${styles.stop} ${index <= current ? styles.stopReached : ''}`} key={step.title} aria-current={active ? 'step' : undefined}>
              <span className={styles.markerSlot}>
                {active ? (
                  <span className={styles.locationMarker} data-flip-id={`transfer-${transfer.id}-location`}>
                    <Package size={18} />
                    <span>{isEn ? 'Here now' : 'هنا الآن'}</span>
                  </span>
                ) : (
                  <span className={`${styles.stopIcon} ${complete ? styles.stopDone : ''}`}>
                    {complete ? <CheckCircle2 size={21} /> : step.icon}
                  </span>
                )}
              </span>
              <span className={styles.stopLabel}>
                <strong>
                  {step.title}
                  {active && <span className={styles.mobileHereNow}>{isEn ? ' · Here now' : ' · هنا الآن'}</span>}
                </strong>
                <span>{step.caption}</span>
              </span>
            </div>
          );
        })}
      </div>
    );
  }

  function transferSummary(transfer) {
    const pending = transfer.sentQuantity - transfer.receivedQuantity;
    const pTitle = displayName({ id: transfer.productId, name: transfer.productName }, lang);
    return (
      <header className={styles.transferSummary}>
        <div className={styles.productHeading}>
          <span className={styles.productIcon}><Package size={26} /></span>
          <span className={styles.productDetails}>
            <strong>{pTitle}</strong>
            <span className={styles.productMeta}>
              {isEn
                ? `${transfer.id}${transfer.requestId ? ` · Req ${transfer.requestId}` : ''} · By ${creatorName(transfer.creator, true)} · From ${displaySite(transfer.sender, 'en')} · Qty: ${quantityLabel(transfer.sentQuantity, 'en')} · Received: ${quantityLabel(transfer.receivedQuantity, 'en')}${pending > 0 ? ` · Remaining: ${quantityLabel(pending, 'en')}` : ''}`
                : `${transfer.id}${transfer.requestId ? ` · طلب ${transfer.requestId}` : ''} · أنشأه ${transfer.creator} · من ${displaySite(transfer.sender, 'ar')} · الكمية: ${quantityLabel(transfer.sentQuantity)} · وصل ${quantityLabel(transfer.receivedQuantity)}${pending > 0 ? ` · باقي ${quantityLabel(pending)}` : ''}`}
            </span>
          </span>
        </div>
        <span className={`${styles.status} ${styles[statusTone[transfer.status]]}`}>
          <span className={styles.statusDot} />
          {statusLabel[lang][transfer.status]}
        </span>
      </header>
    );
  }

  function movement(transfer) {
    return (
      <div className={styles.movementGroup} key={transfer.id}>
        <article className={styles.movement} data-status={transfer.status} data-transfer-id={transfer.id}>
          {transferSummary(transfer)}
          {route(transfer)}
          {actionPanel(transfer)}
        </article>
        {notice?.transferId === transfer.id && <p className={styles.notice} role="status"><Check size={17} />{notice.text}</p>}
      </div>
    );
  }

  function changeDraft(field, value) {
    setDraft(current => {
      const next = { ...current, [field]: value };
      if (field === 'sender' && next.receiver === value) next.receiver = LOCATIONS.find(location => location !== value);
      return next;
    });
  }

  const DirArrow = isEn ? ArrowRight : ArrowLeft;

  return (
    <section ref={root} className={styles.workspace} aria-labelledby="transfers-heading">
      <header className={styles.heading}>
        <div>
          <h2 id="transfers-heading">{isEn ? 'Stock Transfers' : 'تحويلات البضاعة'}</h2>
          <p>{isEn ? 'Every movement tracks creator, actual sender, and counted receiver. Stock changes only after count.' : 'كل حركة إلها منشئ، ومرسل فعلي، ومستلم فعلي. الرصيد بيتغيّر بعد العدّ.'}</p>
        </div>
        <button className={styles.reset} type="button" onClick={resetExample}>
          <RotateCcw size={16} />
          {isEn ? 'Reset Example' : 'إعادة المثال'}
        </button>
      </header>
      <div className={styles.roleRow}>
        <span>{isEn ? 'Managed location' : 'الموقع الذي تديره'}</span>
        {role === 'branch' ? (
          <select aria-label={isEn ? 'Your branch' : 'فرعك الحالي'} value={branchLocation} onChange={event => setBranchLocation(event.target.value)}>
            <option value="الميدان">{displaySite('الميدان', lang)}</option>
            <option value="باب توما">{displaySite('باب توما', lang)}</option>
          </select>
        ) : (
          <strong>{role === 'online' ? displaySite('الأونلاين', lang) : (isEn ? 'All Sites & Warehouse' : 'كل المواقع والمستودع')}</strong>
        )}
        <span className={styles.permission}>
          <CircleAlert size={15} />
          {role === 'stores' ? (isEn ? 'Stores Manager: all balances visible' : 'صلاحية مدير المتاجر: كل الأرصدة') : (isEn ? 'Only your site balance is visible' : 'ما بتشوف إلا رصيد موقعك')}
        </span>
      </div>
      <div className={styles.tools}>
        <div>
          <h3>{isEn ? 'Transfers' : 'التحويلات'}</h3>
          <p>{isEn ? 'Incoming and outgoing rows show destination name without exposing its stock.' : 'الوارد والصادر بيعرضوا اسم الوجهة من دون كشف رصيدها.'}</p>
        </div>
        <button className={styles.openTransfer} type="button" onClick={() => setCreateOpen(true)}>
          <Plus size={17} />
          {isEn ? 'Transfer Stock' : 'نقل بضاعة'}
        </button>
      </div>
      <Modal
        isOpen={createOpen}
        onClose={() => { setCreateOpen(false); setProductSearch(''); }}
        title={isEn ? 'Transfer Stock' : 'نقل بضاعة'}
        size="lg"
        footer={
          <div className={styles.transferFooter}>
            <span>{isEn ? 'Quantity is reserved after the actual sender confirms.' : 'الكمية بتنحجز بعد تأكيد المرسل الفعلي.'}</span>
            <button className={styles.submitTransfer} type="submit" form="transfer-form" disabled={!free || !Number.isInteger(quantity) || quantity < 1 || quantity > free}>
              {isEn ? 'Create Transfer' : 'إنشاء تحويل'}
              <DirArrow size={17} />
            </button>
          </div>
        }
      >
        <form id="transfer-form" className={styles.createForm} dir={isEn ? 'ltr' : 'rtl'} onSubmit={createTransfer}>
          <div className={styles.productPicker}>
            <label htmlFor="transfer-product-search">{isEn ? 'Search product by name or SKU' : 'ابحث عن الصنف بالاسم أو الرقم'}</label>
            <div className={styles.productSearch}>
              <Search size={18} aria-hidden="true" />
              <input id="transfer-product-search" type="search" placeholder={isEn ? 'e.g. Mosaic Box or DA-518' : 'مثال: صندوق موزاييك أو DA-518'} value={productSearch} onChange={event => setProductSearch(event.target.value)} autoComplete="off" />
            </div>
            {productSearch.trim() && (
              <div className={styles.productResults} role="listbox">
                {searchableProducts.map(card => (
                  <button key={card.id} type="button" role="option" aria-selected={draft.productId === card.id} onClick={() => { changeDraft('productId', card.id); setProductSearch(''); }}>
                    <img src={prototypePhoto(card)} alt={displayName(card, lang)} />
                    <span><strong>{displayName(card, lang)}</strong><small>{card.id}</small></span>
                    {draft.productId === card.id && <Check size={17} />}
                  </button>
                ))}
                {!searchableProducts.length && <p>{isEn ? 'No matching product found.' : 'ما لقينا صنف بهالاسم أو الرقم.'}</p>}
              </div>
            )}
            {product && (
              <div className={styles.selectedProduct}>
                <img src={prototypePhoto(product)} alt={displayName(product, lang)} />
                <span><strong>{displayName(product, lang)}</strong><small>{product.id}</small></span>
                <Check size={17} aria-hidden="true" />
              </div>
            )}
          </div>
          <div className={styles.transferFields}>
            <label>
              {isEn ? 'From location' : 'من موقع'}
              <select value={effectiveSender} onChange={event => changeDraft('sender', event.target.value)}>
                {senderChoices.filter(Boolean).map(location => <option key={location} value={location}>{displaySite(location, lang)}</option>)}
              </select>
            </label>
            <label>
              {isEn ? 'To location' : 'إلى موقع'}
              <select value={effectiveReceiver} onChange={event => changeDraft('receiver', event.target.value)}>
                {receiverChoices.map(location => <option key={location} value={location}>{displaySite(location, lang)}</option>)}
              </select>
            </label>
          </div>
          <label>
            {isEn ? 'Quantity' : 'الكمية'}
            <input type="number" min="1" max={free} step="1" value={draft.quantity} onChange={event => changeDraft('quantity', event.target.value)} />
          </label>
          <p className={styles.transferAvailability}>
            {isEn
              ? `Available at ${displaySite(effectiveSender, 'en')}: ${quantityLabel(free, 'en')}. Destination name is shown while its stock remains private.`
              : `المتاح من ${displaySite(effectiveSender, 'ar')}: ${quantityLabel(free)}. اسم الوجهة ظاهر، ورصيدها مخفي حسب الصلاحية.`}
          </p>
        </form>
        <div className={styles.modalBalances}>{balanceView()}</div>
      </Modal>
      {ownTransfers.length ? <div className={styles.journeyList}>{ownTransfers.map(item => movement(item))}</div> : <p className={styles.empty}>{isEn ? 'No transfers visible for this role.' : 'ما في تحويلات ظاهرة لهالدور. جرّب موقعاً آخر أو أنشئ تحويلاً جديداً.'}</p>}
      {notice && !notice.transferId && <p className={styles.notice} role="status"><Check size={17} />{notice.text}</p>}
    </section>
  );
}

// Transfer card parts ported from the approved #130 prototype (StockTransfersPrototype, commit 24c50983):
// the product summary line, the three-stop route with «هنا الآن», the actor texts and the balances block.
// Both the Admin and the store-manager transfers tabs render them over the real transfer payload.
import { useRef } from 'react';
import gsap from 'gsap';
import { Flip } from 'gsap/Flip';
import { useGSAP } from '@gsap/react';
import { CheckCircle2, MapPin, Package, Truck } from 'lucide-react';
import './approvedRestockTheme.css';
import styles from './stockTransfers.module.css';

export const transferStyles = styles;

gsap.registerPlugin(useGSAP, Flip);

/**
 * The prototype's transfer motion: the cards rise in once, and after a ship or receive the «هنا الآن» marker
 * flies to its new stop while the route line grows. Both skip under prefers-reduced-motion.
 * Put `scope` on the section, `data-transfer-id` on each card, and call `captureJourney(id)` before the action;
 * call `forgetJourney()` when the action fails so a later refresh does not replay it.
 */
export function useTransferMotion(transfers) {
  const scope = useRef(null);
  const flipState = useRef(null);
  const hasTransfers = transfers.length > 0;
  const transferState = transfers.map((item) => `${item.id}:${item.status}:${item.received_quantity}`).join('|');

  useGSAP(() => {
    if (!hasTransfers) return undefined;
    const media = gsap.matchMedia();
    media.add('(prefers-reduced-motion: no-preference)', () => {
      gsap.from(`.${styles.movement}`, { y: 10, autoAlpha: 0.7, duration: 0.42, stagger: 0.07, ease: 'expo.out' });
    });
    return () => media.revert();
  }, { scope, dependencies: [hasTransfers], revertOnUpdate: true });

  useGSAP(() => {
    const state = flipState.current;
    flipState.current = null;
    const media = gsap.matchMedia();
    media.add('(prefers-reduced-motion: no-preference)', () => {
      if (!state) return;
      Flip.from(state, {
        targets: scope.current.querySelectorAll('[data-flip-id]'),
        duration: 0.62,
        ease: 'power3.inOut',
        absolute: true,
        fade: true,
      });
      scope.current.querySelectorAll(`.${styles.routeProgress}`).forEach((line) => {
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
  }, { scope, dependencies: [transferState], revertOnUpdate: true });

  function captureJourney(transferId) {
    const article = scope.current?.querySelector(`[data-transfer-id="${transferId}"]`);
    if (!article) return;
    flipState.current = Flip.getState(scope.current.querySelectorAll('[data-flip-id]'));
    const line = article.querySelector(`.${styles.routeProgress}`);
    if (line) line.dataset.previousProgress = line.style.getPropertyValue('--route-progress');
  }

  function forgetJourney() {
    flipState.current = null;
    scope.current?.querySelectorAll('[data-previous-progress]').forEach((line) => { delete line.dataset.previousProgress; });
  }

  return { scope, captureJourney, forgetJourney };
}

const STATUS = {
  awaiting_sender: { label: 'بانتظار تأكيد المرسل', tone: 'statusWaiting' },
  in_transit: { label: 'بالطريق', tone: 'statusMoving' },
  shortage: { label: 'نقص قيد التحقق', tone: 'statusAttention' },
  received: { label: 'اكتمل الاستلام', tone: 'statusComplete' },
  resolved: { label: 'أُغلقت المتابعة', tone: 'statusResolved' },
};

/** The person who acts for a location, as the prototype names them. */
export function actualActor(location) {
  if (location?.kind === 'online') return 'مدير الأونلاين';
  if (location?.kind === 'warehouse') return 'مدير المتاجر';
  return `مدير فرع ${location?.name ?? ''}`;
}

export function TransferSummary({ transfer, qty }) {
  const status = STATUS[transfer.status] ?? STATUS.awaiting_sender;
  const pending = transfer.outstanding_quantity;
  const meta = [
    transfer.reference,
    transfer.request_number ? `طلب ${transfer.request_number}` : null,
    transfer.creator_name ? `أنشأه ${transfer.creator_name}` : null,
    `من ${transfer.from.name}`,
    `الكمية: ${qty(transfer.quantity)}`,
    `وصل ${qty(transfer.received_quantity)}`,
    pending > 0 ? `باقي ${qty(pending)}` : null,
  ].filter(Boolean).join(' · ');
  return (
    <header className={styles.transferSummary}>
      <div className={styles.productHeading}>
        <span className={styles.productIcon}><Package size={26} aria-hidden="true" /></span>
        <span className={styles.productDetails}>
          <strong>{transfer.product_name}</strong>
          <span className={styles.productMeta}>{meta}</span>
        </span>
      </div>
      <span className={`${styles.status} ${styles[status.tone]}`}>
        <span className={styles.statusDot} />
        {status.label}
      </span>
    </header>
  );
}

export function TransferRoute({ transfer }) {
  const { status } = transfer;
  const current = status === 'awaiting_sender' ? 0 : status === 'in_transit' ? 1 : 2;
  const progress = status === 'awaiting_sender' ? 0 : status === 'in_transit' ? 0.5 : status === 'shortage' ? 0.75 : 1;
  const transitCaption = { awaiting_sender: 'بانتظار التأكيد', in_transit: 'الكمية محجوزة', shortage: 'قيد التحقق', received: 'اكتمل النقل', resolved: 'أُغلقت المتابعة' }[status];
  const receiverCaption = status === 'received' || status === 'resolved'
    ? `مستلم لدى ${transfer.to.name}`
    : status === 'shortage' ? 'وصل جزء، والباقي قيد التحقق' : 'بانتظار الاستلام';
  const steps = [
    { title: transfer.from.name, caption: 'محجوز في المصدر', icon: <Package size={21} /> },
    { title: 'النقل', caption: transitCaption, icon: <Truck size={21} /> },
    { title: transfer.to.name, caption: receiverCaption, icon: <MapPin size={21} /> },
  ];
  return (
    <div className={styles.route} aria-label={`مسار ${transfer.product_name}`}>
      <span className={styles.routeProgress} style={{ '--route-progress': progress }} />
      {steps.map((step, index) => {
        const complete = status === 'received' || status === 'resolved' || index < current;
        const active = index === current;
        return (
          <div className={`${styles.stop} ${index <= current ? styles.stopReached : ''}`} key={index} aria-current={active ? 'step' : undefined}>
            <span className={styles.markerSlot}>
              {active ? (
                <span className={styles.locationMarker} data-flip-id={`transfer-${transfer.id}-location`}><Package size={18} /><span>هنا الآن</span></span>
              ) : (
                <span className={`${styles.stopIcon} ${complete ? styles.stopDone : ''}`}>{complete ? <CheckCircle2 size={21} /> : step.icon}</span>
              )}
            </span>
            <span className={styles.stopLabel}>
              <strong>{step.title}{active ? <span className={styles.mobileHereNow}> · هنا الآن</span> : null}</strong>
              <span>{step.caption}</span>
            </span>
          </div>
        );
      })}
    </div>
  );
}

/** The sender's or receiver's waiting line when this viewer has no action on the transfer. */
export function waitingText(transfer) {
  if (transfer.status === 'awaiting_sender') return `بانتظار ${actualActor(transfer.from)} لتأكيد الإرسال.`;
  if (transfer.status === 'in_transit' || transfer.status === 'shortage') return `بانتظار ${actualActor(transfer.to)} ليعدّ الشحنة.`;
  return 'الاستلام مؤكّد بعد العدّ.';
}

/** The create window's balances block: every location for the stores manager, only the viewer's own otherwise. */
export function TransferBalances({ productName, rows, allLocations, qty }) {
  return (
    <section className={styles.balance} aria-label="أرصدة الصنف المختار">
      <div className={styles.balanceHeading}>
        <div>
          <h3>رصيد {productName}</h3>
          <p>{allLocations ? 'مدير المتاجر يشوف كل المواقع.' : 'المعروض رصيد موقعك فقط. أسماء الوجهات ما بتكشف أرصدتها.'}</p>
        </div>
        <Package size={20} aria-hidden="true" />
      </div>
      <div className={styles.balanceRows}>
        {rows.map((row) => (
          <div key={row.store_id}>
            <span>{row.store_name}</span>
            <strong>{qty(row.quantity)}</strong>
            <small>المتاح للتحويل {qty(row.available_quantity)}</small>
          </div>
        ))}
      </div>
    </section>
  );
}

// One request on its own page (spec #245). The board and the log both open it.
// Round 4 (#244): the request page R1 the owner kept from round 3, a band under the header
// («حالة الطلب») that says where the request is and what comes next. While it is open: the
// route, the one next step (send the price, or «العميل وافق»), and «رفض الطلب» and
// «إغلاق الطلب» as separate buttons. Once accepted: the route, the agreed price and the
// amount received, «تم الشحن» or «تم التسليم», and «إلغاء الطلب». Once it ended: how, when,
// why, what the customer sees, and that it is now in the log.

import {
  Archive, ArrowLeft, ArrowRight, Ban, Check, CheckCircle2, History, Mail, PackageCheck, ThumbsUp, Truck, Undo2,
} from 'lucide-react';
import SendIcon from '../SendIcon.jsx';
import { isolateMoney } from '../inlineValue.jsx';
import {
  ContactBlock, CustomerSees, DeliveryFlag, ReplyNote, RequestFacts, RequestItems, RequestPhoto, RestorationNote, StatusPill, TypeTag,
  scopeClass, useSettledPress, whatLine,
} from './RequestParts.jsx';
import {
  ROUTE, collectedAmount, formatDate, formatMoney, isExecuting, isOpen, mainAction, requestKind, requestReference, routeStep, statusLabel,
} from './requestsModel.js';
import p from './RequestParts.module.css';
import s from './RequestsBoard.module.css';
import d from './RequestPage.module.css';

const pick = (english, ar, en) => (english ? en : ar);

const ENDINGS = {
  rejected: {
    icon: Ban,
    title: ['رُفض الطلب', 'Request rejected'],
    by: ['رفضه المتجر في', 'Rejected by the store on'],
    reasonLabel: ['سبب الرفض', 'Reason'],
    noReason: ['لم يُكتب سبب للرفض.', 'No reason was written.'],
    customer: ['يراه العميل «مرفوض» في «طلباتي»، مع السبب.', 'The customer sees Rejected in My orders, with the reason.'],
    customerNoReason: ['يراه العميل «مرفوض» في «طلباتي».', 'The customer sees Rejected in My orders.'],
  },
  closed: {
    icon: Archive,
    title: ['أُغلق الطلب', 'Request closed'],
    by: ['أُغلق قبل القرار في', 'Closed before a decision on'],
    why: ['انتهى الاستفسار، أو قرّر العميل عدم المتابعة.', 'The inquiry ended, or the customer chose not to go on.'],
    reasonLabel: ['ملاحظة الإغلاق', 'Closing note'],
    noReason: ['لم تُكتب ملاحظة.', 'No note was written.'],
    customer: ['يراه العميل «مغلق» مع دعوة للتواصل معنا. لا يرى الملاحظة.', 'The customer sees Closed with an invitation to contact us, not the note.'],
  },
  cancelled: {
    icon: Undo2,
    title: ['أُلغي الطلب بعد قبوله', 'Cancelled after acceptance'],
    by: ['ألغاه مدير المتاجر في', 'Cancelled by the Stores Manager on'],
    reasonLabel: ['سبب الإلغاء', 'Reason'],
    noReason: ['لم يُكتب سبب للإلغاء.', 'No reason was written.'],
    customer: ['يراه العميل «ملغي» في «طلباتي».', 'The customer sees Cancelled in My orders.'],
  },
};

/** How a request ended without delivery, or null. */
function endingOf(request) {
  if (request.status === 'cancelled') return { kind: 'cancelled', at: request.cancellation?.at, reason: request.cancellation?.reason ?? null };
  if (request.status === 'rejected' || request.status === 'closed') {
    return { kind: request.status, at: request.decision?.at, reason: request.decision?.reason ?? null };
  }
  return null;
}

/**
 * @param onDialog `(kind, request)` opens the quote, accept, deliver, reject, close or cancel dialog
 * @param onMarkUnread omitted where unread does not apply (a request off the board)
 * @param onShowLog opens the log, for a request that is in it
 */
export default function RequestPage({ request, english, actions, onDialog, onBack, backLabel, onMarkUnread, onShowLog }) {
  const BackIcon = english ? ArrowLeft : ArrowRight;
  const t = (ar, en) => pick(english, ar, en);
  const kind = requestKind(request);
  return (
    <div className={`${scopeClass} ${s.page}`}>
      <nav className={s.crumbs} aria-label={t('مسار الصفحة', 'Breadcrumb')}>
        <button type="button" className={s.backBtn} onClick={onBack}>
          <BackIcon size={16} aria-hidden="true" />
          {backLabel}
        </button>
        <span aria-hidden="true">/</span>
        <span>{requestReference(request, english)}</span>
      </nav>

      <header className={s.pageHead}>
        <div>
          <p className={s.pageRef}>
            <TypeTag type={kind} english={english} />
            <StatusPill status={request.status} english={english} />
            <DeliveryFlag request={request} english={english} />
          </p>
          <h2 className={s.pageTitle}><bdi>{request.organization?.name ?? request.customer.name}</bdi></h2>
          {/* A restoration's note has its own panel below. */}
          {kind === 'restoration' ? null : <p className={s.pageWhat}>{whatLine(request, english)}</p>}
        </div>
        {onMarkUnread ? (
          <button type="button" className={s.unreadBtn} onClick={onMarkUnread}>
            <Mail size={14} aria-hidden="true" />
            {t('تحديد كغير مقروء', 'Mark unread')}
          </button>
        ) : null}
      </header>

      <StatusBand request={request} english={english} actions={actions} onDialog={onDialog} onShowLog={onShowLog} />

      <div className={s.pageGrid}>
        <div className={s.main}>
          {kind === 'restoration' ? (
            <section className={s.panel} aria-labelledby="rq-note">
              <h3 id="rq-note" className={s.panelTitle}>{t('ملاحظة العميل', 'Customer note')}</h3>
              <RestorationNote request={request} english={english} />
            </section>
          ) : (
            <>
              <section className={s.panel} aria-labelledby="rq-items">
                <h3 id="rq-items" className={s.panelTitle}>{t('المنتجات المطلوبة', 'Requested products')}</h3>
                <RequestItems request={request} english={english} />
              </section>
              <section className={s.panel} aria-labelledby="rq-details">
                <h3 id="rq-details" className={s.panelTitle}>{t('تفاصيل الطلب', 'Request details')}</h3>
                <RequestFacts request={request} english={english} />
              </section>
            </>
          )}
          <ReplyNote request={request} english={english} />
        </div>
        <div className={s.aside}>
          <section className={s.panel} aria-labelledby="rq-contact">
            <h3 id="rq-contact" className={s.panelTitle}>{t('التواصل مع العميل', 'Contact the customer')}</h3>
            <ContactBlock request={request} english={english} actions={actions} />
          </section>
          <section className={s.panel} aria-labelledby="rq-photo">
            <h3 id="rq-photo" className={s.panelTitle}>{t('الصورة المرجعية', 'Reference photo')}</h3>
            <RequestPhoto request={request} english={english} />
          </section>
        </div>
      </div>
    </div>
  );
}

/** The route, with the step the request is at; `ended` greys it out. */
function RouteStepper({ request, english }) {
  const reached = routeStep(request);
  const delivered = request.status === 'completed';
  return (
    <ol className={d.stepper} aria-label={pick(english, 'طريق الطلب', 'A request’s route')}>
      {ROUTE.map((step, index) => {
        const done = index < reached || (delivered && index === reached);
        const current = index === reached && !delivered;
        return (
          <li key={step.en} data-done={done ? '' : undefined} aria-current={current ? 'step' : undefined}>
            <span className={d.stepDot} aria-hidden="true">{done ? <Check size={12} /> : null}</span>
            <span>{step[english ? 'en' : 'ar']}</span>
          </li>
        );
      })}
    </ol>
  );
}

/** The agreed price and the amount received, recorded once at delivery (#263). */
function MoneyFigures({ request, english }) {
  const delivered = request.status === 'completed';
  return (
    <dl className={d.money}>
      <div>
        <dt>{pick(english, 'السعر المتفق عليه', 'Agreed price')}</dt>
        <dd>{formatMoney(request.decision.price, english)}</dd>
      </div>
      <div>
        <dt>{pick(english, 'المقبوض', 'Received')}</dt>
        {delivered ? (
          <dd data-tone="success">{formatMoney(collectedAmount(request), english)}</dd>
        ) : request.status === 'cancelled' ? (
          <dd data-muted="">{pick(english, 'لا شيء', 'Nothing')}</dd>
        ) : (
          <dd data-muted="">{pick(english, 'يُسجَّل عند التسليم', 'Recorded at delivery')}</dd>
        )}
      </div>
    </dl>
  );
}

function AcceptedLine({ request, english }) {
  return (
    <p className={d.acceptedLine}>
      <CheckCircle2 size={16} aria-hidden="true" />
      {isolateMoney(pick(
        english,
        `قُبل في ${formatDate(request.decision.at, false)} بسعر ${formatMoney(request.decision.price, false)}`,
        `Accepted on ${formatDate(request.decision.at, true)} at ${formatMoney(request.decision.price, true)}`,
      ))}
    </p>
  );
}

function InTheLog({ english, onShowLog, ended }) {
  return (
    <p className={d.logLine}>
      <History size={15} aria-hidden="true" />
      <span>
        {ended
          ? pick(english, 'يظهر في السجلّ، ضمن «انتهت دون تنفيذ».', 'It shows in the log, under “Ended without being made”.')
          : pick(english, 'يظهر قبض المبلغ في السجلّ.', 'The payment shows in the log.')}
      </span>
      {onShowLog ? (
        <button type="button" className={d.linkBtn} onClick={onShowLog}>{pick(english, 'فتح السجلّ', 'Open the log')}</button>
      ) : null}
    </p>
  );
}

function SaveError({ request, actions }) {
  if (actions.errorKey !== request.key) return null;
  return <p className={d.error} role="alert">{actions.errorText}</p>;
}

/** «حالة الطلب»: where the request is, and the next step. */
function StatusBand({ request, english, actions, onDialog, onShowLog }) {
  const t = (ar, en) => pick(english, ar, en);
  const label = t('حالة الطلب', 'Request status');
  const pending = actions.busyKey === `status:${request.key}`;
  const settled = useSettledPress(mainAction(request.status));
  /** A press on the main button, unless it just took another button's place. */
  const press = (run) => () => {
    if (settled()) run();
  };

  if (isOpen(request)) {
    const priced = request.status === 'awaiting_customer';
    return (
      <section className={d.band} data-state={priced ? 'customer' : 'ours'} aria-label={label}>
        <div className={d.bandIntro}>
          <h3 className={d.bandTitle}>{priced ? statusLabel(request.status, english) : t('الدور عندنا', 'Our turn')}</h3>
          <p className={d.bandLead}>
            {priced && request.quote
              ? isolateMoney(t(
                `أرسلنا السعر ${formatMoney(request.quote.price, false)} في ${formatDate(request.quote.at, false, true)}. حين يوافق العميل اضغط «العميل وافق».`,
                `We sent ${formatMoney(request.quote.price, true)} on ${formatDate(request.quote.at, true, true)}. When the customer approves, press “Customer approved”.`,
              ))
              : priced
                ? t('حين يوافق العميل على السعر اضغط «العميل وافق».', 'When the customer approves the price, press “Customer approved”.')
                : t('تواصل مع العميل في الرسائل، ثم أرسل له السعر.', 'Talk with the customer in Messages, then send them the price.')}
          </p>
          <CustomerSees request={request} english={english} />
        </div>
        <RouteStepper request={request} english={english} />
        <div className={d.actions}>
          {priced ? (
            <>
              <button type="button" className={p.btn} data-tone="primary" disabled={!actions.accept} onClick={press(() => onDialog('accept', request))}>
                <ThumbsUp size={15} aria-hidden="true" />
                {t('العميل وافق', 'Customer approved')}
              </button>
              <button type="button" className={p.btn} disabled={!actions.quote} onClick={() => onDialog('quote', request)}>
                <SendIcon size={15} aria-hidden="true" />
                {t('أرسل سعراً آخر', 'Send another price')}
              </button>
            </>
          ) : (
            <button type="button" className={p.btn} data-tone="primary" disabled={!actions.quote} onClick={press(() => onDialog('quote', request))}>
              <SendIcon size={15} aria-hidden="true" />
              {t('أرسل السعر للعميل', 'Send the price to the customer')}
            </button>
          )}
          <span className={d.actionsGap} aria-hidden="true" />
          <button type="button" className={p.btn} data-tone="danger-soft" disabled={!actions.reject} onClick={() => onDialog('reject', request)}>
            <Ban size={15} aria-hidden="true" />
            {t('رفض الطلب', 'Reject the request')}
          </button>
          <button type="button" className={p.btn} disabled={!actions.close} onClick={() => onDialog('close', request)}>
            <Archive size={15} aria-hidden="true" />
            {t('إغلاق الطلب', 'Close the request')}
          </button>
        </div>
        <p className={d.actionsNote}>
          {t(
            'ارفضه إن كان المتجر لن ينفّذه، وأغلقه إن انتهى الاستفسار أو لم يتابع العميل. كلاهما يُخرجه من اللوحة، ويظهر في السجلّ ضمن «انتهت دون تنفيذ».',
            'Reject it if the store will not make it; close it if the inquiry ended or the customer did not go on. Either takes it off the board; it shows in the log under “Ended without being made”.',
          )}
        </p>
      </section>
    );
  }

  const ending = endingOf(request);
  if (!ending && request.decision?.kind === 'accepted') {
    const delivered = request.status === 'completed';
    const next = request.status === 'processing'
      ? { icon: Truck, label: t('تم الشحن', 'Mark as shipped'), run: () => actions.advance?.(request, 'shipped') }
      : request.status === 'shipped'
        ? { icon: PackageCheck, label: t('تم التسليم', 'Mark as delivered'), run: () => onDialog('deliver', request) }
        : null;
    const NextStepIcon = next?.icon;
    return (
      <section className={d.band} data-state={delivered ? 'delivered' : 'execution'} aria-label={label}>
        <div className={d.bandIntro}>
          <h3 className={d.bandTitle}>{delivered ? t('سُلّم الطلب', 'Delivered') : t('قيد التنفيذ', 'Being made')}</h3>
          <AcceptedLine request={request} english={english} />
          {delivered && request.collection?.at ? (
            <p className={d.bandLead}>{t(`سُلّم في ${formatDate(request.collection.at, false, true)}.`, `Delivered on ${formatDate(request.collection.at, true, true)}.`)}</p>
          ) : null}
        </div>
        <RouteStepper request={request} english={english} />
        <MoneyFigures request={request} english={english} />
        {isExecuting(request) && next ? (
          <div className={d.actions}>
            <button type="button" className={p.btn} data-tone="primary" disabled={pending || !actions.advance} onClick={press(next.run)}>
              <NextStepIcon size={15} aria-hidden="true" />
              {pending ? t('جارٍ الحفظ…', 'Saving…') : next.label}
            </button>
            {request.status === 'processing' ? (
              // Preparing has no button of its own: «تم الشحن» comes once it is ready and sent.
              <span className={d.nextHint}>{t('اضغط بعد تجهيز الطلب وشحنه.', 'Press once the order is prepared and sent.')}</span>
            ) : null}
            <span className={d.actionsGap} aria-hidden="true" />
            <button type="button" className={p.btn} data-tone="danger-soft" disabled={pending || !actions.cancel} onClick={() => onDialog('cancel', request)}>
              <Undo2 size={15} aria-hidden="true" />
              {t('إلغاء الطلب', 'Cancel the request')}
            </button>
          </div>
        ) : null}
        <SaveError request={request} actions={actions} />
        {delivered ? <InTheLog english={english} onShowLog={onShowLog} /> : null}
      </section>
    );
  }

  if (!ending) return null;
  const copy = ENDINGS[ending.kind];
  const Icon = copy.icon;
  const customerLine = ending.kind === 'rejected' && !ending.reason ? copy.customerNoReason : copy.customer;
  return (
    <section className={d.band} data-state={ending.kind} aria-label={label}>
      <span className={d.endIcon} aria-hidden="true"><Icon size={26} /></span>
      <div className={d.bandIntro}>
        <h3 className={d.endTitle}>{t(...copy.title)}</h3>
        <p className={d.bandLead}>
          {ending.at ? `${t(...copy.by)} ${formatDate(ending.at, english, true)}.` : null}
          {copy.why ? ` ${t(...copy.why)}` : null}
        </p>
        {ending.kind === 'cancelled' && request.decision?.kind === 'accepted' ? <AcceptedLine request={request} english={english} /> : null}
      </div>
      <div className={d.reason}>
        <span className={d.reasonLabel}>{t(...copy.reasonLabel)}</span>
        {ending.reason ? <q className={d.reasonText} dir="auto">{ending.reason}</q> : <span className={d.reasonNone}>{t(...copy.noReason)}</span>}
      </div>
      <p className={d.customerLine}>{t(...customerLine)}</p>
      <div className={d.endLog}><InTheLog english={english} onShowLog={onShowLog} ended /></div>
    </section>
  );
}

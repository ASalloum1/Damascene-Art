// One request beside its list (#245, #404): where it is on its way and what comes next, how to reach the customer, and
// what they asked for. While it is open: the one next step (send the price, or «العميل وافق»), and «رفض الطلب» and
// «إغلاق الطلب» as separate buttons (owner, round 4). Once accepted: the agreed price and the amount received, «تم الشحن»
// or «تم التسليم», and «إلغاء الطلب». Once it ended: how, when, why, and what the customer sees.

import { useState } from 'react';
import { Archive, Ban, Check, Mail, PackageCheck, ThumbsUp, Truck, Undo2 } from 'lucide-react';
import ImageLightbox from '../ImageLightbox.jsx';
import SendIcon from '../SendIcon.jsx';
import Button from '../ui/Button.jsx';
import c from '../ui/controls.module.css';
import Modal from '../ui/Modal.jsx';
import RecordNav from '../ui/RecordNav.jsx';
import useNeighbours from '../useNeighbours.js';
import {
  ContactBlock, CustomerSees, DeliveryFlag, ReplyNote, RequestFacts, RequestItems, RequestPhoto, RestorationNote, StatusBadge, useSettledPress,
} from './RequestParts.jsx';
import RestorationPictures from './restoration/RestorationPictures.jsx';
import {
  ROUTE, collectedAmount, formatDate, formatMoney, isOpen, mainAction, onBoard, requestKind, requestReference, routeStep, whoSent,
} from './requestsModel.js';
import s from './RequestPanel.module.css';

const pick = (english, ar, en) => (english ? en : ar);

const ENDINGS = {
  rejected: {
    at: ['رُفض في', 'Rejected on'],
    reason: ['سبب الرفض', 'Reason'],
    noReason: ['لم يُكتب سبب.', 'No reason was written.'],
    customer: ['يراه العميل «مرفوض» في «طلباتي»، مع السبب.', 'The customer sees Rejected in My orders, with the reason.'],
    customerNoReason: ['يراه العميل «مرفوض» في «طلباتي».', 'The customer sees Rejected in My orders.'],
  },
  closed: {
    at: ['أُغلق في', 'Closed on'],
    reason: ['ملاحظة الإغلاق', 'Closing note'],
    noReason: ['لم تُكتب ملاحظة.', 'No note was written.'],
    customer: ['يراه العميل «مغلق» مع دعوة للتواصل معنا. لا يرى الملاحظة.', 'The customer sees Closed with an invitation to contact us, not the note.'],
  },
  cancelled: {
    at: ['أُلغي بعد قبوله في', 'Cancelled after acceptance on'],
    reason: ['سبب الإلغاء', 'Reason'],
    noReason: ['لم يُكتب سبب.', 'No reason was written.'],
    customer: ['يراه العميل «ملغي» في «طلباتي».', 'The customer sees Cancelled in My orders.'],
  },
};

/** What the main button's turn asks of us, in one sentence over the route. */
const NEXT = {
  quote: ['تواصل مع العميل، ثم أرسل له السعر.', 'Talk with the customer, then send them the price.'],
  accept: ['حين يوافق العميل على السعر، اضغط «العميل وافق».', 'When the customer agrees to the price, press “Customer approved”.'],
  // Preparing has no button of its own: «تم الشحن» comes once it is ready and sent.
  ship: ['جهّز الطلب واشحنه، ثم اضغط «تم الشحن».', 'Prepare the order and send it, then press “Mark as shipped”.'],
  deliver: ['حين يستلم العميل طلبه، اضغط «تم التسليم» وسجّل المبلغ المقبوض.', 'When the customer has it, press “Mark as delivered” and record the amount received.'],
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
 * @param {Array<object>} rows — the requests ‹ and › step through, `{ id }` each
 * @param {boolean} suspended — a dialog of the page stands over it
 * @param onDialog `(kind, request)` opens the quote, accept, deliver, reject, close or cancel dialog
 * @param [onMarkUnread] marks it unread and closes it
 * @param [onShowLog] opens the log, from the board
 */
export default function RequestPanel({ request, rows, english, actions, suspended, onDialog, onSelect, onClose, onMarkUnread, onShowLog }) {
  const t = (ar, en) => pick(english, ar, en);
  const place = useNeighbours(rows, request.id);
  // A picture shown larger: the pictures it stands with, and which of them.
  const [enlarged, setEnlarged] = useState(null);
  const restoration = requestKind(request) === 'restoration';

  // The focus goes back to what opened the panel, and after ‹ or › to the request's own card or row.
  const [opener] = useState(() => ({ id: request.id, by: document.activeElement }));
  const giveBack = () => (opener.id === request.id && opener.by !== document.body && opener.by?.isConnected
    ? opener.by
    : document.querySelector(`[data-request="${request.id}"]`) ?? true);
  const enlarge = ({ src, alt }) => setEnlarged({ gallery: [{ id: src, url: src, alt }], index: 0 });

  return (
    <>
      <Modal
        isOpen variant="sheet" testId="request-panel" suspended={suspended || Boolean(enlarged)} onClose={onClose} finalFocus={giveBack}
        lang={english ? 'en' : 'ar'} dir={english ? 'ltr' : 'rtl'} closeLabel={t('إغلاق', 'Close')}
        title={<bdi>{whoSent(request)}</bdi>}
        subtitle={<>{requestReference(request, english)} · {t('أُرسل في', 'Sent on')} {formatDate(request.date, english, true)}</>}
        headerEnd={rows.length > 1 ? (
          <RecordNav place={place} total={rows.length} onSelect={(row) => onSelect(row.id)} previous={t('الطلب السابق', 'Previous request')} next={t('الطلب التالي', 'Next request')} />
        ) : null}
        footer={onBoard(request) ? <Steps request={request} english={english} actions={actions} onDialog={onDialog} /> : null}
      >
        <article key={request.id} className={s.panel} data-request-open={request.id} tabIndex={-1} aria-label={requestReference(request, english)}>
          <div className={s.lead}>
            <strong className={s.now}><StatusBadge status={request.status} english={english} /></strong>
            <DeliveryFlag request={request} english={english} />
            {onMarkUnread && onBoard(request) ? (
              <Button variant="ghost" size="sm" icon={Mail} className={s.unread} onClick={() => onMarkUnread(request)}>{t('تحديد كغير مقروء', 'Mark unread')}</Button>
            ) : null}
          </div>

          <StatusPart request={request} english={english} onShowLog={onShowLog} />

          <Part id="contact" title={t('التواصل مع العميل', 'Contact the customer')}>
            <ContactBlock request={request} english={english} actions={actions} />
          </Part>

          {restoration ? (
            <>
              <Part id="pictures" title={t('صور الطلب', 'Request pictures')}>
                <RestorationPictures request={request} english={english} onEnlarge={(gallery, index) => setEnlarged({ gallery, index })} />
              </Part>
              <Part id="note" title={t('ملاحظة العميل', 'Customer note')}><RestorationNote request={request} english={english} /></Part>
            </>
          ) : (
            <>
              <Part id="items" title={t('المنتجات المطلوبة', 'Requested products')}><RequestItems request={request} english={english} onEnlarge={enlarge} /></Part>
              <Part id="details" title={t('تفاصيل الطلب', 'Request details')}><RequestFacts request={request} english={english} /></Part>
              {request.photo ? (
                <Part id="photo" title={t('الصورة المرجعية', 'Reference photo')}><RequestPhoto request={request} english={english} onEnlarge={enlarge} /></Part>
              ) : null}
            </>
          )}
          <ReplyNote request={request} english={english} />
        </article>
      </Modal>
      {enlarged ? (
        <ImageLightbox
          gallery={enlarged.gallery} activeIndex={enlarged.index} title={<bdi>{enlarged.gallery[enlarged.index].alt}</bdi>} english={english}
          onIndexChange={(index) => setEnlarged({ ...enlarged, index })} onClose={() => setEnlarged(null)}
        />
      ) : null}
    </>
  );
}

function Part({ id, title, children }) {
  return (
    <section className={s.part} aria-labelledby={`request-${id}`}>
      <h3 id={`request-${id}`}>{title}</h3>
      {children}
    </section>
  );
}

/** The route: what is behind the request, the step it is at, and what is left. */
function RouteStepper({ request, english }) {
  const reached = routeStep(request);
  const delivered = request.status === 'completed';
  return (
    <ol className={s.stepper} aria-label={pick(english, 'طريق الطلب', 'A request’s route')}>
      {ROUTE.map((step, index) => {
        const done = index < reached || delivered;
        return (
          <li key={step.en} data-done={done || undefined} aria-current={index === reached && !delivered ? 'step' : undefined}>
            <span className={s.stop} aria-hidden="true">{done ? <Check size={16} strokeWidth={2.5} /> : null}</span>
            {step[english ? 'en' : 'ar']}
          </li>
        );
      })}
    </ol>
  );
}

/** «حالة الطلب»: where the request is, the money so far, and what the customer sees. */
function StatusPart({ request, english, onShowLog }) {
  const t = (ar, en) => pick(english, ar, en);
  const ending = endingOf(request);
  const accepted = request.decision?.kind === 'accepted';
  const delivered = request.status === 'completed';
  const next = NEXT[mainAction(request.status)];
  const on = (at) => (at ? <small>{formatDate(at, english, true)}</small> : null);

  const figures = [];
  if (request.status === 'awaiting_customer' && request.quote) {
    figures.push([t('السعر المرسل', 'Price sent'), formatMoney(request.quote.price, english), on(request.quote.at)]);
  }
  if (accepted) {
    figures.push([t('السعر المتفق عليه', 'Agreed price'), formatMoney(request.decision.price, english), on(request.decision.at)]);
    // The amount received is recorded once, at delivery (#263).
    if (delivered) figures.push([t('المقبوض', 'Received'), formatMoney(collectedAmount(request), english), on(request.collection?.at)]);
    else if (!ending) figures.push([t('المقبوض', 'Received'), null, <small key="later">{t('يُسجَّل عند التسليم', 'Recorded at delivery')}</small>]);
  }
  const copy = ending ? ENDINGS[ending.kind] : null;
  const customerLine = ending && (ending.kind === 'rejected' && !ending.reason ? copy.customerNoReason : copy.customer);

  return (
    <section className={s.part} aria-label={t('حالة الطلب', 'Request status')}>
      {next ? <p className={s.next}><strong>{t('التالي:', 'Next:')}</strong> {t(...next)}</p> : null}
      {ending ? null : <RouteStepper request={request} english={english} />}
      {figures.length ? (
        <dl className={s.figures}>
          {figures.map(([name, amount, note]) => (
            <div key={name}>
              <dt>{name}</dt>
              <dd>{amount ? <strong><bdi dir="ltr">{amount}</bdi></strong> : null}{note}</dd>
            </div>
          ))}
        </dl>
      ) : null}
      {ending ? (
        <dl className={s.figures}>
          {ending.at ? <div><dt>{t(...copy.at)}</dt><dd>{formatDate(ending.at, english, true)}</dd></div> : null}
          <div data-wide="">
            <dt>{t(...copy.reason)}</dt>
            <dd>{ending.reason ? <p dir="auto">{ending.reason}</p> : <span className={s.quiet}>{t(...copy.noReason)}</span>}</dd>
          </div>
        </dl>
      ) : null}
      {ending ? <p className={s.quiet}>{t(...customerLine)}</p> : null}
      {isOpen(request) ? <CustomerSees request={request} english={english} /> : null}
      {onShowLog && (ending || delivered) ? (
        <p className={s.quiet}>
          {ending
            ? t('يظهر في السجلّ، ضمن «انتهت دون تنفيذ».', 'It shows in the log, under “Ended without being made”.')
            : t('يظهر قبض المبلغ في السجلّ.', 'The payment shows in the log.')}
          {' '}
          <button type="button" className={s.link} onClick={onShowLog}>{t('فتح السجلّ', 'Open the log')}</button>
        </p>
      ) : null}
    </section>
  );
}

/** The one next step, and the ways out beside it. */
function Steps({ request, english, actions, onDialog }) {
  const t = (ar, en) => pick(english, ar, en);
  const next = mainAction(request.status);
  const settled = useSettledPress(next);
  /** A press on the main button, unless it just took another button's place. */
  const press = (run) => () => {
    if (settled()) run();
  };
  const saving = actions.busy(`status:${request.key}`);
  const error = actions.errorFor(request, 'page');
  return (
    <div className={s.steps}>
      {error ? <p className={c.error} role="alert">{error}</p> : null}
      {next === 'quote' ? (
        <Button icon={SendIcon} disabled={!actions.quote} onClick={press(() => onDialog('quote', request))}>{t('أرسل السعر للعميل', 'Send the price to the customer')}</Button>
      ) : null}
      {next === 'accept' ? (
        <>
          <Button icon={ThumbsUp} disabled={!actions.accept} onClick={press(() => onDialog('accept', request))}>{t('العميل وافق', 'Customer approved')}</Button>
          <Button variant="outline" icon={SendIcon} disabled={!actions.quote} onClick={() => onDialog('quote', request)}>{t('أرسل سعراً آخر', 'Send another price')}</Button>
        </>
      ) : null}
      {next === 'ship' ? (
        <Button icon={Truck} loading={saving} disabled={!actions.advance} onClick={press(() => actions.advance(request, 'shipped'))}>{t('تم الشحن', 'Mark as shipped')}</Button>
      ) : null}
      {next === 'deliver' ? (
        <Button icon={PackageCheck} disabled={!actions.advance} onClick={press(() => onDialog('deliver', request))}>{t('تم التسليم', 'Mark as delivered')}</Button>
      ) : null}
      <span className={s.ways}>
        {isOpen(request) ? (
          <>
            <button type="button" className={c.dangerQuiet} disabled={!actions.reject} onClick={() => onDialog('reject', request)}>
              <Ban size={16} strokeWidth={1.75} aria-hidden="true" />{t('رفض الطلب', 'Reject the request')}
            </button>
            <Button variant="ghost" icon={Archive} disabled={!actions.close} onClick={() => onDialog('close', request)}>{t('إغلاق الطلب', 'Close the request')}</Button>
          </>
        ) : (
          <button type="button" className={c.dangerQuiet} disabled={saving || !actions.cancel} onClick={() => onDialog('cancel', request)}>
            <Undo2 size={16} strokeWidth={1.75} aria-hidden="true" />{t('إلغاء الطلب', 'Cancel the request')}
          </button>
        )}
      </span>
    </div>
  );
}

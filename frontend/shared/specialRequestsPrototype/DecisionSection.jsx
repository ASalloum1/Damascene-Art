// PROTOTYPE ONLY (#245, round 3). The request page's decision section, in three
// structurally different variants for the owner to choose from (follow-up «صفحة الطلب»).
// Each covers the section's three states:
// - before the decision: «قبول», «رفض» and «إغلاق» as separate buttons;
// - after acceptance: the agreed price, the amount collected (recorded at «تم التسليم», #263),
//   the stages, and the admin's «إلغاء الطلب» (68, admin only) while it is being executed;
// - after rejection, closing or cancelling: that the request ended, and why, at first glance.
// R1 «لافتة»: a full-width band under the page header.
// R2 «رأس الصفحة»: the decision sits in the page header itself; an ended request turns
//    the whole header into its ending.
// R3 «خطّ زمني»: the request's path from arrival to its end, with the actions at the point
//    the request has reached; on phones it comes before the products.
// The rest of the request page is design C.

import {
  Archive, Ban, Check, CheckCircle2, Circle, CircleDot, Inbox, Mail, PackageCheck, Truck, Undo2,
} from 'lucide-react';
import { StatusPicker, StatusPill, TypeTag, DeliveryFlag, whatLine } from './RequestParts.jsx';
import {
  EXECUTION_STATUSES, STATUSES, collectedAmount, endingOf, formatDate, formatMoney, isExecuting, isOpen, statusLabel,
} from './requestsModel.js';
import p from './RequestParts.module.css';
import c from './RequestsVariantC.module.css';
import d from './DecisionSection.module.css';

const pick = (english, ar, en) => (english ? en : ar);

/** 'open' | 'accepted' | 'rejected' | 'closed' | 'cancelled' */
function stateOf(request) {
  if (isOpen(request)) return 'open';
  return endingOf(request)?.kind ?? 'accepted';
}

const ENDING_ICON = { rejected: Ban, closed: Archive, cancelled: Undo2 };

const ENDING_COPY = {
  rejected: {
    title: ['رُفض الطلب', 'Request rejected'],
    word: ['مرفوض', 'Rejected'],
    by: ['رفضه المتجر في', 'Rejected by the store on'],
    reasonLabel: ['سبب الرفض', 'Reason'],
    noReason: ['لم يُكتب سبب للرفض.', 'No reason was written.'],
    customer: ['يراه الزبون «مرفوض» في «طلباتي»، مع السبب.', 'The customer sees Rejected in My orders, with the reason.'],
    customerNoReason: ['يراه الزبون «مرفوض» في «طلباتي».', 'The customer sees Rejected in My orders.'],
  },
  closed: {
    title: ['أُغلق الطلب', 'Request closed'],
    word: ['مغلق', 'Closed'],
    by: ['أُغلق قبل القرار في', 'Closed before a decision on'],
    why: ['انتهى الاستفسار، أو قرّر الزبون عدم المتابعة.', 'The inquiry ended, or the customer chose not to go on.'],
    reasonLabel: ['ملاحظة الإغلاق', 'Closing note'],
    noReason: ['لم تُكتب ملاحظة.', 'No note was written.'],
    customer: ['يراه الزبون «مغلق» مع دعوة للتواصل معنا. لا يرى الملاحظة.', 'The customer sees Closed with an invitation to contact us, not the note.'],
  },
  cancelled: {
    title: ['أُلغي الطلب بعد قبوله', 'Cancelled after acceptance'],
    word: ['ملغي', 'Cancelled'],
    by: ['ألغاه الأدمن في', 'Cancelled by the admin on'],
    reasonLabel: ['سبب الإلغاء', 'Reason'],
    noReason: ['لم يُكتب سبب للإلغاء.', 'No reason was written.'],
    customer: ['يراه الزبون «ملغي» في «طلباتي».', 'The customer sees Cancelled in My orders.'],
  },
};

const OPEN_CHOICES = [
  { kind: 'accept', icon: Check, tone: 'primary', label: ['قبول', 'Accept'], hint: ['اتفقتما على السعر: أدخله وابدأ التنفيذ.', 'You agreed a price: enter it and start the work.'] },
  { kind: 'reject', icon: Ban, tone: 'danger-soft', label: ['رفض', 'Reject'], hint: ['المتجر لن ينفّذ هذا الطلب.', 'The store will not make this request.'] },
  { kind: 'close', icon: Archive, tone: undefined, label: ['إغلاق', 'Close'], hint: ['انتهى الاستفسار، أو لم يتابع الزبون.', 'The inquiry ended, or the customer did not go on.'] },
];

const EXECUTION_NEXT = {
  processing: { kind: 'advance', to: 'shipped', icon: Truck, label: ['تم الشحن', 'Mark as shipped'] },
  shipped: { kind: 'dialog', dialog: 'deliver', icon: PackageCheck, label: ['تم التسليم', 'Mark as delivered'] },
};

export function DecisionSection({ variant, placement, ...props }) {
  if (variant === 1) {
    if (placement === 'band') return <DecisionBand {...props} />;
    if (placement === 'aside' && isOpen(props.request)) return <OpenStagePanel {...props} />;
    return null;
  }
  if (variant === 2) {
    if (placement === 'header') return <DecisionHeader {...props} />;
    if (placement === 'aside') return <HeaderAsidePanel {...props} />;
    return null;
  }
  if (placement === 'timeline') return <DecisionTimeline {...props} />;
  return null;
}

// ---------------------------------------------------------------------------
// Shared pieces

/** The buttons for an open request, each with what it means. */
function OpenChoices({ request, english, onDialog, layout = 'row' }) {
  return (
    <div className={d.choices} data-layout={layout}>
      {OPEN_CHOICES.map(({ kind, icon: Icon, tone, label, hint }) => (
        <button key={kind} type="button" className={`${p.btn} ${d.choice}`} data-tone={tone} onClick={() => onDialog(kind, request)}>
          <Icon size={16} aria-hidden="true" />
          <span className={d.choiceText}>
            <span>{pick(english, ...label)}</span>
            {layout !== 'compact' ? <span className={d.choiceHint}>{pick(english, ...hint)}</span> : null}
          </span>
        </button>
      ))}
    </div>
  );
}

/** «تم الشحن» or «تم التسليم» (which asks for the amount received), and «إلغاء الطلب». */
function ExecutionActions({ request, english, actions, onDialog, cancelStyle = 'button' }) {
  const next = EXECUTION_NEXT[request.status];
  if (!next) return null;
  const pending = actions.busyKey === `status:${request.key}`;
  const Icon = next.icon;
  return (
    <div className={d.execActions} data-cancel={cancelStyle}>
      <button
        type="button"
        className={p.btn}
        data-tone="primary"
        disabled={pending}
        onClick={() => (next.kind === 'dialog' ? onDialog(next.dialog, request) : actions.advance(request, next.to))}
      >
        <Icon size={15} aria-hidden="true" />
        {pending ? pick(english, 'جارٍ الحفظ...', 'Saving...') : pick(english, ...next.label)}
      </button>
      <button type="button" className={cancelStyle === 'link' ? d.cancelLink : p.btn} data-tone={cancelStyle === 'link' ? undefined : 'danger-soft'} onClick={() => onDialog('cancel', request)}>
        <Undo2 size={14} aria-hidden="true" />
        {pick(english, 'إلغاء الطلب', 'Cancel the request')}
      </button>
      {actions.errorKey === request.key ? (
        <p className={c.cardError} role="alert">{pick(english, 'لم يُحفظ. أعد المحاولة.', 'Not saved. Try again.')}</p>
      ) : null}
    </div>
  );
}

/** Agreed price and amount received; the amount is recorded once, at delivery (#263). */
function MoneyFigures({ request, english, size = 'md' }) {
  const delivered = request.status === 'completed';
  return (
    <dl className={d.money} data-size={size}>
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

/** «قُبل في 6 كانون الأول بسعر 260 $». */
function AcceptedLine({ request, english }) {
  return (
    <p className={d.acceptedLine}>
      <CheckCircle2 size={16} aria-hidden="true" />
      {pick(
        english,
        `قُبل في ${formatDate(request.decision.at, false)} بسعر ${formatMoney(request.decision.price, false)}`,
        `Accepted on ${formatDate(request.decision.at, true)} at ${formatMoney(request.decision.price, true)}`,
      )}
    </p>
  );
}

/** The reason or note, quoted, or a plain line when none was written. */
function EndingReason({ ending, english }) {
  const copy = ENDING_COPY[ending.kind];
  return (
    <div className={d.reason}>
      <span className={d.reasonLabel}>{pick(english, ...copy.reasonLabel)}</span>
      {ending.reason ? <q className={d.reasonText}><bdi>{ending.reason}</bdi></q> : <span className={d.reasonNone}>{pick(english, ...copy.noReason)}</span>}
    </div>
  );
}

function customerLine(request, ending, english) {
  const copy = ENDING_COPY[ending.kind];
  if (ending.kind === 'rejected' && !ending.reason) return pick(english, ...copy.customerNoReason);
  return pick(english, ...copy.customer);
}

function endedOn(request, ending, english) {
  const copy = ENDING_COPY[ending.kind];
  return `${pick(english, ...copy.by)} ${formatDate(ending.at, english)}.`;
}

/** C's stage panel for an open request: where it is, and the picker for the stages before the decision. */
function OpenStagePanel({ request, english, actions }) {
  return (
    <section className={c.panel} aria-labelledby="c-stage">
      <h3 id="c-stage" className={c.panelTitle}>{pick(english, 'المرحلة', 'Stage')}</h3>
      <StageList request={request} english={english} steps={STATUSES} />
      <StatusPicker request={request} english={english} actions={actions} label={false} />
    </section>
  );
}

function StageList({ request, english, steps }) {
  const reached = steps.indexOf(request.status);
  return (
    <ol className={c.track} aria-label={pick(english, 'المراحل', 'Stages')}>
      {steps.map((status, index) => {
        const done = request.status === 'completed' ? true : index <= reached;
        const Icon = done ? CheckCircle2 : Circle;
        return (
          <li key={status} data-done={done ? '' : undefined} aria-current={index === reached ? 'step' : undefined}>
            <Icon size={16} aria-hidden="true" />
            <span>{statusLabel(status, english)}</span>
            {status === 'new' ? <span className={c.trackDate}>{formatDate(request.date, english, true)}</span> : null}
            {status === 'completed' && request.delivered_at ? <span className={c.trackDate}>{formatDate(request.delivered_at, english)}</span> : null}
          </li>
        );
      })}
    </ol>
  );
}

// ---------------------------------------------------------------------------
// R1: a band under the page header

function DecisionBand({ request, english, actions, onDialog }) {
  const state = stateOf(request);
  const t = (ar, en) => pick(english, ar, en);

  if (state === 'open') {
    return (
      <section className={d.band} data-state="open" aria-labelledby="r1-title">
        <div className={d.bandIntro}>
          <h3 id="r1-title" className={d.bandTitle}>{t('بانتظار قرارك', 'Awaiting your decision')}</h3>
          <p className={d.bandLead}>{t('يراه الزبون «بانتظار الموافقة» حتى تقرّر.', 'The customer sees Awaiting approval until you decide.')}</p>
        </div>
        <OpenChoices request={request} english={english} onDialog={onDialog} />
      </section>
    );
  }

  if (state === 'accepted') {
    const steps = ['accepted', ...EXECUTION_STATUSES];
    const reached = EXECUTION_STATUSES.indexOf(request.status) + 1;
    return (
      <section className={d.band} data-state="accepted" aria-labelledby="r1-title">
        <div className={d.bandIntro}>
          <h3 id="r1-title" className={d.bandTitle}>
            {request.status === 'completed' ? t('سُلّم الطلب', 'Delivered') : t('مقبول، قيد التنفيذ', 'Accepted, being executed')}
          </h3>
          <AcceptedLine request={request} english={english} />
        </div>
        <ol className={d.stepper} aria-label={t('مراحل التنفيذ', 'Execution stages')}>
          {steps.map((step, index) => (
            <li key={step} data-done={index <= reached ? '' : undefined} aria-current={index === reached ? 'step' : undefined}>
              <span className={d.stepDot} aria-hidden="true">{index <= reached ? <Check size={12} /> : null}</span>
              <span>{step === 'accepted' ? t('مقبول', 'Accepted') : statusLabel(step, english)}</span>
            </li>
          ))}
        </ol>
        <MoneyFigures request={request} english={english} />
        <ExecutionActions request={request} english={english} actions={actions} onDialog={onDialog} />
      </section>
    );
  }

  const ending = endingOf(request);
  const copy = ENDING_COPY[state];
  const Icon = ENDING_ICON[state];
  return (
    <section className={d.band} data-state={state} aria-labelledby="r1-title">
      <span className={d.endIcon} aria-hidden="true"><Icon size={26} /></span>
      <div className={d.bandIntro}>
        <h3 id="r1-title" className={d.endTitle}>{pick(english, ...copy.title)}</h3>
        <p className={d.bandLead}>
          {endedOn(request, ending, english)}
          {copy.why ? ` ${pick(english, ...copy.why)}` : null}
        </p>
        {state === 'cancelled' ? <AcceptedLine request={request} english={english} /> : null}
      </div>
      <EndingReason ending={ending} english={english} />
      <p className={d.customerLine}>{customerLine(request, ending, english)}</p>
    </section>
  );
}

// ---------------------------------------------------------------------------
// R2: the decision in the page header

function DecisionHeader({ request, english, actions, onDialog, onMarkUnread }) {
  const state = stateOf(request);
  const ending = endingOf(request);
  const t = (ar, en) => pick(english, ar, en);
  const Icon = ENDING_ICON[state];

  let slot;
  if (state === 'open') {
    slot = (
      <div className={d.headSlot}>
        <p className={d.headSlotLabel}>{t('بانتظار قرارك', 'Awaiting your decision')}</p>
        <OpenChoices request={request} english={english} onDialog={onDialog} layout="compact" />
      </div>
    );
  } else if (state === 'accepted') {
    slot = (
      <div className={d.headSlot}>
        <p className={d.headSlotLabel}>
          {request.status === 'completed' ? t('سُلّم', 'Delivered') : t('مقبول', 'Accepted')}
          {' · '}
          {formatDate(request.decision.at, english)}
        </p>
        <MoneyFigures request={request} english={english} size="lg" />
        {isExecuting(request) ? (
          <ExecutionActions request={request} english={english} actions={actions} onDialog={onDialog} cancelStyle="link" />
        ) : null}
      </div>
    );
  } else {
    slot = (
      <div className={d.stamp} data-state={state}>
        <Icon size={22} aria-hidden="true" />
        <strong>{pick(english, ...ENDING_COPY[state].word)}</strong>
        <span>{formatDate(ending.at, english)}</span>
      </div>
    );
  }

  return (
    <header className={`${c.pageHead} ${d.head}`} data-state={state}>
      <div className={d.headIdentity}>
        <p className={c.pageRef}>
          <TypeTag type={request.type_key} english={english} />
          <StatusPill status={request.status} english={english} />
          <DeliveryFlag request={request} english={english} />
        </p>
        <h2 className={c.pageTitle}>{request.organization?.name ?? request.customer.name}</h2>
        <p className={c.pageWhat}>{whatLine(request, english)}</p>
        {onMarkUnread && state === 'open' ? (
          <button type="button" className={d.headUnread} onClick={onMarkUnread}>
            <Mail size={13} aria-hidden="true" />
            {t('تحديد كغير مقروء', 'Mark unread')}
          </button>
        ) : null}
      </div>
      {slot}
      {ending ? (
        <div className={d.headEnding}>
          <p className={d.headEndingTitle}>
            {pick(english, ...ENDING_COPY[state].title)}
            {'. '}
            <span>{endedOn(request, ending, english)}</span>
            {state === 'cancelled' ? (
              <span>
                {' '}
                {t(
                  `كان قد قُبل بسعر ${formatMoney(request.decision.price, false)}.`,
                  `It had been accepted at ${formatMoney(request.decision.price, true)}.`,
                )}
              </span>
            ) : null}
          </p>
          <EndingReason ending={ending} english={english} />
          <p className={d.customerLine}>{customerLine(request, ending, english)}</p>
        </div>
      ) : null}
    </header>
  );
}

/** R2's aside: C's stage panel while open; the execution stages once accepted; nothing once ended. */
function HeaderAsidePanel(props) {
  const { request, english } = props;
  const state = stateOf(request);
  if (state === 'open') return <OpenStagePanel {...props} />;
  if (state !== 'accepted') return null;
  return (
    <section className={c.panel} aria-labelledby="c-stage">
      <h3 id="c-stage" className={c.panelTitle}>{pick(english, 'مراحل التنفيذ', 'Execution stages')}</h3>
      <StageList request={request} english={english} steps={EXECUTION_STATUSES} />
    </section>
  );
}

// ---------------------------------------------------------------------------
// R3: the request's path as a timeline

function DecisionTimeline({ request, english, actions, onDialog }) {
  const state = stateOf(request);
  const ending = endingOf(request);
  const t = (ar, en) => pick(english, ar, en);
  const accepted = request.decision?.kind === 'accepted';
  const EndIcon = ENDING_ICON[state];

  const nodes = [];
  nodes.push({
    key: 'received',
    status: 'done',
    icon: Inbox,
    title: t('وصل الطلب', 'Request received'),
    date: formatDate(request.date, english, true),
  });

  if (state === 'open') {
    nodes.push({
      key: 'follow-up',
      status: 'current',
      title: t('المتابعة', 'Follow-up'),
      body: (
        <>
          <p className={d.nodeNote}>{t('الآن:', 'Now:')} <strong>{statusLabel(request.status, english)}</strong></p>
          <StatusPicker request={request} english={english} actions={actions} label={false} />
        </>
      ),
    });
    nodes.push({
      key: 'decision',
      status: 'next',
      title: t('القرار', 'Decision'),
      body: <OpenChoices request={request} english={english} onDialog={onDialog} layout="stack" />,
    });
  } else {
    nodes.push({ key: 'follow-up', status: 'done', title: t('المتابعة والتسعير', 'Follow-up and pricing') });
  }

  if (accepted) {
    nodes.push({
      key: 'accepted',
      status: 'done',
      icon: CheckCircle2,
      title: t(`قُبل بسعر ${formatMoney(request.decision.price, false)}`, `Accepted at ${formatMoney(request.decision.price, true)}`),
      date: formatDate(request.decision.at, english),
    });
    const reached = EXECUTION_STATUSES.indexOf(request.status);
    EXECUTION_STATUSES.forEach((step, index) => {
      if (state === 'cancelled') return;
      const done = request.status === 'completed' || index < reached;
      const current = index === reached && request.status !== 'completed';
      nodes.push({
        key: step,
        status: done ? 'done' : current ? 'current' : 'todo',
        title: statusLabel(step, english),
        date: step === 'completed' && request.delivered_at ? formatDate(request.delivered_at, english) : null,
        body: step === 'completed' && request.status === 'completed' ? (
          <p className={d.nodeNote}>{t('المقبوض:', 'Received:')} <strong>{formatMoney(collectedAmount(request), english)}</strong></p>
        ) : current ? (
          <ExecutionActions request={request} english={english} actions={actions} onDialog={onDialog} cancelStyle="link" />
        ) : step === 'completed' ? (
          <p className={d.nodeNote}>{t('المقبوض: يُسجَّل عند التسليم', 'Received: recorded at delivery')}</p>
        ) : null,
      });
    });
  }

  if (ending) {
    nodes.push({
      key: 'ending',
      status: 'end',
      icon: EndIcon,
      title: pick(english, ...ENDING_COPY[state].title),
      date: formatDate(ending.at, english),
      body: (
        <>
          <EndingReason ending={ending} english={english} />
          <p className={d.customerLine}>{customerLine(request, ending, english)}</p>
        </>
      ),
    });
  }

  return (
    <section className={`${c.panel} ${d.timelinePanel}`} data-state={state} aria-labelledby="r3-title">
      <header className={d.timelineHead}>
        <h3 id="r3-title" className={c.panelTitle}>{t('مسار الطلب', 'Request path')}</h3>
        {ending ? (
          <span className={d.timelineEnded}>
            <EndIcon size={15} aria-hidden="true" />
            {t(`انتهى: ${ENDING_COPY[state].word[0]}`, `Ended: ${ENDING_COPY[state].word[1]}`)}
          </span>
        ) : null}
      </header>
      <ol className={d.timeline}>
        {nodes.map(({ key, status, icon: Icon, title, date, body }) => {
          const Mark = Icon ?? (status === 'done' ? CheckCircle2 : status === 'current' ? CircleDot : Circle);
          return (
            <li key={key} className={d.node} data-status={status} aria-current={status === 'current' ? 'step' : undefined}>
              <span className={d.nodeMark} aria-hidden="true"><Mark size={status === 'end' ? 18 : 15} /></span>
              <div className={d.nodeBody}>
                <p className={d.nodeTitle}>
                  <span>{title}</span>
                  {date ? <span className={d.nodeDate}>{date}</span> : null}
                </p>
                {body}
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

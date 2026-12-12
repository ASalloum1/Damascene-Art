// PROTOTYPE ONLY (#244), variant C as the owner approved it at 712570b0, with the
// round-2 changes of 11 Dec: `/custom-order?variant=C` is a short stepper that starts
// with the request type (a card moves straight on). Both types then fill the same
// product-lines form, each line picking from a product list or «أخرى». Custom order:
// budget and photo, then review. Wholesale request: organization and delivery, then
// review. Sending is stubbed: nothing reaches the server; the request is kept in this
// tab so `/orders?variant=C` can list it.

import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Building2, Check, CheckCircle, Gem, Pencil, UserRound } from 'lucide-react';
import { SectionHeader } from '../../components/SectionHeader.jsx';
import { Button } from '../../components/Button.jsx';
import { Badge } from '../../components/Badge.jsx';
import buttonStyles from '../../components/Button.module.css';
import { useAuthPreferences } from '../../../../shared/authPreferencesContext.js';
import { appHref } from '../../../../shared/specialRequestsPrototype/prototypeUrl.js';
import {
  customizationLabel,
  organizationTypeLabel,
} from '../../../../shared/specialRequestsPrototype/wholesaleFields.js';
import { requestCopyFor } from './requestCopy.js';
import { focusFirstInvalid, usePrototypeForm } from './prototypeForm.js';
import {
  checkRequestStep,
  emptyCustomRequest,
  emptyWholesaleRequest,
  exampleCustomRequest,
  exampleWholesaleRequest,
  toContractLine,
  useRequestSubmit,
} from './requestLines.js';
import { FormAlert, PrototypeNotice, PrototypeSurface, SendFailed } from './PrototypeParts.jsx';
import { CustomFields, WholesaleField } from './PrototypeFields.jsx';
import { RequestLinesEditor, ReviewLines } from './RequestLines.jsx';
import { WholesalePrototypeBar } from './WholesalePrototypeBar.jsx';
import styles from './prototype.module.css';
import own from './VariantCStepsPrototype.module.css';

const STEP_CHECKS = {
  custom: [[], ['lines'], ['budget', 'photo'], []],
  wholesale: [[], ['lines'], ['orgName', 'orgType', 'phone', 'city', 'date', 'optionalBudget', 'otherNote', 'photo'], []],
};

const stepLabels = (t, type) => (type === 'wholesale'
  ? [t.stepType, t.stepWholesaleItems, t.stepWholesaleDetails, t.stepReview]
  : [t.stepType, t.stepCustomProduct, t.stepCustomBudget, t.stepReview]);

// A click this soon after a step opens is the second half of a double click.
const SETTLE_MS = 400;

/** `/orders?variant=C`, opened in place: the storefront router listens to popstate. */
const ORDERS_HREF = appHref(import.meta.env.BASE_URL, 'orders', { variant: 'C' });
const openOrders = (event) => {
  if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  window.history.pushState(null, '', ORDERS_HREF);
  window.dispatchEvent(new PopStateEvent('popstate', { state: null }));
  window.scrollTo(0, 0);
};

function StepIndicator({ t, labels, step }) {
  return (
    <nav aria-label={t.stepsLabel} className={own.stepsNav}>
      <ol className={own.steps}>
        {labels.map((label, index) => {
          const state = index < step ? 'done' : index === step ? 'current' : 'todo';
          return (
            <li key={label} className={own.step} data-state={state} aria-current={state === 'current' ? 'step' : undefined}>
              <span className={own.stepMarker} aria-hidden="true">
                {state === 'done' ? <Check size={14} /> : <span className={own.stepDigit}>{index + 1}</span>}
              </span>
              <span className={own.stepLabel}>{label}</span>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

/**
 * The two types as buttons: a press moves on, so no «التالي» here. Buttons rather than
 * radios, because arrow keys would change (and so submit) a radio group, and pressing
 * the already-chosen radio after «السابق» would fire nothing.
 */
function TypeChoices({ t, value, onChoose, goIcon }) {
  const GoIcon = goIcon;
  const choices = [
    { value: 'custom', icon: Gem, title: t.choiceCustomTitle, body: t.choiceCustomBody },
    { value: 'wholesale', icon: Building2, title: t.choiceWholesaleTitle, body: t.choiceWholesaleBody },
  ];
  return (
    <div
      className={own.choices}
      role="group"
      aria-label={t.typeQuestion}
      onKeyDown={(event) => {
        // Arrow keys move between the two cards. Stopping them here also keeps the
        // prototype bar's arrow shortcut (switch variant) from firing on a focused card.
        if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) return;
        event.preventDefault();
        event.stopPropagation();
        const cards = [...event.currentTarget.querySelectorAll('button')];
        const other = cards.find((card) => card !== document.activeElement);
        other?.focus();
      }}
    >
      {choices.map(({ value: choice, icon, title, body }) => {
        const Icon = icon;
        return (
        <button
          key={choice}
          type="button"
          className={own.choice}
          aria-pressed={value === choice}
          onClick={() => onChoose(choice)}
        >
          <span className={own.choiceIcon}><Icon size={26} aria-hidden="true" /></span>
          <strong className={own.choiceTitle}>{title}</strong>
          <span className={own.choiceBody}>{body}</span>
          <span className={own.choiceCheck} aria-hidden="true"><Check size={14} /></span>
          <span className={own.choiceGo} aria-hidden="true"><GoIcon size={18} /></span>
        </button>
        );
      })}
    </div>
  );
}

function ReviewSection({ title, onEdit, editLabel, t, children }) {
  return (
    <section className={own.reviewSection}>
      <div className={own.reviewHead}>
        <h4 className={own.reviewTitle}>{title}</h4>
        <Button variant="ghost" size="sm" icon={Pencil} onClick={onEdit} ariaLabel={editLabel}>
          {t.edit}
        </Button>
      </div>
      {children}
    </section>
  );
}

function ReviewRow({ label, value }) {
  return (
    <div className={own.reviewRow}>
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}

/** After the stubbed send: the number, the «بانتظار الموافقة» status and the way to «طلباتي». */
function RequestSent({ t, request, onReset, onNavigate }) {
  const headingRef = useRef(null);
  const wholesale = request.type === 'wholesale';
  useEffect(() => {
    headingRef.current?.focus();
  }, []);
  return (
    <div className={styles.sent} role="status">
      <span className={styles.sentIcon}>
        <CheckCircle size={32} aria-hidden="true" />
      </span>
      <h3 ref={headingRef} tabIndex={-1} className={styles.sentTitle}>
        {wholesale ? t.sentWholesaleTitle : t.sentCustomTitle}
      </h3>
      <dl className={own.sentFacts}>
        <div>
          <dt>{t.requestNumber}</dt>
          <dd>{`${wholesale ? t.wholesaleType : t.customType} #${request.number}`}</dd>
        </div>
        <div>
          <dt>{t.sentStatusLabel}</dt>
          <dd><Badge text={t.statusPending} variant="warning" /></dd>
        </div>
      </dl>
      <p className={styles.sentNext}>{t.sentInOrders}</p>
      <div className={styles.sentActions}>
        <a href={ORDERS_HREF} onClick={openOrders} className={`${buttonStyles.btn} ${buttonStyles.primary} ${buttonStyles.md}`}>
          <span className={buttonStyles.label}>{t.goToOrders}</span>
        </a>
        <Button variant="outline" className={styles.readableOutline} onClick={onReset}>{t.newRequest}</Button>
        <Button variant="ghost" onClick={() => onNavigate?.('shop')}>{t.keepShopping}</Button>
      </div>
    </div>
  );
}

export default function VariantCStepsPrototype({ onNavigate }) {
  const { preferences } = useAuthPreferences();
  const english = preferences.language === 'en';
  const t = requestCopyFor(english);
  const [type, setType] = useState('');
  const [step, setStep] = useState(0);
  const custom = usePrototypeForm(emptyCustomRequest);
  const wholesale = usePrototypeForm(emptyWholesaleRequest);
  const send = useRequestSubmit();
  const formRef = useRef(null);
  const headingRef = useRef(null);
  // The send button takes the next button's place, and step 2's product button sits
  // under the type cards: ignore a double click's second press on either.
  const arrivedAt = useRef(0);
  const settled = () => performance.now() - arrivedAt.current > SETTLE_MS;

  const isWholesale = type === 'wholesale';
  const form = isWholesale ? wholesale : custom;
  const labels = stepLabels(t, type);
  const lastStep = labels.length - 1;
  const fieldProps = { t, english, values: form.values, errors: form.errors, onField: form.setField, disabled: send.sending };
  const BackIcon = english ? ArrowLeft : ArrowRight;
  const NextIcon = english ? ArrowRight : ArrowLeft;

  const goTo = (next) => {
    arrivedAt.current = performance.now();
    setStep(next);
    send.reset();
    window.requestAnimationFrame(() => headingRef.current?.focus());
  };

  const chooseType = (next) => {
    setType(next);
    goTo(1);
  };

  const handleSubmit = (event) => {
    event.preventDefault();
    if (step === 0) return;
    if (step < lastStep) {
      const errors = checkRequestStep(form.values, STEP_CHECKS[type][step], type, t);
      form.setErrors(errors);
      if (errors.form) focusFirstInvalid(formRef.current);
      else goTo(step + 1);
      return;
    }
    if (settled()) sendRequest();
  };

  const sendRequest = () => {
    send.submit({
      type,
      lines: form.values.lines.map(toContractLine),
      ...(isWholesale ? { organization: form.values.orgName } : {}),
    });
  };

  const startOver = () => {
    custom.setValues(emptyCustomRequest());
    wholesale.setValues(emptyWholesaleRequest());
    custom.setErrors({});
    wholesale.setErrors({});
    setType('');
    setStep(0);
    send.reset();
  };

  const fillExample = () => {
    custom.setValues(exampleCustomRequest(english));
    wholesale.setValues(exampleWholesaleRequest(english));
    custom.setErrors({});
    wholesale.setErrors({});
    if (!type) {
      setType('wholesale');
      goTo(1);
    }
    send.reset();
  };

  const stepHeading = step === 0 ? t.typeQuestion : labels[step];
  const notProvided = <span className={own.muted}>{t.notProvided}</span>;
  const w = wholesale.values;
  const c = custom.values;

  return (
    <PrototypeSurface english={english} theme={preferences.theme}>
      <div className={styles.narrow}>
        <SectionHeader
          title={isWholesale ? t.wholesaleTitle : t.customTitle}
          subtitle={isWholesale ? t.wholesaleSubtitle : t.customSubtitle}
        />
        <PrototypeNotice t={t} />
        <div className={styles.card}>
          {send.status === 'sent' ? (
            <RequestSent t={t} request={send.sent} onReset={startOver} onNavigate={onNavigate} />
          ) : (
            <form ref={formRef} className={own.wizard} onSubmit={handleSubmit} noValidate>
              <StepIndicator t={t} labels={labels} step={step} />
              <div className={own.stepHead}>
                <h3 ref={headingRef} tabIndex={-1} className={own.stepTitle}>
                  <span className={styles.srOnly}>{`${t.stepOf(step + 1, labels.length)}: `}</span>
                  {stepHeading}
                </h3>
                {step === lastStep ? <p className={styles.sectionHint}>{t.reviewIntro}</p> : null}
              </div>

              {form.errors.form ? <FormAlert>{form.errors.form}</FormAlert> : null}

              {step === 0 ? <TypeChoices t={t} value={type} onChoose={chooseType} goIcon={NextIcon} /> : null}

              {step === 1 ? (
                <RequestLinesEditor
                  key={type}
                  t={t}
                  english={english}
                  type={type}
                  lines={form.values.lines}
                  errors={form.errors}
                  disabled={send.sending}
                  setLines={(update) => form.setField('lines', update)}
                  clearErrors={form.clearErrors}
                  ready={settled}
                />
              ) : null}

              {step === 2 && !isWholesale ? <CustomFields {...fieldProps} part="budget" /> : null}

              {step === 2 && isWholesale ? (
                <>
                  <div className={styles.twoCol}>
                    <WholesaleField name="orgName" {...fieldProps} />
                    <WholesaleField name="orgType" {...fieldProps} />
                  </div>
                  <div className={styles.twoCol}>
                    <WholesaleField name="phone" {...fieldProps} />
                    <WholesaleField name="city" {...fieldProps} />
                  </div>
                  <div className={styles.twoCol}>
                    <WholesaleField name="date" {...fieldProps} />
                    <WholesaleField name="budget" {...fieldProps} />
                  </div>
                  <WholesaleField name="customizations" {...fieldProps} />
                  <WholesaleField name="photo" {...fieldProps} />
                </>
              ) : null}

              {step === lastStep ? (
                <div className={own.review}>
                  <ReviewSection
                    title={labels[1]}
                    t={t}
                    editLabel={t.editStep(labels[1])}
                    onEdit={() => goTo(1)}
                  >
                    <ReviewLines t={t} english={english} lines={form.values.lines} />
                  </ReviewSection>
                  {isWholesale ? (
                    <ReviewSection title={t.stepWholesaleDetails} t={t} editLabel={t.editStep(t.stepWholesaleDetails)} onEdit={() => goTo(2)}>
                      <dl className={own.reviewList}>
                        <ReviewRow label={t.orgName} value={w.orgName} />
                        <ReviewRow label={t.orgType} value={organizationTypeLabel(w.orgType, english)} />
                        <ReviewRow label={t.phone} value={<bdi dir="ltr">{w.phone}</bdi>} />
                        <ReviewRow label={t.deliveryCity} value={w.city} />
                        <ReviewRow label={t.deliveryDate} value={w.date ? <bdi dir="ltr">{w.date}</bdi> : notProvided} />
                        <ReviewRow
                          label={t.wholesaleBudget}
                          value={w.budget ? `${w.budget} $ ${w.basis === 'unit' ? t.basisSuffixUnit : t.basisSuffixTotal}` : notProvided}
                        />
                        <ReviewRow
                          label={t.customizations}
                          value={w.customizations.length ? w.customizations.map((value) => customizationLabel(value, english)).join(english ? ', ' : '، ') : t.none}
                        />
                        {w.customizations.includes('other') ? (
                          <ReviewRow label={t.customizationOtherNote} value={<bdi>{w.notes}</bdi>} />
                        ) : null}
                        <ReviewRow label={t.photoLabel} value={w.photo ? w.photo.name : notProvided} />
                      </dl>
                    </ReviewSection>
                  ) : (
                    <ReviewSection title={t.stepCustomBudget} t={t} editLabel={t.editStep(t.stepCustomBudget)} onEdit={() => goTo(2)}>
                      <dl className={own.reviewList}>
                        <ReviewRow label={t.budget} value={`${c.budget} $`} />
                        <ReviewRow label={t.photoLabel} value={c.photo ? c.photo.name : notProvided} />
                      </dl>
                    </ReviewSection>
                  )}
                </div>
              ) : null}

              {send.status === 'error' ? <SendFailed t={t} onRetry={sendRequest} /> : null}

              {step === 0 ? (
                <p className={own.account}>
                  <UserRound size={16} aria-hidden="true" />
                  <span>{t.typeSignedIn}</span>
                </p>
              ) : (
                <div className={own.navBlock}>
                  {step === lastStep ? (
                    <p className={own.account}>
                      <UserRound size={16} aria-hidden="true" />
                      <span>{t.sendAsAccount}</span>
                    </p>
                  ) : null}
                  <div className={own.nav}>
                    <Button variant="ghost" icon={BackIcon} onClick={() => goTo(step - 1)} disabled={send.sending}>
                      {t.back}
                    </Button>
                    {step < lastStep ? (
                      <Button variant="primary" type="submit" icon={NextIcon} iconPosition="end">
                        {t.next}
                      </Button>
                    ) : (
                      <Button variant="primary" type="submit" loading={send.sending}>
                        {send.sending ? t.sending : isWholesale ? t.sendWholesale : t.sendCustom}
                      </Button>
                    )}
                  </div>
                </div>
              )}
            </form>
          )}
        </div>
      </div>
      <WholesalePrototypeBar variant="C" english={english} onFillExample={fillExample} />
    </PrototypeSurface>
  );
}

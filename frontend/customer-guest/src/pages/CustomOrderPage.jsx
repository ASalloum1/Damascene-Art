// The custom order («طلب مخصص», spec #245), ported from the approved prototype, variant C
// (#244, 59788eac): a short stepper that starts with the request type (a card moves
// straight on), then the product lines (a catalog product or «أخرى», each with a
// quantity), the budget and photo, and a review that sends the order.
// SEAM(#259): the wholesale card stays disabled until the wholesale request exists.
//
// The scene editor hands a generated scene over through sessionStorage: the form opens on
// the product step with the scene's prompt on line 1, and the scene attached as the photo.

import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Building2, Check, CheckCircle, Gem, Pencil, UserRound } from 'lucide-react';
import { customerFetch } from '../api/customerAuth.js';
import { useApi } from '../context/apiContext.js';
import { SectionHeader } from '../components/SectionHeader.jsx';
import { Button } from '../components/Button.jsx';
import { Badge } from '../components/Badge.jsx';
import { InputField } from '../components/InputField.jsx';
import { resolveImageUrl } from '../utils/imageUrl.js';
import { useAuthPreferences } from '../../../shared/authPreferencesContext.js';
import { requestCopyFor } from './customOrder/requestCopy.js';
import {
  checkRequestStep,
  emptyCustomRequest,
  focusFirstInvalid,
  newRequestLine,
  toRequestBody,
  useCatalogProducts,
  useRequestForm,
} from './customOrder/requestLines.js';
import { FormAlert, FormSurface, PhotoPicker, SendFailed } from './customOrder/FormParts.jsx';
import { RequestLinesEditor, ReviewLines } from './customOrder/RequestLines.jsx';
import styles from './customOrder/customOrder.module.css';
import own from './customOrder/CustomOrderSteps.module.css';

const SCENE_KEYS = [
  'damascene.scene.referenceImageUrl',
  'damascene.scene.referenceImageId',
  'damascene.scene.referenceImagePrompt',
];

const clearSceneKeys = () => {
  SCENE_KEYS.forEach((k) => {
    try { sessionStorage.removeItem(k); } catch { /* ignore */ }
  });
};

/** The scene handed over by the scene editor, read once and cleared. */
function takeSceneHandoff() {
  const safeGet = (k) => {
    try { return sessionStorage.getItem(k); } catch { return null; }
  };
  const url = safeGet(SCENE_KEYS[0]);
  const id = safeGet(SCENE_KEYS[1]);
  const handoff = url && id ? { url, id, prompt: (safeGet(SCENE_KEYS[2]) ?? '').trim() } : null;
  clearSceneKeys();
  return handoff;
}

const deriveSceneFilename = (url) => {
  try {
    const path = new URL(url, 'http://x').pathname;
    const base = path.split('/').pop() || 'scene-reference';
    return base.includes('.') ? base : `${base}.jpg`;
  } catch {
    return 'scene-reference.jpg';
  }
};

// Step 1 is the type, step 4 the review: only steps 2 and 3 have fields to check.
const STEP_CHECKS = [[], ['lines'], ['budget', 'photo'], []];

const stepLabels = (t) => [t.stepType, t.stepCustomProduct, t.stepCustomBudget, t.stepReview];


function StepIndicator({ t, labels, step }) {
  return (
    <nav aria-label={t.stepsLabel} className={own.stepsNav}>
      <ol className={own.steps}>
        {labels.map((label, index) => {
          const state = index < step ? 'done' : index === step ? 'current' : 'todo';
          return (
            <li key={label} className={own.step} data-state={state} aria-current={state === 'current' ? 'step' : undefined}>
              <span className={own.stepMarker} aria-hidden="true">
                {state === 'done' ? <Check size={14} /> : index + 1}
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
 * SEAM(#259): the wholesale card is disabled until the wholesale request exists.
 */
function TypeChoices({ t, value, onChoose, goIcon }) {
  const GoIcon = goIcon;
  const choices = [
    { value: 'custom', icon: Gem, title: t.choiceCustomTitle, body: t.choiceCustomBody, available: true },
    { value: 'wholesale', icon: Building2, title: t.choiceWholesaleTitle, body: t.choiceWholesaleBody, available: false },
  ];
  return (
    <div
      className={own.choices}
      role="group"
      aria-label={t.typeQuestion}
      onKeyDown={(event) => {
        // Arrow keys move between the cards that can be chosen.
        if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) return;
        event.preventDefault();
        const cards = [...event.currentTarget.querySelectorAll('button:not(:disabled)')];
        const other = cards.find((card) => card !== document.activeElement);
        other?.focus();
      }}
    >
      {choices.map(({ value: choice, icon, title, body, available }) => {
        const Icon = icon;
        return (
          <button
            key={choice}
            type="button"
            className={own.choice}
            aria-pressed={value === choice}
            disabled={!available}
            onClick={() => onChoose(choice)}
          >
            <span className={own.choiceIcon}><Icon size={26} aria-hidden="true" /></span>
            <strong className={own.choiceTitle}>{title}</strong>
            <span className={own.choiceBody}>{body}</span>
            {available ? null : <span className={own.choiceSoon}>{t.choiceSoon}</span>}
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

/** After sending: the number, the «بانتظار الموافقة» status and the way to «طلباتي». */
function RequestSent({ t, request, onReset, onNavigate }) {
  const headingRef = useRef(null);
  useEffect(() => {
    headingRef.current?.focus();
  }, []);
  return (
    <div className={styles.sent} role="status">
      <span className={styles.sentIcon}>
        <CheckCircle size={32} aria-hidden="true" />
      </span>
      <h3 ref={headingRef} tabIndex={-1} className={styles.sentTitle}>{t.sentCustomTitle}</h3>
      <dl className={own.sentFacts}>
        <div>
          <dt>{t.requestNumber}</dt>
          <dd>{`${t.customType} #${request.id}`}</dd>
        </div>
        <div>
          <dt>{t.sentStatusLabel}</dt>
          <dd><Badge text={t.statusPending} variant="warning" /></dd>
        </div>
      </dl>
      <p className={styles.sentNext}>{t.sentInOrders}</p>
      <div className={styles.sentActions}>
        {/* «طلباتي» lists the requests once #261 lands; today it opens the orders page. */}
        <Button variant="primary" onClick={() => onNavigate?.('my-orders')}>{t.goToOrders}</Button>
        <Button variant="outline" className={styles.readableOutline} onClick={onReset}>{t.newRequest}</Button>
        <Button variant="ghost" onClick={() => onNavigate?.('shop')}>{t.keepShopping}</Button>
      </div>
    </div>
  );
}

export function CustomOrderPage({ onNavigate }) {
  const { preferences } = useAuthPreferences();
  const english = preferences.language === 'en';
  const t = requestCopyFor(english);
  const { baseUrl, endpoints } = useApi();
  const catalog = useCatalogProducts(baseUrl, endpoints.products);
  // Read once, on the first render: a scene from the editor opens the form on the product step.
  const [handoff] = useState(takeSceneHandoff);
  const [type, setType] = useState(handoff ? 'custom' : '');
  const [step, setStep] = useState(handoff ? 1 : 0);
  const form = useRequestForm(() => {
    const initial = emptyCustomRequest();
    return handoff?.prompt ? { ...initial, lines: [newRequestLine({ description: handoff.prompt })] } : initial;
  });
  const [fromScene, setFromScene] = useState(false);
  const [send, setSend] = useState({ status: 'idle', sent: null, error: null });
  const formRef = useRef(null);
  const headingRef = useRef(null);
  // The send button takes the next button's place: a double click's second press
  // (click count 2) must not send. Enter submits with a click count of 0.
  const clickCount = useRef(0);
  const { setField } = form;

  // Attach the scene's image as the reference photo.
  useEffect(() => {
    if (!handoff) return undefined;
    const controller = new AbortController();
    (async () => {
      try {
        const res = await fetch(resolveImageUrl(handoff.url), {
          signal: controller.signal,
          headers: { 'ngrok-skip-browser-warning': 'true' },
        });
        const ct = res.headers.get('content-type') || '';
        if (!res.ok || !ct.startsWith('image/')) return;
        const blob = await res.blob();
        if (controller.signal.aborted) return;
        const file = new File([blob], deriveSceneFilename(handoff.url), { type: blob.type || 'image/jpeg' });
        setField('photo', (current) => current ?? file);
        setFromScene(true);
      } catch { /* Customers can still attach a reference photo themselves. */ }
    })();
    return () => controller.abort();
  }, [handoff, setField]);

  const sending = send.status === 'sending';
  const labels = stepLabels(t);
  const lastStep = labels.length - 1;
  const BackIcon = english ? ArrowLeft : ArrowRight;
  const NextIcon = english ? ArrowRight : ArrowLeft;
  const values = form.values;

  const goTo = (next) => {
    setStep(next);
    setSend({ status: 'idle', sent: null, error: null });
    window.requestAnimationFrame(() => headingRef.current?.focus());
  };

  const chooseType = (next) => {
    setType(next);
    goTo(1);
  };

  const sendRequest = async () => {
    setSend({ status: 'sending', sent: null, error: null });
    try {
      const response = await customerFetch(`${baseUrl}${endpoints.specialOrders}`, {
        method: 'POST',
        headers: { Accept: 'application/json', 'ngrok-skip-browser-warning': 'true' },
        body: toRequestBody(values),
      });
      if (!response.ok) {
        const payload = await response.json().catch(() => ({}));
        console.error('CustomOrderPage.sendRequest: the server refused the custom order', {
          status: response.status,
          fields: Object.keys(payload?.errors ?? {}),
        });
        // The server's message is never shown: a refused photo gets its own copy, anything else the send error.
        const photoRefused = response.status === 422 && Boolean(payload?.errors?.photo);
        const invalid = response.status === 422 && !photoRefused;
        setSend({ status: photoRefused || invalid ? 'invalid' : 'error', sent: null, error: photoRefused ? t.photoError : t.reviewFields });
        return;
      }
      const payload = await response.json();
      setSend({ status: 'sent', sent: payload.data.special_order, error: null });
      setFromScene(false);
    } catch (error) {
      console.error('CustomOrderPage.sendRequest: the custom order could not be sent', { message: error?.message });
      setSend({ status: 'error', sent: null, error: null });
    }
  };

  const handleSubmit = (event) => {
    event.preventDefault();
    if (step === 0 || sending) return;
    if (step < lastStep) {
      const errors = checkRequestStep(values, STEP_CHECKS[step], t);
      form.setErrors(errors);
      if (errors.form) focusFirstInvalid(formRef.current);
      else goTo(step + 1);
      return;
    }
    const doubleClick = clickCount.current > 1;
    clickCount.current = 0;
    if (!doubleClick) sendRequest();
  };

  const startOver = () => {
    form.setValues(emptyCustomRequest());
    form.setErrors({});
    setFromScene(false);
    setType('');
    setStep(0);
    setSend({ status: 'idle', sent: null, error: null });
  };

  const stepHeading = step === 0 ? t.typeQuestion : labels[step];
  const notProvided = <span className={own.muted}>{t.notProvided}</span>;

  return (
    <FormSurface english={english} theme={preferences.theme}>
      <div className={styles.narrow}>
        <SectionHeader title={t.customTitle} subtitle={t.customSubtitle} />
        <div className={styles.card}>
          {send.status === 'sent' ? (
            <RequestSent t={t} request={send.sent} onReset={startOver} onNavigate={onNavigate} />
          ) : (
            <form
              ref={formRef}
              className={own.wizard}
              onSubmit={handleSubmit}
              onClickCapture={(event) => { clickCount.current = event.detail; }}
              noValidate
            >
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
                  t={t}
                  lines={values.lines}
                  errors={form.errors}
                  disabled={sending}
                  setLines={(update) => form.setField('lines', update)}
                  clearErrors={form.clearErrors}
                  catalog={catalog}
                />
              ) : null}

              {step === 2 ? (
                <>
                  <InputField
                    name="budget"
                    label={t.budget}
                    placeholder={t.budgetPlaceholder}
                    hint={t.budgetHint}
                    inputMode="decimal"
                    required
                    value={values.budget}
                    onChange={(event) => form.setField('budget', event.target.value)}
                    disabled={sending}
                    error={form.errors.budget}
                  />
                  <PhotoPicker
                    t={t}
                    file={values.photo}
                    fromScene={fromScene}
                    onChange={(file) => {
                      form.setField('photo', file);
                      setFromScene(false);
                    }}
                    disabled={sending}
                    error={form.errors.photo}
                  />
                </>
              ) : null}

              {step === lastStep ? (
                <div className={own.review}>
                  <ReviewSection title={labels[1]} t={t} editLabel={t.editStep(labels[1])} onEdit={() => goTo(1)}>
                    <ReviewLines t={t} lines={values.lines} />
                  </ReviewSection>
                  <ReviewSection title={labels[2]} t={t} editLabel={t.editStep(labels[2])} onEdit={() => goTo(2)}>
                    <dl className={own.reviewList}>
                      <ReviewRow label={t.budget} value={`${values.budget.trim()} $`} />
                      <ReviewRow label={t.photoLabel} value={values.photo ? values.photo.name : notProvided} />
                    </dl>
                  </ReviewSection>
                </div>
              ) : null}

              {send.status === 'invalid' ? <FormAlert>{send.error}</FormAlert> : null}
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
                    <Button variant="ghost" icon={BackIcon} onClick={() => goTo(step - 1)} disabled={sending}>
                      {t.back}
                    </Button>
                    {step < lastStep ? (
                      <Button variant="primary" type="submit" icon={NextIcon} iconPosition="end">
                        {t.next}
                      </Button>
                    ) : (
                      <Button variant="primary" type="submit" loading={sending}>
                        {sending ? t.sending : t.sendCustom}
                      </Button>
                    )}
                  </div>
                </div>
              )}
            </form>
          )}
        </div>
      </div>
    </FormSurface>
  );
}

export default CustomOrderPage;

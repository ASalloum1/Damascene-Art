// The custom order («طلب مخصص») and the wholesale request («طلب جملة», #259), spec #245,
// ported from the approved prototype, variant C (#244, 59788eac): a short stepper that
// starts with the request type (a card moves straight on). Both types then fill the same
// product lines (a catalog product or «أخرى», each with a quantity). Custom order: budget
// and photo, then review. Wholesale request: organization and delivery, then review.
//
// The scene editor hands a generated scene over through sessionStorage: the form opens on
// the product step with the scene's prompt on line 1, and the scene attached as the photo.

import { formatCurrency } from '../utils/currency.js';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Building2, Check, CheckCircle, Gem, Pencil, UserRound } from 'lucide-react';
import { fetchProductDetails, mapCatalogProduct } from '../api/catalogApi.js';
import { customerFetch } from '../api/customerAuth.js';
import { useApi } from '../context/apiContext.js';
import { SectionHeader } from '../components/SectionHeader.jsx';
import { Button } from '../components/Button.jsx';
import { Badge } from '../components/Badge.jsx';
import { InputField } from '../components/InputField.jsx';
import { LoadErrorCard } from '../components/LoadErrorCard.jsx';
import { useToast } from '../components/toastContext.js';
import { fetchImageFile, resolveImageUrl } from '../utils/imageUrl.js';
import { useAuthPreferences } from '../../../shared/authPreferencesContext.js';
import { customizationLabel, organizationTypeLabel } from '../../../shared/specialRequests/wholesaleFields.js';
import { requestCopyFor } from './customOrder/requestCopy.js';
import {
  askedLines,
  checkRequestStep,
  emptyCustomRequest,
  emptyWholesaleRequest,
  errorTexts,
  focusFirstInvalid,
  newRequestLine,
  toRequestBody,
  useCatalogProducts,
  useRequestForm,
} from './customOrder/requestLines.js';
import { useStepHistory } from './customOrder/useStepHistory.js';
import { FormAlert, FormSurface, PhotoPicker } from './customOrder/FormParts.jsx';
import { RequestLinesEditor, ReviewLines } from './customOrder/RequestLines.jsx';
import { WholesaleField } from './customOrder/WholesaleFields.jsx';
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

// Step 1 is the type, step 4 the review: only steps 2 and 3 have fields to check.
const STEP_CHECKS = {
  custom: [[], ['lines'], ['budget', 'photo'], []],
  wholesale: [[], ['lines'], ['orgName', 'orgType', 'phone', 'city', 'date', 'optionalBudget', 'otherNote', 'photo'], []],
};

const stepLabels = (t, type) => (type === 'wholesale'
  ? [t.stepType, t.stepWholesaleItems, t.stepWholesaleDetails, t.stepReview]
  : [t.stepType, t.stepCustomProduct, t.stepCustomBudget, t.stepReview]);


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
        // Arrow keys move between the two cards.
        if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) return;
        event.preventDefault();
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
        <h3 className={own.reviewTitle}>{title}</h3>
        <Button variant="ghost" size="sm" icon={Pencil} onClick={onEdit} ariaLabel={editLabel}>
          {t.edit}
        </Button>
      </div>
      {children}
    </section>
  );
}

function ReviewRow({ label, value, dir }) {
  return (
    <div className={own.reviewRow}>
      <dt>{label}</dt>
      <dd dir={dir}>{value}</dd>
    </div>
  );
}

/** After sending: the number, the «بانتظار الموافقة» status and the way to «طلباتي». */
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
      <h2 ref={headingRef} tabIndex={-1} className={styles.sentTitle}>
        {wholesale ? t.sentWholesaleTitle : t.sentCustomTitle}
      </h2>
      <dl className={own.sentFacts}>
        <div>
          <dt>{t.requestNumber}</dt>
          <dd>{`${wholesale ? t.wholesaleType : t.customType} #${request.id}`}</dd>
        </div>
        <div>
          <dt>{t.sentStatusLabel}</dt>
          <dd><Badge text={t.statusPending} variant="warning" /></dd>
        </div>
      </dl>
      <p className={styles.sentNext}>{t.sentInOrders}</p>
      <div className={styles.sentActions}>
        {/* «طلباتي» lists the request at the top, «بانتظار الموافقة» (#261). */}
        <Button variant="primary" onClick={() => onNavigate?.('my-orders')}>{t.goToOrders}</Button>
        <Button variant="outline" className={styles.readableOutline} onClick={onReset}>{t.newRequest}</Button>
        <Button variant="ghost" onClick={() => onNavigate?.('shop')}>{t.keepShopping}</Button>
      </div>
    </div>
  );
}

export function CustomOrderPage({ onNavigate, params }) {
  const { preferences } = useAuthPreferences();
  const english = preferences.language === 'en';
  const t = requestCopyFor(english);
  const { showToast } = useToast();
  const { baseUrl, endpoints } = useApi();
  const catalog = useCatalogProducts(baseUrl, endpoints.products);
  // Read once, on the first render: a scene from the editor opens the form on the product step.
  const [scene] = useState(takeSceneHandoff);
  // Sold-out products to make for the customer (#375): the form opens with one on each line.
  const [asked] = useState(() => askedLines(params?.products ?? []));
  // A scene left from an earlier visit has nothing to do with them.
  const handoff = asked.length ? null : scene;
  const [type, setType] = useState(handoff || asked.length ? 'custom' : params?.type === 'wholesale' ? 'wholesale' : '');
  const [step, setStep] = useState(type ? 1 : 0);
  // One form per type, so switching back keeps what each type had (the scene handoff is a custom order).
  const custom = useRequestForm(() => {
    const initial = emptyCustomRequest();
    if (asked.length) return { ...initial, lines: asked };
    return handoff?.prompt ? { ...initial, lines: [newRequestLine({ description: handoff.prompt })] } : initial;
  });
  const wholesale = useRequestForm(emptyWholesaleRequest);
  const [fromScene, setFromScene] = useState(false);
  const [send, setSend] = useState({ status: 'idle', sent: null });
  const formRef = useRef(null);
  const headingRef = useRef(null);
  // The send button takes the next button's place: a double click's second press
  // (click count 2) must not send. Enter submits with a click count of 0.
  const clickCount = useRef(0);
  const { setField, clearErrors } = custom;

  // Attach the scene's image as the reference photo.
  useEffect(() => {
    if (!handoff) return undefined;
    const controller = new AbortController();
    (async () => {
      try {
        const file = await fetchImageFile(resolveImageUrl(handoff.url), controller.signal, 'scene-reference');
        if (!file || controller.signal.aborted) return;
        setField('photo', (current) => current ?? file);
        setFromScene(true);
      } catch { /* Customers can still attach a reference photo themselves. */ }
    })();
    return () => controller.abort();
  }, [handoff, setField]);

  const loadAsked = useCallback((lines, signal) => Promise.all(lines.map(async ({ key, asked: { id } }) => {
    // The customer may already have picked something on this line, or removed it, or picked this
    // product on another line: a product has one line, so the empty one goes.
    const update = (fields) => setField('lines', (current) => (
      fields.product_id && current.some((line) => line.key !== key && line.product_id === fields.product_id)
        ? current.filter((line) => line.key !== key || line.choice)
        : current.map((line) => (line.key === key && !line.choice ? { ...line, ...fields } : line))));
    try {
      const product = mapCatalogProduct(await fetchProductDetails(baseUrl, Number(id), signal));
      if (signal?.aborted) return;
      update({ choice: 'product', product_id: product.id, product });
      // They may also have tried to go on without it.
      clearErrors([`${key}.product`]);
    } catch (error) {
      if (signal?.aborted) return;
      console.error('CustomOrderPage.loadAsked: a sold-out product could not be loaded', { productId: id, status: error?.status });
      // Hidden products return 404. A missing ID fails the details endpoint's exists rule.
      update({ asked: { id, status: [404, 422].includes(error?.status) ? 'gone' : 'failed' } });
    }
  })), [baseUrl, clearErrors, setField]);

  useEffect(() => {
    const controller = new AbortController();
    loadAsked(asked, controller.signal);
    return () => controller.abort();
  }, [asked, loadAsked]);

  const notLoaded = custom.values.lines.filter((line) => !line.choice && ['failed', 'gone'].includes(line.asked?.status));
  // A product the shop no longer shows would fail again.
  const retryable = notLoaded.filter((line) => line.asked.status === 'failed');
  const retryAsked = () => {
    // The pressed button goes away: go on from the first line it asks for.
    formRef.current?.querySelector(`[data-line="${retryable[0].key}"] [aria-haspopup]`)?.focus();
    setField('lines', (lines) => lines.map((line) => (line.asked?.status === 'failed' ? { ...line, asked: { ...line.asked, status: 'loading' } } : line)));
    loadAsked(retryable);
  };

  const sending = send.status === 'sending';
  const isWholesale = type === 'wholesale';
  const form = isWholesale ? wholesale : custom;
  const labels = stepLabels(t, type);
  const lastStep = labels.length - 1;
  const BackIcon = english ? ArrowLeft : ArrowRight;
  const NextIcon = english ? ArrowRight : ArrowLeft;
  const values = form.values;
  const errors = errorTexts(form.errors, t, type);
  const fieldProps = { t, english, values, errors, onField: form.setField, disabled: sending };

  const showStep = (next) => {
    setStep(next);
    setSend({ status: 'idle', sent: null });
    // What a step still misses is said on that step only.
    form.setErrors({});
    window.requestAnimationFrame(() => headingRef.current?.focus());
  };

  // The browser's Back and Forward move between the steps too (#179). The page stays mounted, so
  // both keep what was typed.
  const history = useStepHistory(step, (to) => {
    if (send.status === 'sent') return to;
    if (sending) return step;
    // Forward asks for what «التالي» asks for, so no step is passed over unfinished.
    for (let at = step; at < to; at += 1) {
      if (!type) return step;
      const found = checkRequestStep(values, STEP_CHECKS[type][at], type);
      if (found.form) {
        if (at !== step) showStep(at);
        form.setErrors(found);
        focusFirstInvalid(formRef.current);
        return at;
      }
    }
    showStep(to);
    return to;
  });

  const goTo = (next) => {
    if (next < step) {
      history.back(step - next, next, () => showStep(next));
      return;
    }
    history.push(next);
    showStep(next);
  };

  const chooseType = (next) => {
    setType(next);
    goTo(1);
  };

  // A send that failed is an operation error: a Toast that only informs (ADR 0034). The form keeps
  // its values, and «إرسال الطلب» sends again. The browser's or server's own text never shows.
  const sendFailed = (message = t.sendError) => {
    setSend({ status: 'idle', sent: null });
    showToast({ message, type: 'error', dismissLabel: t.closeNotice, lang: english ? 'en' : 'ar' });
  };

  const sendRequest = async () => {
    setSend({ status: 'sending', sent: null });
    try {
      const response = await customerFetch(`${baseUrl}${endpoints.specialOrders}`, {
        method: 'POST',
        headers: { Accept: 'application/json', 'ngrok-skip-browser-warning': 'true' },
        body: toRequestBody(values, type),
      });
      if (!response.ok) {
        const payload = await response.json().catch(() => ({}));
        console.error('CustomOrderPage.sendRequest: the server refused the request', {
          type,
          status: response.status,
          fields: Object.keys(payload?.errors ?? {}),
        });
        // The server's message is never shown. A refused photo is a Toast with its own copy (owner,
        // 13 Dec 2026): «تعديل» beside «الميزانية والصورة» changes it. Other refused fields keep the
        // review's alert; anything else is the send error.
        const photoRefused = response.status === 422 && Boolean(payload?.errors?.photo);
        if (photoRefused) {
          sendFailed(t.photoError);
        } else if (response.status === 422) {
          setSend({ status: 'invalid', sent: null });
        } else {
          sendFailed();
        }
        return;
      }
      const payload = await response.json();
      setSend({ status: 'sent', sent: payload.data.special_order });
      // Back leaves the page from here instead of opening the sent form again.
      history.restart(0);
      setFromScene(false);
    } catch (error) {
      console.error('CustomOrderPage.sendRequest: the request could not be sent', { type, message: error?.message });
      sendFailed();
    }
  };

  const handleSubmit = (event) => {
    event.preventDefault();
    if (step === 0 || sending) return;
    if (step < lastStep) {
      const found = checkRequestStep(values, STEP_CHECKS[type][step], type);
      form.setErrors(found);
      if (found.form) focusFirstInvalid(formRef.current);
      else goTo(step + 1);
      return;
    }
    const doubleClick = clickCount.current > 1;
    clickCount.current = 0;
    if (!doubleClick) sendRequest();
  };

  const startOver = () => {
    custom.setValues(emptyCustomRequest());
    wholesale.setValues(emptyWholesaleRequest());
    custom.setErrors({});
    wholesale.setErrors({});
    setFromScene(false);
    setType('');
    setStep(0);
    setSend({ status: 'idle', sent: null });
    history.restart(0);
  };

  const stepHeading = step === 0 ? t.typeQuestion : labels[step];
  const notProvided = <span className={own.muted}>{t.notProvided}</span>;

  return (
    <FormSurface english={english} theme={preferences.theme}>
      <div className={styles.narrow}>
        <SectionHeader
          as="h1"
          title={isWholesale ? t.wholesaleTitle : t.customTitle}
          subtitle={isWholesale ? t.wholesaleSubtitle : t.customSubtitle}
        />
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
                <h2 ref={headingRef} tabIndex={-1} className={own.stepTitle}>
                  <span className={styles.srOnly}>{`${t.stepOf(step + 1, labels.length)}: `}</span>
                  {stepHeading}
                </h2>
                {step === lastStep ? <p className={styles.sectionHint}>{t.reviewIntro}</p> : null}
              </div>

              {errors.form ? <FormAlert>{errors.form}</FormAlert> : null}

              {step === 0 ? <TypeChoices t={t} value={type} onChoose={chooseType} goIcon={NextIcon} /> : null}

              {step === 1 && !isWholesale && notLoaded.length ? (
                <LoadErrorCard
                  compact
                  title={t.askedErrorTitle(notLoaded.length)}
                  description={t.askedErrorHint}
                  onRetry={retryable.length ? retryAsked : undefined}
                />
              ) : null}

              {step === 1 ? (
                <RequestLinesEditor
                  key={type}
                  t={t}
                  type={type}
                  lines={values.lines}
                  errors={errors}
                  disabled={sending}
                  setLines={(update) => form.setField('lines', update)}
                  clearErrors={form.clearErrors}
                  catalog={catalog}
                />
              ) : null}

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

              {step === 2 && !isWholesale ? (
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
                    error={errors.budget}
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
                    error={errors.photo}
                  />
                </>
              ) : null}

              {step === lastStep ? (
                <div className={own.review}>
                  <ReviewSection title={labels[1]} t={t} editLabel={t.editStep(labels[1])} onEdit={() => goTo(1)}>
                    <ReviewLines t={t} lines={values.lines} />
                  </ReviewSection>
                  <ReviewSection title={labels[2]} t={t} editLabel={t.editStep(labels[2])} onEdit={() => goTo(2)}>
                    {isWholesale ? (
                      <dl className={own.reviewList}>
                        <ReviewRow label={t.orgName} value={<bdi>{values.orgName}</bdi>} />
                        <ReviewRow label={t.orgType} value={organizationTypeLabel(values.orgType, english)} />
                        <ReviewRow label={t.phone} value={<bdi dir="ltr">{values.phone}</bdi>} />
                        <ReviewRow label={t.deliveryCity} value={<bdi>{values.city}</bdi>} />
                        <ReviewRow label={t.deliveryDate} value={values.date ? <bdi dir="ltr">{values.date}</bdi> : notProvided} />
                        <ReviewRow
                          label={t.wholesaleBudget}
                          value={values.budget.trim()
                            ? <><bdi dir="ltr">{formatCurrency(values.budget)}</bdi> {values.basis === 'unit' ? t.basisSuffixUnit : t.basisSuffixTotal}</>
                            : notProvided}
                        />
                        <ReviewRow
                          label={t.customizations}
                          value={values.customizations.length
                            ? values.customizations.map((value) => customizationLabel(value, english)).join(english ? ', ' : '، ')
                            : t.none}
                        />
                        {values.customizations.includes('other') ? (
                          <ReviewRow label={t.customizationOtherNote} dir="auto" value={values.notes} />
                        ) : null}
                        <ReviewRow label={t.photoLabel} value={values.photo ? <bdi>{values.photo.name}</bdi> : notProvided} />
                      </dl>
                    ) : (
                      <dl className={own.reviewList}>
                        <ReviewRow label={t.budget} value={<bdi dir="ltr">{formatCurrency(values.budget)}</bdi>} />
                        <ReviewRow label={t.photoLabel} value={values.photo ? <bdi>{values.photo.name}</bdi> : notProvided} />
                      </dl>
                    )}
                  </ReviewSection>
                </div>
              ) : null}

              {send.status === 'invalid' ? <FormAlert>{t.reviewFields}</FormAlert> : null}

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
                        {sending ? t.sending : isWholesale ? t.sendWholesale : t.sendCustom}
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

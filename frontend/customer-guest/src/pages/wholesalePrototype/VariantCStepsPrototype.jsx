// PROTOTYPE ONLY (#244), variant C: `/custom-order?variant=C` as a short stepper that
// starts with the request type. Wholesale: what you need (item lines), organization and
// delivery, then review. Custom: the existing fields over two steps, then review.
// Sending is stubbed: nothing reaches the server.

import { useId, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Building2, Check, Gem, Pencil, Plus, Trash2 } from 'lucide-react';
import { SectionHeader } from '../../components/SectionHeader.jsx';
import { Button } from '../../components/Button.jsx';
import { InputField } from '../../components/InputField.jsx';
import { useAuthPreferences } from '../../../../shared/authPreferencesContext.js';
import {
  CATEGORIES,
  STAND_IN_PRODUCTS,
  WHOLESALE_MIN_QUANTITY,
  categoryLabel,
  customizationLabel,
  organizationTypeLabel,
  standInProduct,
  totalQuantity,
} from '../../../../shared/specialRequestsPrototype/wholesaleFields.js';
import { copyFor } from './prototypeCopy.js';
import {
  checkFields,
  emptyCustom,
  emptyWholesale,
  exampleCustom,
  exampleWholesale,
  focusFirstInvalid,
  newLine,
  usePrototypeForm,
  useStubSubmit,
} from './prototypeForm.js';
import { FormAlert, PrototypeNotice, PrototypeSurface, QuantityStepper, RequestSent, SendFailed } from './PrototypeParts.jsx';
import { CustomFields, WholesaleField } from './PrototypeFields.jsx';
import { WholesalePrototypeBar } from './WholesalePrototypeBar.jsx';
import styles from './prototype.module.css';
import own from './VariantCStepsPrototype.module.css';

const STEP_CHECKS = {
  custom: [[], ['category', 'description'], ['budget', 'photo'], []],
  wholesale: [[], ['lines'], ['orgName', 'orgType', 'phone', 'city', 'date', 'optionalBudget', 'photo'], []],
};

const stepLabels = (t, type) => (type === 'wholesale'
  ? [t.stepType, t.stepWholesaleItems, t.stepWholesaleDetails, t.stepReview]
  : [t.stepType, t.stepCustomProduct, t.stepCustomBudget, t.stepReview]);

const emptyWholesaleWithLine = () => ({ ...emptyWholesale(), lines: [newLine()] });

/** A line's select value: `product:<id>` for a store product, `category:<value>` otherwise. */
const lineSource = (line) => (line.productId ? `product:${line.productId}` : line.category ? `category:${line.category}` : '');
const sourceFields = (value) => {
  if (value.startsWith('product:')) return { productId: Number(value.slice(8)), category: '' };
  if (value.startsWith('category:')) return { productId: null, category: value.slice(9) };
  return { productId: null, category: '' };
};
const lineTitle = (line, english) => {
  const product = line.productId ? standInProduct(line.productId) : null;
  return product ? product.name : categoryLabel(line.category, english);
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

function TypeChoices({ t, value, error, onChange }) {
  const choices = [
    { value: 'custom', icon: Gem, title: t.choiceCustomTitle, body: t.choiceCustomBody },
    { value: 'wholesale', icon: Building2, title: t.choiceWholesaleTitle, body: t.choiceWholesaleBody },
  ];
  return (
    <fieldset className={styles.fieldset}>
      <legend className={styles.srOnly}>{t.typeQuestion}</legend>
      <div className={own.choices}>
        {choices.map(({ value: choice, icon, title, body }) => {
          const Icon = icon;
          return (
          <label key={choice} className={own.choice}>
            <input
              type="radio"
              name="request-type"
              className={styles.srOnly}
              value={choice}
              checked={value === choice}
              onChange={() => onChange(choice)}
              aria-invalid={error ? true : undefined}
            />
            <span className={own.choiceIcon}><Icon size={26} aria-hidden="true" /></span>
            <strong className={own.choiceTitle}>{title}</strong>
            <span className={own.choiceBody}>{body}</span>
            <span className={own.choiceCheck} aria-hidden="true"><Check size={14} /></span>
          </label>
          );
        })}
      </div>
      {error ? <span className={styles.fieldError} role="alert">{error}</span> : null}
    </fieldset>
  );
}

function LineEditor({ t, english, line, index, canRemove, errors, onChange, onRemove }) {
  const sourceId = useId();
  const quantityId = useId();
  const sourceError = errors[`${line.key}.source`];
  const quantityError = errors[`${line.key}.quantity`];
  return (
    <li className={own.line}>
      <div className={own.lineHead}>
        <strong>{t.lineLabel(index)}</strong>
        {canRemove ? (
          <Button variant="ghost" size="sm" icon={Trash2} onClick={onRemove} ariaLabel={t.removeLineLabel(index)}>
            {t.removeLine}
          </Button>
        ) : null}
      </div>
      <div className={own.lineGrid}>
        <div className={own.field}>
          <label htmlFor={sourceId} className={own.label}>
            {t.lineSource}
            <span className={own.required} aria-hidden="true"> *</span>
          </label>
          <select
            id={sourceId}
            className={`${own.select} ${sourceError ? own.selectInvalid : ''}`}
            value={lineSource(line)}
            onChange={(event) => onChange(sourceFields(event.target.value), 'source')}
            aria-invalid={sourceError ? true : undefined}
            required
          >
            <option value="" disabled>{t.lineSourcePlaceholder}</option>
            <optgroup label={t.lineGroupProducts}>
              {STAND_IN_PRODUCTS.map((product) => (
                <option key={product.id} value={`product:${product.id}`}>{`${product.name} (${product.price} $)`}</option>
              ))}
            </optgroup>
            <optgroup label={t.lineGroupCategories}>
              {CATEGORIES.map((category) => (
                <option key={category.value} value={`category:${category.value}`}>{english ? category.en : category.ar}</option>
              ))}
            </optgroup>
          </select>
          {sourceError ? <span className={styles.fieldError} role="alert">{sourceError}</span> : null}
        </div>
        <div className={own.field}>
          <label htmlFor={quantityId} className={own.label}>
            {t.lineQuantity}
            <span className={own.required} aria-hidden="true"> *</span>
          </label>
          <QuantityStepper
            id={quantityId}
            t={t}
            min={1}
            value={line.quantity}
            onChange={(quantity) => onChange({ quantity }, 'quantity')}
            invalid={Boolean(quantityError)}
          />
          {quantityError ? <span className={styles.fieldError} role="alert">{quantityError}</span> : null}
        </div>
      </div>
      <InputField
        label={t.lineNote}
        placeholder={t.lineNotePlaceholder}
        value={line.note}
        onChange={(event) => onChange({ note: event.target.value }, 'note')}
      />
    </li>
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

export default function VariantCStepsPrototype({ onNavigate }) {
  const { preferences } = useAuthPreferences();
  const english = preferences.language === 'en';
  const t = copyFor(english);
  const [type, setType] = useState('');
  const [typeError, setTypeError] = useState('');
  const [step, setStep] = useState(0);
  const custom = usePrototypeForm(emptyCustom);
  const wholesale = usePrototypeForm(emptyWholesaleWithLine);
  const send = useStubSubmit();
  const formRef = useRef(null);
  const headingRef = useRef(null);
  // The send button takes the next button's place: ignore a double click's second press.
  const arrivedAt = useRef(0);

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
    setTypeError('');
  };

  const handleSubmit = (event) => {
    event.preventDefault();
    if (step === 0) {
      if (!type) {
        setTypeError(t.chooseType);
        focusFirstInvalid(formRef.current);
        return;
      }
      goTo(1);
      return;
    }
    if (step < lastStep) {
      const errors = checkFields(form.values, STEP_CHECKS[type][step], t, { linesMode: 'source' });
      form.setErrors(errors);
      if (errors.form) focusFirstInvalid(formRef.current);
      else goTo(step + 1);
      return;
    }
    if (performance.now() - arrivedAt.current < 500) return;
    send.submit(type);
  };

  const lines = wholesale.values.lines;
  const addLine = () => {
    const line = newLine();
    wholesale.setField('lines', (current) => [...current, line]);
  };
  const updateLine = (key, fields, name) => {
    wholesale.setField('lines', (current) => current.map((line) => (line.key === key ? { ...line, ...fields } : line)));
    wholesale.clearErrors([`${key}.${name}`]);
  };
  const removeLine = (key) => {
    wholesale.setField('lines', (current) => current.filter((line) => line.key !== key));
    wholesale.clearErrors([`${key}.source`, `${key}.quantity`]);
  };

  const startOver = () => {
    custom.setValues(emptyCustom());
    wholesale.setValues(emptyWholesaleWithLine());
    custom.setErrors({});
    wholesale.setErrors({});
    setType('');
    setStep(0);
    send.reset();
  };

  const fillExample = () => {
    custom.setValues(exampleCustom(english));
    wholesale.setValues(exampleWholesale(english));
    custom.setErrors({});
    wholesale.setErrors({});
    setType((current) => current || 'wholesale');
    setTypeError('');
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
            <RequestSent t={t} kind={type} number={send.requestNumber} onReset={startOver} onNavigate={onNavigate} />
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

              {step === 0 ? <TypeChoices t={t} value={type} error={typeError} onChange={chooseType} /> : null}

              {step === 1 && !isWholesale ? <CustomFields {...fieldProps} part="product" /> : null}
              {step === 2 && !isWholesale ? <CustomFields {...fieldProps} part="budget" /> : null}

              {step === 1 && isWholesale ? (
                <div className={own.linesBlock}>
                  <ol className={own.lines}>
                    {lines.map((line, index) => (
                      <LineEditor
                        key={line.key}
                        t={t}
                        english={english}
                        line={line}
                        index={index + 1}
                        canRemove={lines.length > 1}
                        errors={wholesale.errors}
                        onChange={(fields, name) => updateLine(line.key, fields, name)}
                        onRemove={() => removeLine(line.key)}
                      />
                    ))}
                  </ol>
                  <div className={own.linesFoot}>
                    <Button variant="outline" size="sm" icon={Plus} className={styles.readableOutline} onClick={addLine}>
                      {t.addLine}
                    </Button>
                    <span className={own.linesTotal}>{t.linesTotal(totalQuantity(lines), WHOLESALE_MIN_QUANTITY)}</span>
                  </div>
                  {wholesale.errors.lines ? (
                    <p className={styles.fieldError} role="alert" tabIndex={-1} data-invalid-anchor>{wholesale.errors.lines}</p>
                  ) : null}
                </div>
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

              {step === lastStep && isWholesale ? (
                <div className={own.review}>
                  <ReviewSection title={t.stepWholesaleItems} t={t} editLabel={t.editStep(t.stepWholesaleItems)} onEdit={() => goTo(1)}>
                    <ul className={own.reviewLines}>
                      {w.lines.map((line) => (
                        <li key={line.key}>
                          <span className={own.reviewLineName}>
                            {lineTitle(line, english)}
                            {line.note ? <small>{line.note}</small> : null}
                          </span>
                          <span className={own.reviewLineQty}>{`× ${line.quantity}`}</span>
                        </li>
                      ))}
                    </ul>
                    <p className={own.reviewTotal}>{`${t.summaryQuantity}: ${totalQuantity(w.lines)}`}</p>
                  </ReviewSection>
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
                      <ReviewRow label={t.photoLabel} value={w.photo ? w.photo.name : notProvided} />
                    </dl>
                  </ReviewSection>
                </div>
              ) : null}

              {step === lastStep && !isWholesale ? (
                <div className={own.review}>
                  <ReviewSection title={t.stepCustomProduct} t={t} editLabel={t.editStep(t.stepCustomProduct)} onEdit={() => goTo(1)}>
                    <dl className={own.reviewList}>
                      <ReviewRow label={t.category} value={categoryLabel(c.category, english)} />
                      <ReviewRow label={t.dimensions} value={c.dimensions || notProvided} />
                      <ReviewRow label={t.variants} value={c.variants || notProvided} />
                      <ReviewRow label={t.description} value={c.description} />
                    </dl>
                  </ReviewSection>
                  <ReviewSection title={t.stepCustomBudget} t={t} editLabel={t.editStep(t.stepCustomBudget)} onEdit={() => goTo(2)}>
                    <dl className={own.reviewList}>
                      <ReviewRow label={t.budget} value={`${c.budget} $`} />
                      <ReviewRow label={t.photoLabel} value={c.photo ? c.photo.name : notProvided} />
                    </dl>
                  </ReviewSection>
                </div>
              ) : null}

              {send.status === 'error' ? <SendFailed t={t} onRetry={() => send.submit(type)} /> : null}

              <div className={own.nav}>
                {step > 0 ? (
                  <Button variant="ghost" icon={BackIcon} onClick={() => goTo(step - 1)} disabled={send.sending}>
                    {t.back}
                  </Button>
                ) : <span />}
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
            </form>
          )}
        </div>
      </div>
      <WholesalePrototypeBar variant="C" english={english} onFillExample={fillExample} />
    </PrototypeSurface>
  );
}

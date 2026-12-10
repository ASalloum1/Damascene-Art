// PROTOTYPE ONLY (#244), variant B: «طلبات الجملة», a separate page at
// `/wholesale?variant=B`. Item lines are picked from the stand-in catalog with quantity
// steppers (plus lines for products the store does not carry), with a sticky summary.
// Without `?variant=B` the path renders the app's not-found page, as it did before.
// Sending is stubbed: nothing reaches the server.

import { useId, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Boxes, Check, CircleCheck, Handshake, Info, PackagePlus, PencilRuler, Plus, Search, Trash2, X } from 'lucide-react';
import { SectionHeader } from '../../components/SectionHeader.jsx';
import { Button } from '../../components/Button.jsx';
import { InputField } from '../../components/InputField.jsx';
import NotFoundPage from '../NotFoundPage.jsx';
import { useAuthPreferences } from '../../../../shared/authPreferencesContext.js';
import { appHref, readVariant, useLocationSearch } from '../../../../shared/specialRequestsPrototype/prototypeUrl.js';
import {
  CATEGORIES,
  STAND_IN_PRODUCTS,
  WHOLESALE_MIN_QUANTITY,
  categoryLabel,
  standInProduct,
  totalQuantity,
} from '../../../../shared/specialRequestsPrototype/wholesaleFields.js';
import { copyFor } from './prototypeCopy.js';
import {
  checkFields,
  emptyWholesale,
  estimateLines,
  exampleWholesale,
  focusFirstInvalid,
  formatPrice,
  newLine,
  usePrototypeForm,
  useStubSubmit,
} from './prototypeForm.js';
import { FormAlert, PrototypeNotice, PrototypeSurface, QuantityStepper, RequestSent, SendFailed } from './PrototypeParts.jsx';
import { WholesaleField } from './PrototypeFields.jsx';
import { WholesalePrototypeBar } from './WholesalePrototypeBar.jsx';
import styles from './prototype.module.css';
import own from './VariantBPrototype.module.css';

const CHECKS = ['lines', 'orgName', 'orgType', 'contactName', 'phone', 'city', 'date', 'photo'];
const PAGE_VARIANTS = ['B'];

const productMatches = (product, query) => {
  if (!query) return true;
  const haystack = `${product.name} ${product.category} ${categoryLabel(product.category, true)}`.toLowerCase();
  return haystack.includes(query.toLowerCase());
};

/** Name of a line for the summary: the product, or the category of a product the store does not carry. */
const lineName = (line, english) => {
  const product = line.productId ? standInProduct(line.productId) : null;
  if (product) return product.name;
  return line.category ? categoryLabel(line.category, english) : null;
};

function ProductTile({ t, english, product, line, error, disabled, onAdd, onQuantity, onRemove }) {
  const selected = Boolean(line);
  return (
    <li className={own.tile} data-selected={selected}>
      <img className={own.tileImage} src={product.image} alt="" loading="lazy" width="240" height="180" />
      {selected ? (
        <>
          <span className={own.badge}>
            <Check size={12} aria-hidden="true" />
            {t.selectedBadge}
          </span>
          <button
            type="button"
            className={own.removeTile}
            onClick={onRemove}
            disabled={disabled}
            aria-label={t.removeProduct(product.name)}
            title={t.removeProduct(product.name)}
          >
            <X size={16} aria-hidden="true" />
          </button>
        </>
      ) : null}
      <div className={own.tileBody}>
        <span className={own.tileName}>{product.name}</span>
        <span className={own.tileMeta}>{categoryLabel(product.category, english)}</span>
        <span className={own.tilePrice}>{t.unitPrice(product.price)}</span>
      </div>
      <div className={own.tileAction}>
        {selected ? (
          <>
            <QuantityStepper
              t={t}
              min={1}
              value={line.quantity}
              onChange={onQuantity}
              label={t.quantityOf(product.name)}
              invalid={Boolean(error)}
              disabled={disabled}
              className={own.tileStepper}
            />
            {error ? <span className={styles.fieldError} role="alert">{error}</span> : null}
          </>
        ) : (
          <Button
            variant="outline"
            size="sm"
            full
            icon={Plus}
            className={styles.readableOutline}
            onClick={onAdd}
            disabled={disabled}
            ariaLabel={t.addProductLabel(product.name)}
          >
            {t.addProduct}
          </Button>
        )}
      </div>
    </li>
  );
}

function FreeLine({ t, english, line, index, errors, disabled, onField, onRemove }) {
  const quantityId = useId();
  const quantityError = errors[`${line.key}.quantity`];
  return (
    <li className={own.freeLine}>
      <div className={own.freeHead}>
        <strong>{t.freeLineTitle(index)}</strong>
        <Button variant="ghost" size="sm" icon={Trash2} onClick={onRemove} disabled={disabled}>
          {t.removeLine}
        </Button>
      </div>
      <div className={own.freeGrid}>
        <InputField
          label={t.freeLineCategory}
          select
          options={CATEGORIES.map((c) => ({ value: c.value, label: english ? c.en : c.ar }))}
          placeholder={t.wholesaleCategoryPlaceholder}
          value={line.category}
          onChange={(event) => onField('category', event.target.value)}
          error={errors[`${line.key}.category`]}
          disabled={disabled}
          required
        />
        <div className={own.miniField}>
          <label htmlFor={quantityId} className={own.miniLabel}>{t.lineQuantity}</label>
          <QuantityStepper
            id={quantityId}
            t={t}
            min={1}
            value={line.quantity}
            onChange={(value) => onField('quantity', value)}
            invalid={Boolean(quantityError)}
            disabled={disabled}
          />
          {quantityError ? <span className={styles.fieldError} role="alert">{quantityError}</span> : null}
        </div>
      </div>
      <InputField
        label={t.freeLineDescription}
        placeholder={t.freeLineDescriptionPlaceholder}
        value={line.note}
        onChange={(event) => onField('note', event.target.value)}
        error={errors[`${line.key}.note`]}
        disabled={disabled}
        required
      />
    </li>
  );
}

function Summary({ t, english, lines, errors, send, onRetry }) {
  const total = totalQuantity(lines);
  const catalogLines = lines.filter((line) => line.productId);
  const hasFreeLines = catalogLines.length < lines.length;
  const missing = Math.max(0, WHOLESALE_MIN_QUANTITY - total);

  return (
    <aside className={own.summary} aria-labelledby="wholesale-summary-title">
      <h3 id="wholesale-summary-title" className={own.summaryTitle}>{t.summaryTitle}</h3>
      {lines.length ? (
        <ul className={own.summaryLines}>
          {lines.map((line) => (
            <li key={line.key} className={own.summaryLine}>
              <span>{lineName(line, english) ?? t.freeLineAdd}</span>
              <span>{`× ${Number(line.quantity) || 0}`}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className={own.summaryEmpty}>{t.summaryEmpty}</p>
      )}
      <dl className={own.summaryStats}>
        <div className={own.summaryStat}>
          <dt>{t.summaryLines}</dt>
          <dd>{lines.length}</dd>
        </div>
        <div className={own.summaryStat}>
          <dt>{t.summaryQuantity}</dt>
          <dd>{total}</dd>
        </div>
      </dl>
      <p className={`${own.minimum} ${missing ? '' : own.minimumReached}`}>
        {missing ? <Info size={16} aria-hidden="true" /> : <CircleCheck size={16} aria-hidden="true" />}
        <span>{missing ? t.summaryShort(missing, WHOLESALE_MIN_QUANTITY) : t.summaryReached}</span>
      </p>
      {catalogLines.length ? (
        <div className={own.estimate}>
          <div className={own.estimateRow}>
            <span className={own.estimateLabel}>{t.summaryEstimate}</span>
            <span className={own.estimateValue}>{formatPrice(estimateLines(lines))}</span>
          </div>
          <p className={own.estimateNote}>{t.summaryEstimateNote}</p>
          {hasFreeLines ? <p className={own.estimateNote}>{t.summaryFreeLinesNote}</p> : null}
        </div>
      ) : null}
      {errors.form ? <FormAlert>{errors.form}</FormAlert> : null}
      {send.status === 'error' ? <SendFailed t={t} onRetry={onRetry} /> : null}
      <Button variant="primary" full type="submit" loading={send.sending}>
        {send.sending ? t.sending : t.sendWholesale}
      </Button>
    </aside>
  );
}

function WholesalePage({ onNavigate }) {
  const { preferences } = useAuthPreferences();
  const english = preferences.language === 'en';
  const t = copyFor(english);
  const search = useLocationSearch();
  const form = usePrototypeForm(emptyWholesale);
  const send = useStubSubmit();
  const [query, setQuery] = useState('');
  const formRef = useRef(null);
  const itemsHeadingId = useId();
  const linesErrorId = useId();
  const { values, errors, setField, clearErrors } = form;
  const disabled = send.sending;
  const fieldProps = { t, english, values, errors, onField: setField, disabled };
  const BackIcon = english ? ArrowLeft : ArrowRight;

  const state = new URLSearchParams(search).get('wholesale-state');
  const customHref = appHref(import.meta.env.BASE_URL, 'custom-order', state ? { variant: 'B', 'wholesale-state': state } : { variant: 'B' });

  const lineByProduct = new Map(values.lines.filter((line) => line.productId).map((line) => [line.productId, line]));
  const freeLines = values.lines.filter((line) => !line.productId);
  const products = STAND_IN_PRODUCTS.filter((product) => productMatches(product, query.trim()));

  const addLine = (fields) => {
    const line = newLine({ quantity: String(WHOLESALE_MIN_QUANTITY), ...fields });
    setField('lines', (lines) => [...lines, line]);
  };
  const removeLine = (key) => {
    setField('lines', (lines) => lines.filter((line) => line.key !== key));
    clearErrors([`${key}.quantity`, `${key}.category`, `${key}.note`]);
  };
  const setLineField = (key, name, value) => {
    setField('lines', (lines) => lines.map((line) => (line.key === key ? { ...line, [name]: value } : line)));
    clearErrors([`${key}.${name}`]);
  };

  const handleSubmit = (event) => {
    event.preventDefault();
    const next = checkFields(values, CHECKS, t, { linesMode: 'free' });
    form.setErrors(next);
    if (next.form) focusFirstInvalid(formRef.current);
    else send.submit('wholesale');
  };

  const startOver = () => {
    form.setValues(emptyWholesale());
    form.setErrors({});
    setQuery('');
    send.reset();
  };

  const fillExample = () => {
    form.setValues(exampleWholesale(english));
    form.setErrors({});
    send.reset();
  };

  return (
    <PrototypeSurface english={english} theme={preferences.theme}>
      <div className={own.page}>
        <a className={own.back} href={customHref}>
          <BackIcon size={16} aria-hidden="true" />
          <span>{t.backToCustom}</span>
        </a>
        <header className={own.head}>
          <SectionHeader title={t.pageTitle} subtitle={t.pageSubtitle} align="start" />
          <PrototypeNotice t={t} className={own.noticeStart} />
          <p className={own.introText}>{t.pageIntro}</p>
          <ul className={own.facts}>
            <li><Boxes size={18} aria-hidden="true" />{t.factMinimum(WHOLESALE_MIN_QUANTITY)}</li>
            <li><Handshake size={18} aria-hidden="true" />{t.factTerms}</li>
            <li><PencilRuler size={18} aria-hidden="true" />{t.factCustom}</li>
          </ul>
        </header>

        {send.status === 'sent' ? (
          <div className={`${styles.card} ${own.sentCard}`}>
            <RequestSent t={t} kind="wholesale" number={send.requestNumber} onReset={startOver} onNavigate={onNavigate} />
          </div>
        ) : (
          <form ref={formRef} className={own.layout} onSubmit={handleSubmit} noValidate>
            <div className={own.main}>
              <section className={own.section} aria-labelledby={itemsHeadingId}>
                <div className={own.sectionHead}>
                  <h3
                    id={itemsHeadingId}
                    className={styles.sectionTitle}
                    tabIndex={-1}
                    data-invalid-anchor={errors.lines ? true : undefined}
                  >
                    {t.sectionItems}
                  </h3>
                  <p className={styles.sectionHint}>{t.sectionItemsHint}</p>
                </div>
                <InputField
                  type="search"
                  label={t.searchProducts}
                  placeholder={t.searchProducts}
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') event.preventDefault();
                  }}
                  suffix={<Search size={16} aria-hidden="true" />}
                  autoComplete="off"
                />
                {products.length ? (
                  <ul className={own.products}>
                    {products.map((product) => {
                      const line = lineByProduct.get(product.id);
                      return (
                        <ProductTile
                          key={product.id}
                          t={t}
                          english={english}
                          product={product}
                          line={line}
                          error={line ? errors[`${line.key}.quantity`] : null}
                          disabled={disabled}
                          onAdd={() => addLine({ productId: product.id })}
                          onQuantity={(value) => setLineField(line.key, 'quantity', value)}
                          onRemove={() => removeLine(line.key)}
                        />
                      );
                    })}
                  </ul>
                ) : (
                  <p className={styles.sectionHint}>{t.noProducts}</p>
                )}
                {freeLines.length ? (
                  <ul className={own.freeLines}>
                    {freeLines.map((line, index) => (
                      <FreeLine
                        key={line.key}
                        t={t}
                        english={english}
                        line={line}
                        index={index + 1}
                        errors={errors}
                        disabled={disabled}
                        onField={(name, value) => setLineField(line.key, name, value)}
                        onRemove={() => removeLine(line.key)}
                      />
                    ))}
                  </ul>
                ) : null}
                <Button
                  variant="outline"
                  size="sm"
                  icon={PackagePlus}
                  className={`${styles.readableOutline} ${own.addFree}`}
                  onClick={() => addLine({ category: '' })}
                  disabled={disabled}
                >
                  {t.freeLineAdd}
                </Button>
                {errors.lines ? (
                  <p id={linesErrorId} className={styles.fieldError} role="alert">{errors.lines}</p>
                ) : null}
              </section>

              <section className={own.section} aria-label={t.sectionOrganization}>
                <h3 className={styles.sectionTitle}>{t.sectionOrganization}</h3>
                <div className={styles.twoCol}>
                  <WholesaleField name="orgName" {...fieldProps} />
                  <WholesaleField name="orgType" {...fieldProps} />
                </div>
                <div className={styles.twoCol}>
                  <WholesaleField name="contactName" {...fieldProps} />
                  <WholesaleField name="phone" {...fieldProps} />
                </div>
              </section>

              <section className={own.section} aria-label={t.sectionDelivery}>
                <h3 className={styles.sectionTitle}>{t.sectionDelivery}</h3>
                <div className={styles.twoCol}>
                  <WholesaleField name="city" {...fieldProps} />
                  <WholesaleField name="date" {...fieldProps} />
                </div>
              </section>

              <section className={own.section} aria-label={t.sectionExtras}>
                <h3 className={styles.sectionTitle}>{t.sectionExtras}</h3>
                <WholesaleField name="customizations" {...fieldProps} />
                <WholesaleField name="notes" {...fieldProps} />
                <WholesaleField name="photo" {...fieldProps} />
              </section>
            </div>

            <Summary
              t={t}
              english={english}
              lines={values.lines}
              errors={errors}
              send={send}
              onRetry={() => send.submit('wholesale')}
            />
          </form>
        )}
      </div>
      <WholesalePrototypeBar variant="B" english={english} onFillExample={fillExample} />
    </PrototypeSurface>
  );
}

/** `/wholesale` route: the prototype page with `?variant=B` in a dev build, else not found. */
export default function WholesalePagePrototype(props) {
  const variant = readVariant(useLocationSearch(), PAGE_VARIANTS);
  return variant ? <WholesalePage {...props} /> : <NotFoundPage {...props} />;
}

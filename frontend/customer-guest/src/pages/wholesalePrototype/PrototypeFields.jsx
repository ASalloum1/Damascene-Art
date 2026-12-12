// PROTOTYPE ONLY (#244). The fields the variants arrange: the custom-order fields as the
// existing page has them, and one renderer per proposed wholesale field
// (frontend/shared/specialRequestsPrototype/wholesaleFields.js).

import { useEffect, useLayoutEffect, useRef } from 'react';
import { InputField } from '../../components/InputField.jsx';
import {
  CATEGORIES,
  CUSTOMIZATIONS,
  ORGANIZATION_TYPES,
  WHOLESALE_MIN_QUANTITY,
} from '../../../../shared/specialRequestsPrototype/wholesaleFields.js';
import { CheckboxGroup, ChoiceGroup, PhotoPicker } from './PrototypeParts.jsx';
import { EARLIEST_DELIVERY } from './prototypeForm.js';
import styles from './prototype.module.css';

/**
 * A note box that starts one line high and grows a line at a time with its text (owner,
 * 12 Dec 2026), as #252's scene prompt does; the stylesheet caps it at 8 lines, past
 * which it scrolls. Keyed on the value, so a note restored by «السابق» sizes too.
 */
function fitNote(box) {
  if (!box) return;
  box.style.height = 'auto';
  const border = box.offsetHeight - box.clientHeight;
  box.style.height = `${box.scrollHeight + border}px`;
  box.style.overflowY = box.scrollHeight > box.clientHeight ? 'auto' : 'hidden';
}

function GrowingNote(props) {
  const ref = useRef(null);
  useLayoutEffect(() => fitNote(ref.current), [props.value]);
  // A line's height changes when the web font arrives; fit again then.
  useEffect(() => {
    document.fonts?.ready.then(() => fitNote(ref.current));
  }, []);
  return (
    <div className={styles.growingNote}>
      <InputField {...props} ref={ref} textarea rows={1} />
    </div>
  );
}

const localized = (list, english) => list.map((item) => ({ value: item.value, label: english ? item.en : item.ar }));

/**
 * The custom-order fields. `part` splits them for the stepper: 'product' (what to make)
 * and 'budget' (budget and photo); 'all' is the existing page's layout.
 */
export function CustomFields({ t, english, values, errors, onField, disabled, part = 'all' }) {
  const input = (name) => ({
    name,
    value: values[name],
    onChange: (event) => onField(name, event.target.value),
    disabled,
    error: errors[name],
  });

  const category = (
    <InputField
      {...input('category')}
      label={t.category}
      select
      options={localized(CATEGORIES, english)}
      placeholder={t.categoryPlaceholder}
      required
    />
  );
  const dimensions = <InputField {...input('dimensions')} label={t.dimensions} placeholder={t.dimensionsPlaceholder} />;
  const budget = (
    <InputField
      {...input('budget')}
      label={t.budget}
      placeholder={t.budgetPlaceholder}
      hint={t.budgetHint}
      inputMode="decimal"
      required
    />
  );
  const variants = <InputField {...input('variants')} label={t.variants} placeholder={t.variantsPlaceholder} />;
  const description = (
    <InputField
      {...input('description')}
      label={t.description}
      textarea
      rows={5}
      placeholder={t.descriptionPlaceholder}
      required
    />
  );
  const photo = (
    <PhotoPicker t={t} file={values.photo} onChange={(file) => onField('photo', file)} disabled={disabled} error={errors.photo} />
  );

  if (part === 'product') {
    return (
      <>
        {category}
        {dimensions}
        {variants}
        {description}
      </>
    );
  }
  if (part === 'budget') {
    return (
      <>
        {budget}
        {photo}
      </>
    );
  }
  return (
    <>
      {category}
      <div className={styles.twoCol}>
        {dimensions}
        {budget}
      </div>
      {variants}
      {description}
      {photo}
    </>
  );
}

/** One proposed wholesale field, by its name in the wholesale form state. */
export function WholesaleField({ name, t, english, values, errors, onField, disabled }) {
  const common = {
    name,
    value: values[name],
    onChange: (event) => onField(name, event.target.value),
    disabled,
    error: errors[name],
  };

  switch (name) {
    case 'orgName':
      return <InputField {...common} label={t.orgName} placeholder={t.orgNamePlaceholder} autoComplete="organization" required />;
    case 'orgType':
      return (
        <InputField
          {...common}
          label={t.orgType}
          select
          options={localized(ORGANIZATION_TYPES, english)}
          placeholder={t.orgTypePlaceholder}
          required
        />
      );
    case 'contactName':
      return <InputField {...common} label={t.contactName} placeholder={t.contactNamePlaceholder} autoComplete="name" required />;
    case 'phone':
      return (
        <InputField
          {...common}
          label={t.phone}
          type="tel"
          dir="ltr"
          // InputField's CSS sets `direction: inherit`, which outranks the dir attribute.
          style={{ direction: 'ltr', textAlign: english ? 'left' : 'right' }}
          inputMode="tel"
          autoComplete="tel"
          placeholder={t.phonePlaceholder}
          hint={t.phoneHint}
          required
        />
      );
    case 'category':
      return (
        <InputField
          {...common}
          label={t.wholesaleCategory}
          select
          options={localized(CATEGORIES, english)}
          placeholder={t.wholesaleCategoryPlaceholder}
          required
        />
      );
    case 'quantity':
      return (
        <InputField
          {...common}
          onChange={(event) => onField('quantity', event.target.value.replace(/[^\d]/g, '').slice(0, 5))}
          label={t.totalQuantity}
          inputMode="numeric"
          autoComplete="off"
          hint={t.quantityHint(WHOLESALE_MIN_QUANTITY)}
          required
        />
      );
    case 'city':
      return <InputField {...common} label={t.deliveryCity} placeholder={t.deliveryCityPlaceholder} autoComplete="address-level2" required />;
    case 'date':
      return <InputField {...common} label={t.deliveryDate} type="date" min={EARLIEST_DELIVERY} hint={t.deliveryDateHint} />;
    case 'details':
      // Variant A's required description, stored as the superset's `notes`.
      return (
        <InputField
          {...common}
          name="notes"
          value={values.notes}
          onChange={(event) => onField('notes', event.target.value)}
          error={errors.notes}
          label={t.wholesaleDescription}
          textarea
          rows={4}
          placeholder={t.wholesaleDescriptionPlaceholder}
          required
        />
      );
    case 'notes':
      return <InputField {...common} label={t.notes} textarea rows={3} placeholder={t.notesPlaceholder} />;
    case 'budget':
      return (
        <div className={styles.form}>
          <InputField
            {...common}
            label={t.wholesaleBudget}
            placeholder={t.budgetPlaceholder}
            hint={t.budgetHint}
            inputMode="decimal"
          />
          <ChoiceGroup
            legend={t.budgetBasisLabel}
            name="budget-basis"
            value={values.basis}
            onChange={(basis) => onField('basis', basis)}
            disabled={disabled}
            options={[
              { value: 'total', label: t.basisTotal },
              { value: 'unit', label: t.basisUnit },
            ]}
          />
        </div>
      );
    case 'customizations':
      // Round 3 (owner, 58): «ملاحظات على الطلب», whose «أخرى» opens a note box. The note is
      // the request's `notes`, which the admin reads under «ملاحظات الزبون».
      return (
        <div className={styles.form}>
          <CheckboxGroup
            legend={t.customizations}
            options={localized(CUSTOMIZATIONS, english)}
            values={values.customizations}
            onChange={(next) => onField('customizations', next)}
            disabled={disabled}
          />
          {values.customizations.includes('other') ? (
            <GrowingNote
              name="notes"
              value={values.notes}
              onChange={(event) => onField('notes', event.target.value)}
              disabled={disabled}
              error={errors.notes}
              label={t.customizationOtherNote}
              placeholder={t.customizationOtherPlaceholder}
              required
            />
          ) : null}
        </div>
      );
    case 'photo':
      return <PhotoPicker t={t} file={values.photo} onChange={(file) => onField('photo', file)} disabled={disabled} error={errors.photo} />;
    default:
      return null;
  }
}

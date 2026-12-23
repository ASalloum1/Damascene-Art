// The organization and delivery fields of a wholesale request («طلب جملة», spec #245,
// #259), ported from the approved prototype (#244, 59788eac; PrototypeFields.jsx
// WholesaleField) with the fields form C asks for.

import { GrowingNote } from '../../components/GrowingNote.jsx';
import { InputField } from '../../components/InputField.jsx';
import { CUSTOMIZATIONS, ORGANIZATION_TYPES } from '../../../../shared/specialRequests/wholesaleFields.js';
import { CheckboxGroup, ChoiceGroup, PhotoPicker } from './FormParts.jsx';
import { earliestDelivery } from './requestLines.js';
import styles from './customOrder.module.css';

const localized = (list, english) => list.map((item) => ({ value: item.value, label: english ? item.en : item.ar }));

/** One wholesale field, by its name in the wholesale form state. */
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
    case 'phone':
      return (
        <InputField
          {...common}
          label={t.phone}
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          placeholder={t.phonePlaceholder}
          hint={t.phoneHint}
          required
        />
      );
    case 'city':
      return <InputField {...common} label={t.deliveryCity} placeholder={t.deliveryCityPlaceholder} autoComplete="address-level2" required />;
    case 'date':
      return <InputField {...common} label={t.deliveryDate} type="date" min={earliestDelivery()} hint={t.deliveryDateHint} />;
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

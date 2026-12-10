// PROTOTYPE ONLY (#244), variant A: a type switch inside the existing custom-order card.
// «طلب مخصص» keeps the page's current fields; «طلب جملة» swaps in a lean wholesale set
// (one category and a total quantity). Sending is stubbed: nothing reaches the server.

import { useRef, useState } from 'react';
import { Building2, Gem } from 'lucide-react';
import { SectionHeader } from '../../components/SectionHeader.jsx';
import { Button } from '../../components/Button.jsx';
import { useAuthPreferences } from '../../../../shared/authPreferencesContext.js';
import { copyFor } from './prototypeCopy.js';
import {
  checkFields,
  emptyCustom,
  emptyWholesale,
  exampleCustom,
  exampleWholesale,
  focusFirstInvalid,
  usePrototypeForm,
  useStubSubmit,
} from './prototypeForm.js';
import {
  ChoiceGroup,
  FormAlert,
  PrototypeNotice,
  PrototypeSurface,
  RequestSent,
  SendFailed,
} from './PrototypeParts.jsx';
import { CustomFields, WholesaleField } from './PrototypeFields.jsx';
import { WholesalePrototypeBar } from './WholesalePrototypeBar.jsx';
import styles from './prototype.module.css';
import own from './VariantATypeSwitchPrototype.module.css';

const CUSTOM_CHECKS = ['category', 'budget', 'description', 'photo'];
const WHOLESALE_CHECKS = ['orgName', 'orgType', 'phone', 'city', 'category', 'quantity', 'date', 'optionalBudget', 'details', 'photo'];

export default function VariantATypeSwitchPrototype({ onNavigate }) {
  const { preferences } = useAuthPreferences();
  const english = preferences.language === 'en';
  const t = copyFor(english);
  const [type, setType] = useState('custom');
  const custom = usePrototypeForm(emptyCustom);
  const wholesale = usePrototypeForm(emptyWholesale);
  const send = useStubSubmit();
  const formRef = useRef(null);
  const isWholesale = type === 'wholesale';
  const form = isWholesale ? wholesale : custom;
  const fieldProps = { t, english, values: form.values, errors: form.errors, onField: form.setField, disabled: send.sending };

  const chooseType = (next) => {
    setType(next);
    send.reset();
  };

  const handleSubmit = (event) => {
    event.preventDefault();
    const errors = checkFields(form.values, isWholesale ? WHOLESALE_CHECKS : CUSTOM_CHECKS, t);
    form.setErrors(errors);
    if (errors.form) focusFirstInvalid(formRef.current);
    else send.submit(type);
  };

  const startOver = () => {
    form.setValues(isWholesale ? emptyWholesale() : emptyCustom());
    form.setErrors({});
    send.reset();
  };

  const fillExample = () => {
    custom.setValues(exampleCustom(english));
    wholesale.setValues(exampleWholesale(english));
    custom.setErrors({});
    wholesale.setErrors({});
    send.reset();
  };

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
            <>
              <ChoiceGroup
                legend={t.typeLegend}
                legendClassName={styles.srOnly}
                name="request-type"
                value={type}
                onChange={chooseType}
                disabled={send.sending}
                segmentClassName={own.typeOption}
                options={[
                  {
                    value: 'custom',
                    content: (
                      <>
                        <Gem size={20} aria-hidden="true" className={own.typeIcon} />
                        <span className={own.typeText}>
                          <strong>{t.customType}</strong>
                          <small>{t.typeCustomHint}</small>
                        </span>
                      </>
                    ),
                  },
                  {
                    value: 'wholesale',
                    content: (
                      <>
                        <Building2 size={20} aria-hidden="true" className={own.typeIcon} />
                        <span className={own.typeText}>
                          <strong>{t.wholesaleType}</strong>
                          <small>{t.typeWholesaleHint}</small>
                        </span>
                      </>
                    ),
                  },
                ]}
              />
              <p className={styles.intro}>{isWholesale ? t.wholesaleIntro : t.customIntro}</p>

              {form.errors.form ? <FormAlert>{form.errors.form}</FormAlert> : null}
              {send.status === 'error' ? <SendFailed t={t} onRetry={() => send.submit(type)} /> : null}

              <form ref={formRef} className={styles.form} onSubmit={handleSubmit} noValidate>
                {isWholesale ? (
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
                      <WholesaleField name="category" {...fieldProps} />
                      <WholesaleField name="quantity" {...fieldProps} />
                    </div>
                    <div className={styles.twoCol}>
                      <WholesaleField name="date" {...fieldProps} />
                      <WholesaleField name="budget" {...fieldProps} />
                    </div>
                    <WholesaleField name="customizations" {...fieldProps} />
                    <WholesaleField name="details" {...fieldProps} />
                    <WholesaleField name="photo" {...fieldProps} />
                  </>
                ) : (
                  <CustomFields {...fieldProps} />
                )}

                <Button variant="primary" full type="submit" loading={send.sending}>
                  {send.sending ? t.sending : isWholesale ? t.sendWholesale : t.sendCustom}
                </Button>
              </form>
            </>
          )}
        </div>
      </div>
      <WholesalePrototypeBar variant="A" english={english} onFillExample={fillExample} />
    </PrototypeSurface>
  );
}

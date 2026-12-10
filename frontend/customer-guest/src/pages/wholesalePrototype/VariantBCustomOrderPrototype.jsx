// PROTOTYPE ONLY (#244), variant B on `/custom-order`: the custom-order form stays as it
// is, with one entry block above it that leads to the separate wholesale page
// (`/wholesale?variant=B`). Sending is stubbed: nothing reaches the server.

import { useRef } from 'react';
import { ArrowLeft, ArrowRight, Building2 } from 'lucide-react';
import { SectionHeader } from '../../components/SectionHeader.jsx';
import { Button } from '../../components/Button.jsx';
import { useAuthPreferences } from '../../../../shared/authPreferencesContext.js';
import { appHref, useLocationSearch } from '../../../../shared/specialRequestsPrototype/prototypeUrl.js';
import { copyFor } from './prototypeCopy.js';
import {
  checkFields,
  emptyCustom,
  exampleCustom,
  focusFirstInvalid,
  usePrototypeForm,
  useStubSubmit,
} from './prototypeForm.js';
import { FormAlert, PrototypeNotice, PrototypeSurface, RequestSent, SendFailed } from './PrototypeParts.jsx';
import { CustomFields } from './PrototypeFields.jsx';
import { WholesalePrototypeBar } from './WholesalePrototypeBar.jsx';
import styles from './prototype.module.css';
import own from './VariantBPrototype.module.css';

const CUSTOM_CHECKS = ['category', 'budget', 'description', 'photo'];

export default function VariantBCustomOrderPrototype({ onNavigate }) {
  const { preferences } = useAuthPreferences();
  const english = preferences.language === 'en';
  const t = copyFor(english);
  const search = useLocationSearch();
  const form = usePrototypeForm(emptyCustom);
  const send = useStubSubmit();
  const formRef = useRef(null);
  const NextIcon = english ? ArrowRight : ArrowLeft;

  const state = new URLSearchParams(search).get('wholesale-state');
  const wholesaleHref = appHref(import.meta.env.BASE_URL, 'wholesale', state ? { variant: 'B', 'wholesale-state': state } : { variant: 'B' });

  const handleSubmit = (event) => {
    event.preventDefault();
    const errors = checkFields(form.values, CUSTOM_CHECKS, t);
    form.setErrors(errors);
    if (errors.form) focusFirstInvalid(formRef.current);
    else send.submit('custom');
  };

  const startOver = () => {
    form.setValues(emptyCustom());
    form.setErrors({});
    send.reset();
  };

  const fillExample = () => {
    form.setValues(exampleCustom(english));
    form.setErrors({});
    send.reset();
  };

  return (
    <PrototypeSurface english={english} theme={preferences.theme}>
      <div className={styles.narrow}>
        <SectionHeader title={t.customTitle} subtitle={t.customSubtitle} />
        <PrototypeNotice t={t} />

        <aside className={own.entry} aria-labelledby="wholesale-entry-title">
          <span className={own.entryIcon}>
            <Building2 size={24} aria-hidden="true" />
          </span>
          <div className={own.entryText}>
            <h3 id="wholesale-entry-title" className={own.entryTitle}>{t.entryTitle}</h3>
            <p>{t.entryBody}</p>
          </div>
          <a className={own.entryLink} href={wholesaleHref}>
            <span>{t.entryAction}</span>
            <NextIcon size={16} aria-hidden="true" />
          </a>
        </aside>

        <div className={styles.card}>
          {send.status === 'sent' ? (
            <RequestSent t={t} kind="custom" number={send.requestNumber} onReset={startOver} onNavigate={onNavigate} />
          ) : (
            <>
              <p className={styles.intro}>{t.customIntro}</p>
              {form.errors.form ? <FormAlert>{form.errors.form}</FormAlert> : null}
              {send.status === 'error' ? <SendFailed t={t} onRetry={() => send.submit('custom')} /> : null}
              <form ref={formRef} className={styles.form} onSubmit={handleSubmit} noValidate>
                <CustomFields
                  t={t}
                  english={english}
                  values={form.values}
                  errors={form.errors}
                  onField={form.setField}
                  disabled={send.sending}
                />
                <Button variant="primary" full type="submit" loading={send.sending}>
                  {send.sending ? t.sending : t.sendCustom}
                </Button>
              </form>
            </>
          )}
        </div>
      </div>
      <WholesalePrototypeBar variant="B" english={english} onFillExample={fillExample} />
    </PrototypeSurface>
  );
}

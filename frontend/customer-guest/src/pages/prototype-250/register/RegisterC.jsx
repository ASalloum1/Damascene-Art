// #250 register, variant C «خطوتان بتبويبين / Two steps with tabs».
import { useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from '../../../components/Button.jsx';
import { InputField } from '../../../components/InputField.jsx';
import { rememberVariant } from '../../../prototype/prototypeParams.js';
import { useAccountLanguage } from '../format.js';
import { AUTH_COPY } from '../login/authCopy.js';
import { AuthNotice } from '../login/AuthNotice.jsx';
import { AuthTabsFrame } from '../login/AuthTabsFrame.jsx';
import { focusFirstInvalid, registerFieldProps } from './registerFields.js';
import { useCustomerRegister } from './useCustomerRegister.js';
import formStyles from '../login/authForm.module.css';
import styles from './RegisterC.module.css';

const STEP_FIELDS = [
  ['first_name', 'last_name', 'email', 'phone'],
  ['address', 'password', 'password_confirmation'],
];

export default function RegisterC({ onNavigate }) {
  const { lang, english } = useAccountLanguage();
  const copy = AUTH_COPY[lang].register;
  const [step, setStep] = useState(0);
  const stepHeadingRef = useRef(null);
  const goLogin = () => {
    rememberVariant('login', 'C');
    onNavigate?.('login');
  };
  const form = useCustomerRegister(goLogin);
  const field = (name) => registerFieldProps(form, copy, name);
  // Forward points left in Arabic and right in English.
  const Forward = english ? ChevronRight : ChevronLeft;
  const Backward = english ? ChevronLeft : ChevronRight;

  const showStep = (next) => {
    setStep(next);
    // The step's heading takes focus so a screen reader hears the new step.
    requestAnimationFrame(() => stepHeadingRef.current?.focus());
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    const formElement = event.currentTarget;
    if (step === 0) {
      if (form.checkFields(STEP_FIELDS[0])) showStep(1);
      else focusFirstInvalid(formElement);
      return;
    }
    const refused = await form.submit();
    if (refused && STEP_FIELDS[0].some((name) => refused[name])) {
      setStep(0);
      focusFirstInvalid(formElement);
    } else if (refused && Object.keys(refused).length > 0) {
      focusFirstInvalid(formElement);
    }
  };

  return (
    <AuthTabsFrame active="register" onNavigate={onNavigate} busy={form.submitting} wide>
      <header>
        <h1 className={formStyles.heading}>{copy.title}</h1>
        <p className={formStyles.lede}>{copy.line}</p>
      </header>

      <form className={formStyles.form} onSubmit={handleSubmit} noValidate>
        <div className={styles.progress}>
          <h2 ref={stepHeadingRef} tabIndex={-1} className={styles.stepHeading}>
            <span className={styles.stepCount}>{copy.step(step + 1, STEP_FIELDS.length)}</span>
            <span>{copy.steps[step]}</span>
          </h2>
          <ol className={styles.bars} aria-hidden="true">
            {STEP_FIELDS.map((_, index) => (
              <li key={index} className={index <= step ? styles.barDone : styles.bar} />
            ))}
          </ol>
        </div>

        {form.formError ? <AuthNotice>{copy.errors[form.formError]}</AuthNotice> : null}

        {step === 0 ? (
          <div className={formStyles.fields}>
            <div className={formStyles.twoCol}>
              <InputField {...field('first_name')} />
              <InputField {...field('last_name')} />
            </div>
            <InputField {...field('email')} />
            <InputField {...field('phone')} />
          </div>
        ) : (
          <div className={formStyles.fields}>
            <InputField {...field('address')} />
            <InputField {...field('password')} />
            <InputField {...field('password_confirmation')} />
          </div>
        )}

        <div className={styles.actions}>
          {step === 1 ? (
            <Button variant="outline" icon={Backward} onClick={() => showStep(0)} disabled={form.submitting} className={styles.back}>
              {copy.back}
            </Button>
          ) : null}
          <Button
            type="submit"
            variant="primary"
            loading={form.submitting}
            icon={step === 0 ? Forward : undefined}
            iconPosition="end"
            className={styles.next}
          >
            {step === 0 ? copy.next : form.submitting ? copy.submitting : copy.submit}
          </Button>
        </div>

        <p className={formStyles.links}>
          <span>
            {copy.haveAccount}{' '}
            <button type="button" className={formStyles.linkButton} onClick={goLogin} disabled={form.submitting}>
              {copy.login}
            </button>
          </span>
        </p>
      </form>
    </AuthTabsFrame>
  );
}

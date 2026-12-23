// #250 register, variant B «لوحة مقسومة بمجموعات / Split panel, grouped».
import { Button } from '../../../components/Button.jsx';
import { InputField } from '../../../components/InputField.jsx';
import { useAccountLanguage } from '../format.js';
import { AUTH_COPY } from '../login/authCopy.js';
import { AuthNotice } from '../login/AuthNotice.jsx';
import { AuthSplitFrame } from '../login/AuthSplitFrame.jsx';
import { VariantSwitcher } from '../login/VariantSwitcher.jsx';
import { GoogleAbove, GoogleBelow, GoogleOnPanel, TitleRow } from '../login/GooglePlaces.jsx';
import { focusFirstInvalid, registerFieldProps } from './registerFields.js';
import { useCustomerRegister } from './useCustomerRegister.js';
import styles from '../login/authForm.module.css';

export default function RegisterB({ onNavigate }) {
  const { lang } = useAccountLanguage();
  const copy = AUTH_COPY[lang].register;
  const goLogin = () => {
    onNavigate?.('login');
  };
  const form = useCustomerRegister((email) => onNavigate?.('check-email', { email }));
  const field = (name) => registerFieldProps(form, copy, name);

  const handleSubmit = async (event) => {
    const formElement = event.currentTarget;
    const refused = await form.submit(event);
    if (refused && Object.keys(refused).length > 0) focusFirstInvalid(formElement, refused);
  };

  return (
    <AuthSplitFrame line={AUTH_COPY[lang].registerLine} panelAction={<GoogleOnPanel />}>
      <form className={styles.form} onSubmit={handleSubmit} noValidate>
        <header>
          <TitleRow>
            <h1 className={styles.heading}>{copy.title}</h1>
          </TitleRow>
          <p className={styles.lede}>{copy.line}</p>
        </header>
        <GoogleAbove />
        <AuthNotice lang={lang} error={form.formError} errors={copy.errors} />

        <fieldset className={styles.fieldset}>
          <legend className={styles.legend}>{copy.groups.you}</legend>
          <div className={styles.twoCol}>
            <InputField {...field('first_name')} />
            <InputField {...field('last_name')} />
          </div>
          <InputField {...field('email')} />
          <InputField {...field('phone')} />
        </fieldset>

        <fieldset className={styles.fieldset}>
          <legend className={styles.legend}>{copy.groups.address}</legend>
          <InputField {...field('address')} />
        </fieldset>

        <fieldset className={styles.fieldset}>
          <legend className={styles.legend}>{copy.groups.password}</legend>
          <div className={styles.twoCol}>
            <InputField {...field('password')} />
            <InputField {...field('password_confirmation')} />
          </div>
        </fieldset>

        <Button type="submit" variant="primary" full loading={form.submitting} className={styles.submit}>
          {form.submitting ? copy.submitting : copy.submit}
        </Button>
        <GoogleBelow />
        <p className={styles.links}>
          <span>
            {copy.haveAccount}{' '}
            <button type="button" className={styles.linkButton} onClick={goLogin} disabled={form.submitting}>
              {copy.login}
            </button>
          </span>
        </p>
      </form>
      <VariantSwitcher />
    </AuthSplitFrame>
  );
}

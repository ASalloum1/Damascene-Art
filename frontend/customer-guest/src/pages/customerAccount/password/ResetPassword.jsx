// The page behind the emailed password link, /reset-password#<token> (#384, ADR 0055), with the
// parts of the approved sign-in and register pages (#250 B). Opening it changes nothing.
import { useEffect, useRef, useState } from 'react';
import { Button } from '../../../components/Button.jsx';
import { InputField } from '../../../components/InputField.jsx';
import { useToast } from '../../../components/toastContext.js';
import { isSignedIn, notifyCustomerChange } from '../../../api/customerAuth.js';
import { useAccountLanguage } from '../format.js';
import { useAddressToken } from '../useAddressToken.js';
import { AUTH_COPY } from '../login/authCopy.js';
import { AuthNotice } from '../login/AuthNotice.jsx';
import { AuthSplitFrame } from '../login/AuthSplitFrame.jsx';
import { focusFirstInvalid, registerFieldProps } from '../register/registerFields.js';
import { PASSWORD_COPY } from './passwordCopy.js';
import { useNewPassword } from './useNewPassword.js';
import styles from '../login/authForm.module.css';

export default function ResetPassword({ onNavigate }) {
  const token = useAddressToken();
  return <NewPassword key={token} token={token} onNavigate={onNavigate} />;
}

function NewPassword({ token, onNavigate }) {
  const { showToast } = useToast();
  const { lang } = useAccountLanguage();
  const { reset, over } = PASSWORD_COPY[lang];
  const heading = useRef(null);
  const [saved, setSaved] = useState(false);
  const form = useNewPassword(token, {
    onSaved: async () => {
      // The server ended every session of this account. A visitor who is still signed in is in another one.
      const elsewhere = await isSignedIn({ checkAgain: true });
      notifyCustomerChange();
      showToast({ type: 'success', message: elsewhere ? reset.savedElsewhere : reset.saved, lang, duration: 8000 });
      setSaved(true);
    },
    // The pressed button disappears. The heading stays, and says what happened.
    onLinkOver: () => heading.current.focus(),
  });
  // In an effect, for the navigation of the render that knows the checked session: the one of the
  // submit still takes the visitor for signed in, and would ask for a sign-in to the account page.
  useEffect(() => {
    if (saved) onNavigate('login', null, { replace: true });
  }, [saved, onNavigate]);
  const field = (name) => registerFieldProps(form, AUTH_COPY[lang].register, name);

  const handleSubmit = async (event) => {
    const formElement = event.currentTarget;
    const refused = await form.submit(event);
    if (refused && Object.keys(refused).length > 0) focusFirstInvalid(formElement, refused);
  };

  const { title, line } = form.linkIsOver ? over : reset;
  return (
    <AuthSplitFrame line={AUTH_COPY[lang].loginLine}>
      <header role="status">
        <h1 ref={heading} tabIndex={-1} className={styles.heading}>{title}</h1>
        <p className={styles.lede}>{line}</p>
      </header>
      {form.linkIsOver ? (
        <Button variant="primary" full className={styles.submit} onClick={() => onNavigate('forgot-password')}>{over.askAgain}</Button>
      ) : (
        <form className={styles.form} onSubmit={handleSubmit} noValidate>
          <AuthNotice lang={lang} error={form.formError} errors={reset.errors} />
          <div className={styles.fields}>
            <InputField {...field('password')} />
            <InputField {...field('password_confirmation')} />
          </div>
          <Button type="submit" variant="primary" full loading={form.submitting} className={styles.submit}>
            {form.submitting ? reset.saving : reset.save}
          </Button>
        </form>
      )}
    </AuthSplitFrame>
  );
}

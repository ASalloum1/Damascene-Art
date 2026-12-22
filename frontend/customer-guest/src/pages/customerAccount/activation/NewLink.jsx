// «إرسال رابط جديد»: a button when the page knows the address, a small form when it does not.
// The answer is the same for every address, so the Toast promises nothing.
import { useState } from 'react';
import { Button } from '../../../components/Button.jsx';
import { InputField } from '../../../components/InputField.jsx';
import { useToast } from '../../../components/toastContext.js';
import { useApi } from '../../../context/apiContext.js';
import { customerFetch } from '../../../api/customerAuth.js';
import { API_CONFIG } from '../../../config/api.config.js';
import { apiErrorMessage } from '../../../../../shared/apiErrorMessages.mjs';
import { useAccountLanguage } from '../format.js';
import { ACTIVATION_COPY } from './activationCopy.js';
import styles from '../login/authForm.module.css';

function useNewLink() {
  const { baseUrl, buildRequestInit } = useApi();
  const { showToast } = useToast();
  const { lang } = useAccountLanguage();
  const [sending, setSending] = useState(false);
  const copy = ACTIVATION_COPY[lang].newLink;

  /** Resolves to true when the server refused the address itself. */
  const send = async (email) => {
    setSending(true);
    try {
      const response = await customerFetch(
        `${baseUrl}${API_CONFIG.ENDPOINTS.activationLink}`,
        buildRequestInit({ method: 'POST', headers: { 'Accept-Language': lang }, body: JSON.stringify({ email }) }),
        { purpose: 'guest' },
      );
      if (response.status === 422) return true;
      if (response.ok) showToast({ type: 'info', message: copy.sent, lang, duration: 8000 });
      else {
        console.error(`useNewLink.send: request for a new link failed with HTTP ${response.status}`);
        const message = apiErrorMessage({ status: response.status }, { lang, byStatus: { 429: copy.errors.rate_limited }, fallback: copy.errors.failed });
        showToast({ type: 'error', message, lang });
      }
    } catch {
      console.error('useNewLink.send: request for a new link failed');
      showToast({ type: 'error', message: copy.errors.network, lang });
    } finally {
      setSending(false);
    }
    return false;
  };

  return { copy, sending, send };
}

export function NewLinkButton({ email }) {
  const { copy, sending, send } = useNewLink();
  return (
    <Button variant="outline" full loading={sending} className={styles.submit} onClick={() => send(email)}>
      {sending ? copy.sending : copy.send}
    </Button>
  );
}

export function NewLinkForm() {
  const { copy, sending, send } = useNewLink();
  const [email, setEmail] = useState('');
  const [error, setError] = useState(null);

  const submit = async (event) => {
    event.preventDefault();
    const field = event.currentTarget.elements.namedItem('email');
    const address = email.trim();
    const refused = address ? (field.validity.typeMismatch || await send(address)) && 'invalid' : 'required';
    if (refused) {
      setError(refused);
      field.focus();
    }
  };

  return (
    <form className={styles.form} onSubmit={submit} noValidate>
      <InputField
        label={copy.email}
        name="email"
        type="email"
        autoComplete="email"
        placeholder="email@example.com"
        value={email}
        onChange={(event) => { setEmail(event.target.value); setError(null); }}
        error={error ? copy.errors[error] : undefined}
        required
      />
      <Button type="submit" variant="primary" full loading={sending} className={styles.submit}>
        {sending ? copy.sending : copy.send}
      </Button>
    </form>
  );
}

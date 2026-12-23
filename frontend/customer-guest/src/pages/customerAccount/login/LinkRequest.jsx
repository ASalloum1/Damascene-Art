// Asks for an emailed link: a button when the page knows the address, a small form when it does
// not. `copy` words the control, its errors and `sent`. The answer is the same for every address,
// so `sent` promises nothing.
import { useState } from 'react';
import { Button } from '../../../components/Button.jsx';
import { InputField } from '../../../components/InputField.jsx';
import { useToast } from '../../../components/toastContext.js';
import { useApi } from '../../../context/apiContext.js';
import { customerFetch } from '../../../api/customerAuth.js';
import { apiErrorMessage } from '../../../../../shared/apiErrorMessages.mjs';
import { useAccountLanguage } from '../format.js';
import styles from './authForm.module.css';

function useLinkRequest({ endpoint, copy, onSent }) {
  const { baseUrl, buildRequestInit } = useApi();
  const { showToast } = useToast();
  const { lang } = useAccountLanguage();
  const [sending, setSending] = useState(false);

  /** Resolves to true when the server refused the address itself. */
  const send = async (email) => {
    setSending(true);
    try {
      const response = await customerFetch(
        `${baseUrl}${endpoint}`,
        buildRequestInit({ method: 'POST', headers: { 'Accept-Language': lang }, body: JSON.stringify({ email }) }),
        { purpose: 'guest' },
      );
      if (response.status === 422) return true;
      if (!response.ok) {
        console.error(`useLinkRequest.send: ${endpoint} failed with HTTP ${response.status}`);
        const message = apiErrorMessage({ status: response.status }, { lang, byStatus: { 429: copy.errors.rate_limited }, fallback: copy.errors.failed });
        showToast({ type: 'error', message, lang });
      } else if (onSent) onSent(email);
      else showToast({ type: 'info', message: copy.sent, lang, duration: 8000 });
    } catch {
      console.error(`useLinkRequest.send: ${endpoint} got no answer`);
      showToast({ type: 'error', message: apiErrorMessage({ status: 0 }, { lang }), lang });
    } finally {
      setSending(false);
    }
    return false;
  };

  return { sending, send };
}

export function LinkRequestButton({ endpoint, copy, email }) {
  const { sending, send } = useLinkRequest({ endpoint, copy });
  return (
    <Button variant="outline" full loading={sending} className={styles.submit} onClick={() => send(email)}>
      {sending ? copy.sending : copy.send}
    </Button>
  );
}

/** `onSent(email)` replaces the Toast, for a page that shows the next step itself. */
export function LinkRequestForm({ endpoint, copy, onSent }) {
  const { sending, send } = useLinkRequest({ endpoint, copy, onSent });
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

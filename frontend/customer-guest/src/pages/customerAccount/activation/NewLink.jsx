// «إرسال رابط جديد» for an account that waits for activation (#383).
import { API_CONFIG } from '../../../config/api.config.js';
import { useAccountLanguage } from '../format.js';
import { LinkRequestButton, LinkRequestForm } from '../login/LinkRequest.jsx';
import { ACTIVATION_COPY } from './activationCopy.js';

export function NewLinkButton({ email }) {
  const { lang } = useAccountLanguage();
  return <LinkRequestButton endpoint={API_CONFIG.ENDPOINTS.activationLink} copy={ACTIVATION_COPY[lang].newLink} email={email} />;
}

export function NewLinkForm() {
  const { lang } = useAccountLanguage();
  return <LinkRequestForm endpoint={API_CONFIG.ENDPOINTS.activationLink} copy={ACTIVATION_COPY[lang].newLink} />;
}

// Every request of the sign-in with Google (#390, #391, ADR 0057). Neither the code, the state nor a
// password is ever logged.
import { customerFetch } from '../../../api/customerAuth.js';
import { API_CONFIG } from '../../../config/api.config.js';

/**
 * @param {string} endpoint
 * @param {object} data
 * @param {{ buildRequestInit: Function, lang: 'ar' | 'en' }} request `lang` is the language of Google's page and of
 *   an activation email
 * @returns {Promise<{ data?: object, problem?: string, email?: string | null, loginUrl?: string, url?: string }>} the
 *   server's `data`, or `problem`: its code, 'rate_limited', 'network' or 'failed', with what the server adds to it
 */
export async function postToGoogleSignIn(endpoint, data, { buildRequestInit, lang }) {
  try {
    const init = buildRequestInit({ method: 'POST', headers: { 'Accept-Language': lang }, body: JSON.stringify(data) });
    const response = await customerFetch(`${API_CONFIG.BASE_URL}${endpoint}`, init, { purpose: 'guest' });
    const body = await response.json().catch(() => ({}));
    if (response.ok) return { data: body.data };
    console.error(`postToGoogleSignIn: ${endpoint} failed with HTTP ${response.status}`);
    return {
      problem: response.status === 429 ? 'rate_limited' : body.code ?? 'failed',
      email: body.email,
      loginUrl: body.login_url,
      url: body.url,
    };
  } catch {
    console.error(`postToGoogleSignIn: ${endpoint} got no answer`);
    return { problem: 'network' };
  }
}

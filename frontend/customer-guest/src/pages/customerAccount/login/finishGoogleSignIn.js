// The requests of the return page (#390, #391, ADR 0057). The first waits for Google and opens nothing;
// the second opens the account. Neither the code, the state nor a password is ever logged.
import { customerFetch } from '../../../api/customerAuth.js';
import { API_CONFIG } from '../../../config/api.config.js';

const { BASE_URL, ENDPOINTS } = API_CONFIG;

/**
 * @typedef {{ user?: object, problem?: string | null, loginUrl?: string, email?: string }} Outcome `problem` is a
 *   notice of googleCopy.js, 'wrong_portal' with the staff's `loginUrl`, 'not_activated' with the account's `email`,
 *   'password_needed' with it or with null when Google names another one, or null when Google sent nothing
 * @typedef {{ buildRequestInit: Function, lang: 'ar' | 'en' }} Request `lang` also decides the activation email's
 */

/**
 * @param {{ state: string, code: string } | { problem: string } | null} answer from takeGoogleReturn()
 * @param {Request} request
 * @returns {Promise<Outcome>}
 */
export async function finishGoogleSignIn(answer, request) {
  if (!answer) return { problem: null };
  if (answer.problem) return { problem: answer.problem };
  const verified = await post(ENDPOINTS.googleVerify, answer, request);
  return verified.problem ? verified : openWithGoogle({ state: answer.state }, request);
}

/**
 * Again with the account's `password` after 'password_needed': the state then works until its time is over.
 *
 * @param {{ state: string, password?: string }} proof
 * @param {Request} request
 * @returns {Promise<Outcome>}
 */
export async function openWithGoogle(proof, request) {
  const opened = await post(ENDPOINTS.googleLogin, proof, request);
  return opened.data?.user ? { user: opened.data.user } : { problem: 'failed', ...opened };
}

async function post(endpoint, data, { buildRequestInit, lang }) {
  try {
    const init = buildRequestInit({ method: 'POST', headers: { 'Accept-Language': lang }, body: JSON.stringify(data) });
    const response = await customerFetch(`${BASE_URL}${endpoint}`, init, { purpose: 'guest' });
    const body = await response.json().catch(() => ({}));
    if (response.ok) return { data: body.data };
    console.error(`finishGoogleSignIn: ${endpoint} failed with HTTP ${response.status}`);
    return { problem: response.status === 429 ? 'rate_limited' : body.code ?? 'failed', loginUrl: body.login_url, email: body.email };
  } catch {
    console.error(`finishGoogleSignIn: ${endpoint} got no answer`);
    return { problem: 'network' };
  }
}

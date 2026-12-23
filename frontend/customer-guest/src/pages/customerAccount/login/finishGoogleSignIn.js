// The two requests of the return page (#390, ADR 0057). The first waits for Google and opens nothing;
// the second opens the account. Neither the code nor the state is ever logged.
import { customerFetch } from '../../../api/customerAuth.js';
import { API_CONFIG } from '../../../config/api.config.js';

const { BASE_URL, ENDPOINTS } = API_CONFIG;

/**
 * @param {{ state: string, code: string } | { problem: string } | null} answer from takeGoogleReturn()
 * @returns {Promise<{ user?: object, problem?: string | null, loginUrl?: string }>} `problem` is a notice
 *   of googleCopy.js, 'wrong_portal' with the staff's `loginUrl`, or null when Google sent nothing
 */
export async function finishGoogleSignIn(answer, buildRequestInit) {
  if (!answer) return { problem: null };
  if (answer.problem) return { problem: answer.problem };

  const post = async (endpoint, data) => {
    const response = await customerFetch(`${BASE_URL}${endpoint}`, buildRequestInit({ method: 'POST', body: JSON.stringify(data) }), { purpose: 'guest' });
    const body = await response.json().catch(() => ({}));
    if (response.ok) return { data: body.data };
    console.error(`finishGoogleSignIn: ${endpoint} failed with HTTP ${response.status}`);
    return { problem: response.status === 429 ? 'rate_limited' : body.code ?? 'failed', loginUrl: body.login_url };
  };

  try {
    const verified = await post(ENDPOINTS.googleVerify, answer);
    if (verified.problem) return verified;
    const opened = await post(ENDPOINTS.googleLogin, { state: answer.state });
    return opened.data?.user ? { user: opened.data.user } : { problem: 'failed', ...opened };
  } catch {
    console.error('finishGoogleSignIn: a request failed without an answer');
    return { problem: 'network' };
  }
}

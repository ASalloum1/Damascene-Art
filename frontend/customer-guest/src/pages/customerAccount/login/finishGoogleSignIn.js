// The requests of the return page (#390, #391, ADR 0057). The first waits for Google and opens nothing;
// the second opens the account.
import { API_CONFIG } from '../../../config/api.config.js';
import { postToGoogleSignIn } from './googleRequest.js';

const { googleVerify, googleLogin } = API_CONFIG.ENDPOINTS;

/**
 * @typedef {{ user?: object, problem?: string | null, loginUrl?: string, email?: string }} Outcome `problem` is a
 *   notice of googleCopy.js, 'wrong_portal' with the staff's `loginUrl`, 'not_activated' with the account's `email`,
 *   'password_needed' with it or with null when Google names another one, or null when Google sent nothing
 * @typedef {Parameters<typeof postToGoogleSignIn>[2]} Request
 */

/**
 * @param {{ state: string, code: string } | { problem: string } | null} answer from takeGoogleReturn()
 * @param {Request} request
 * @returns {Promise<Outcome>}
 */
export async function finishGoogleSignIn(answer, request) {
  if (!answer) return { problem: null };
  if (answer.problem) return { problem: answer.problem };
  const verified = await postToGoogleSignIn(googleVerify, answer, request);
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
  const opened = await postToGoogleSignIn(googleLogin, proof, request);
  return opened.data?.user ? { user: opened.data.user } : { problem: 'failed', ...opened };
}

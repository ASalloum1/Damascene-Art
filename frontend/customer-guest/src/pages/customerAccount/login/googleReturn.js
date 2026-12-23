// What Google adds to the address of /login/google when it sends the customer back (#390, ADR 0057).
// main.jsx takes it out before the app starts, so the one-time code is never in the address bar while
// the page works, nor in the history, nor in the Referer header of the page's own requests.
const RETURN_PATH = /^\/login\/google\/*$/;
// The page that asked for the sign-in, for the way back: a page of this app with its ID (App.jsx), nothing secret.
const PAGE_BEFORE = 'damascene.google.page-before.v1';

let answer = null;

/** Before leaving for Google: a new document opens on the way back, so the history entry's state is gone by then. */
export function rememberPageBeforeGoogle() {
  try {
    window.sessionStorage.setItem(PAGE_BEFORE, JSON.stringify(window.history.state?.returnTo ?? null));
  } catch {
    // Without storage the customer comes back to the account page.
  }
}

function pageBeforeGoogle() {
  try {
    const page = JSON.parse(window.sessionStorage.getItem(PAGE_BEFORE));
    window.sessionStorage.removeItem(PAGE_BEFORE);
    return page;
  } catch {
    return null;
  }
}

/** Call once, before anything else reads the address or asks the server. */
export function captureGoogleReturn() {
  const { pathname, search } = window.location;
  if (!RETURN_PATH.test(pathname) || !search) return;
  const query = new URLSearchParams(search);
  const [state, code, error] = ['state', 'code', 'error'].map((name) => query.get(name));
  // https://datatracker.ietf.org/doc/html/rfc6749#section-4.1.2.1
  answer = error ? { problem: error === 'access_denied' ? 'cancelled' : 'google_unavailable' }
    : state && code ? { state, code } : null;
  window.history.replaceState({ returnTo: pageBeforeGoogle() }, '', '/login/google');
}

/** Google's answer: `{ state, code }`, `{ problem }`, or null when this visit brought none. It is given once. */
export function takeGoogleReturn() {
  const taken = answer;
  answer = null;
  return taken;
}

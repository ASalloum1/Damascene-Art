// A stand-in for Google's sign-in, so the customer e2e journeys run through the real routes of
// «الدخول عبر Google» (#390, ADR 0057) without a Google account. It keeps to Google's contract
// (https://developers.google.com/identity/openid-connect/openid-connect):
//
//   GET  /o/oauth2/v2/auth  the page where the person picks an account or cancels. A request that
//                           Google would refuse shows «Error 400» instead.
//   POST /token             trades a code for an ID token: once, with the client's secret, the same
//                           return address and the PKCE verifier; otherwise `invalid_grant`.
//   GET  /a/<name>=s<n>-c   a person's picture, n pixels wide and high. The backend asks Google's own
//                           picture host for it, and here this server.
//
// The person's choice is the switch for how Google answers: see ACCOUNTS. The backend reaches it only
// through GOOGLE_TEST_SERVER, which counts in a test environment alone (GoogleClient::address).
import { createHash, randomBytes } from 'node:crypto';
import { createServer } from 'node:http';
import { crc32, deflateSync } from 'node:zlib';

export const GOOGLE_STAND_IN_CLIENT = { id: 'e2e-client.apps.googleusercontent.com', secret: 'e2e-google-secret' };

// Longer than the backend waits for Google (GoogleClient::ANSWER_SECONDS).
const SLOW_MS = 7_000;

// Gmail allows no underscore in an address (https://support.google.com/mail/answer/9211434), so these
// belong to nobody. `hd` marks an address that Google manages for an organisation: with it, or at
// gmail.com, Google vouches for the address.
const ACCOUNTS = [
  { sub: '390000000000000000001', email: 'huda_haddad@gmail.com', given_name: 'هدى', family_name: 'الحداد' },
  { sub: '390000000000000000002', email: 'omar_nasser@gmail.com', given_name: 'Omar', family_name: 'Nasser' },
  // Google does not promise a family name (the ID token's claims, in the page linked at the top).
  { sub: '390000000000000000003', email: 'salma_only@gmail.com', given_name: 'سلمى' },
  // Addresses that already have an account here (backend/database/seeders/UserRoleSeeder.php). Google
  // vouches for the two with `hd`, and not for customer3's.
  { sub: '390000000000000000004', email: 'customer1@example.com', given_name: 'Rama', family_name: 'Khalil', hd: 'example.com' },
  { sub: '390000000000000000005', email: 'manager1@example.com', given_name: 'Sami', family_name: 'Darwish', hd: 'example.com' },
  { sub: '390000000000000000009', email: 'customer3@example.com', given_name: 'Lina', family_name: 'Saad' },
  // Without an account, and Google does not vouch for it, so this one opens an activation link.
  { sub: '390000000000000000010', email: 'rana_haddad@example.com', given_name: 'رنا', family_name: 'الحداد' },
  { sub: '390000000000000000006', email: 'unverified@example.com', given_name: 'Nour', family_name: 'Aziz', email_verified: false },
  { sub: '390000000000000000007', email: 'slow_answer@gmail.com', given_name: 'Slow', family_name: 'Answer', answer: 'slow' },
  { sub: '390000000000000000008', email: 'broken_answer@gmail.com', given_name: 'Broken', family_name: 'Answer', answer: 'broken' },
  // With a picture, at the small size Google gives (#392).
  { sub: '392000000000000000001', email: 'maya_khoury@gmail.com', given_name: 'مايا', family_name: 'الخوري', picture: 'https://lh3.googleusercontent.com/a/maya=s96-c' },
];

const WORDS = {
  ar: { title: 'اختيار حساب', cancel: 'إلغاء' },
  en: { title: 'Choose an account', cancel: 'Cancel' },
};

export async function startGoogleStandIn({ port, returnUrl }) {
  /** @type {Map<string, { account: object, asked: URLSearchParams }>} each one-time code with its question */
  const codes = new Map();

  const server = createServer(async (request, response) => {
    const url = new URL(request.url, `http://127.0.0.1:${port}`);
    if (request.method === 'GET' && url.pathname === '/o/oauth2/v2/auth') {
      const problem = problemWith(url.searchParams, returnUrl);
      response.writeHead(problem ? 400 : 200, { 'content-type': 'text/html; charset=utf-8' })
        .end(problem ? page('en', 'Error 400', `<p>${escapeHtml(problem)}</p>`) : choice(url.searchParams));
      return;
    }
    if (request.method === 'GET' && url.pathname === '/choose') {
      const back = new URL(returnUrl);
      back.searchParams.set('state', url.searchParams.get('state'));
      const account = ACCOUNTS.find(({ sub }) => sub === url.searchParams.get('account'));
      if (account) {
        // Google's own codes hold a slash, as in the example answer of the page linked at the top.
        const code = `4/0A${randomBytes(24).toString('base64url')}`;
        codes.set(code, { account, asked: url.searchParams });
        for (const [name, value] of Object.entries({ code, scope: 'email profile openid', authuser: '0', prompt: 'consent' })) back.searchParams.set(name, value);
      } else {
        back.searchParams.set('error', 'access_denied');
      }
      response.writeHead(302, { location: back.href }).end();
      return;
    }
    const size = request.method === 'GET' && url.pathname.match(/^\/a\/\w+=s(\d+)-c$/)?.[1];
    if (size) {
      response.writeHead(200, { 'content-type': 'image/png' }).end(picture(Number(size)));
      return;
    }

    response.setHeader('content-type', 'application/json');
    if (request.method !== 'POST' || url.pathname !== '/token') {
      response.writeHead(404).end(JSON.stringify({ error: 'not_found' }));
      return;
    }
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    const sent = new URLSearchParams(Buffer.concat(chunks).toString('utf8'));
    if (sent.get('client_id') !== GOOGLE_STAND_IN_CLIENT.id || sent.get('client_secret') !== GOOGLE_STAND_IN_CLIENT.secret) {
      response.writeHead(401).end(JSON.stringify({ error: 'invalid_client' }));
      return;
    }
    const issued = codes.get(sent.get('code'));
    codes.delete(sent.get('code'));
    const challenge = createHash('sha256').update(sent.get('code_verifier') ?? '').digest('base64url');
    if (!issued || sent.get('grant_type') !== 'authorization_code' || sent.get('redirect_uri') !== returnUrl
      || challenge !== issued.asked.get('code_challenge')) {
      response.writeHead(400).end(JSON.stringify({ error: 'invalid_grant' }));
      return;
    }
    const { answer, ...person } = issued.account;
    if (answer === 'broken') {
      response.writeHead(500).end(JSON.stringify({ error: 'internal_failure' }));
      return;
    }
    if (answer === 'slow') await new Promise((resolve) => { setTimeout(resolve, SLOW_MS); });
    response.writeHead(200).end(JSON.stringify({
      access_token: 'e2e-access-token', expires_in: 3599, scope: 'openid email profile', token_type: 'Bearer',
      id_token: idToken({ email_verified: true, ...person }, issued.asked.get('nonce')),
    }));
  });

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', resolve);
  });
  return {
    url: `http://127.0.0.1:${port}`,
    close: () => new Promise((resolve) => { server.close(resolve); server.closeAllConnections(); }),
  };
}

/** Why Google would refuse this question, or null. */
function problemWith(asked, returnUrl) {
  const wrong = Object.entries({
    client_id: GOOGLE_STAND_IN_CLIENT.id, redirect_uri: returnUrl, response_type: 'code', scope: 'openid email profile', code_challenge_method: 'S256',
  }).find(([name, expected]) => asked.get(name) !== expected);
  if (wrong) return `${wrong[0]} is ${asked.get(wrong[0]) ?? 'missing'}, not ${wrong[1]}`;
  const missing = ['state', 'nonce', 'code_challenge'].find((name) => !asked.get(name));
  return missing ? `${missing} is missing` : null;
}

/** Google shows its account chooser only when it is asked to; signed in there once, it would go straight back. */
function choice(asked) {
  const language = asked.get('hl') === 'ar' ? 'ar' : 'en';
  const link = (account) => `/choose?${new URLSearchParams({ ...Object.fromEntries(asked), account })}`;
  const accounts = asked.get('prompt') === 'select_account' ? ACCOUNTS : ACCOUNTS.slice(0, 1);
  return page(language, WORDS[language].title, `<ul>${accounts.map(({ sub, email, given_name: given, family_name: family }) => (
    `<li><a href="${escapeHtml(link(sub))}">${escapeHtml([given, family].filter(Boolean).join(' '))} <bdi>${email}</bdi></a></li>`)).join('')}</ul>
    <p><a href="${escapeHtml(link('none'))}">${WORDS[language].cancel}</a></p>`);
}

function page(language, title, body) {
  return `<!doctype html><html lang="${language}" dir="${language === 'ar' ? 'rtl' : 'ltr'}"><meta charset="utf-8"><title>${title}</title>
    <main><h1>${title}</h1>${body}</main></html>`;
}

/** Unsigned: the backend takes it straight from this server and checks what it says, as ADR 0057 explains. */
function idToken(person, nonce) {
  const now = Math.floor(Date.now() / 1000);
  const claims = { iss: 'https://accounts.google.com', aud: GOOGLE_STAND_IN_CLIENT.id, azp: GOOGLE_STAND_IN_CLIENT.id, iat: now, exp: now + 3600, nonce, ...person };
  return [{ alg: 'RS256', typ: 'JWT' }, claims, 'stand-in'].map((part) => Buffer.from(typeof part === 'string' ? part : JSON.stringify(part)).toString('base64url')).join('.');
}

/** A plain square as a PNG file. */
function picture(size) {
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const ends = Buffer.alloc(8);
    ends.writeUInt32BE(data.length, 0);
    ends.writeUInt32BE(crc32(body), 4);
    return Buffer.concat([ends.subarray(0, 4), body, ends.subarray(4)]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header.set([8, 2], 8); // 8 bits for each of red, green and blue
  const row = Buffer.concat([Buffer.from([0]), Buffer.alloc(size * 3, Buffer.from([0x3b, 0x7a, 0x8c]))]);
  return Buffer.concat([
    Buffer.from('\x89PNG\r\n\x1a\n', 'latin1'),
    chunk('IHDR', header), chunk('IDAT', deflateSync(Buffer.concat(Array(size).fill(row)))), chunk('IEND', Buffer.alloc(0)),
  ]);
}

function escapeHtml(text) {
  return String(text).replace(/[&<>"]/g, (character) => `&#${character.charCodeAt(0)};`);
}

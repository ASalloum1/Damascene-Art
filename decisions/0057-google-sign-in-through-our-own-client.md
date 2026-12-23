# 0057. Customers sign in with Google through a small client of our own

- **Status:** Accepted
- **Date:** 2026-12-23
- **Decided by:** the owner, in spec [#389](https://github.com/ASalloum1/Damascene-Art/issues/389). What the spec leaves open was chosen in [#390](https://github.com/ASalloum1/Damascene-Art/issues/390) (the button, a new customer), [#391](https://github.com/ASalloum1/Damascene-Art/issues/391) (an email that has an account, or that Google does not vouch for) and [#392](https://github.com/ASalloum1/Damascene-Art/issues/392) (the picture, the first password).

## Context

A customer types a name, a phone, an address and a password, then waits for an email, before the first order ([ADR 0055](0055-account-activation-by-email.md)). Google can prove the email and give the name in one press. Staff keep the password form.

Two facts shape the solution. A customer request is one transaction, and SQLite has one writer ([ADR 0054](0054-store-emails-through-gmail.md)), so a request that waits for Google must not be such a request. And the customer app is a page that talks to an API with its own cookies ([ADR 0014](0014-scoped-browser-sessions.md)), not pages rendered by Laravel.

The times and sizes below are constants in `GoogleSignInAttempt` and `GoogleClient`.

## Decision

### The way there and back

1. The button calls `POST /customers/google/start`, which answers with the address of Google's account chooser. The whole page goes there.
2. Google sends the browser back to `/login/google`, a page of the customer app, with a one-time code and our `state`.
3. That page calls `POST /customers/google/verify`. It trades the code at Google and keeps what Google proved for a few minutes. It opens no session.
4. The page calls `POST /customers/google/login`, which opens the session with what was kept.

**Steps 3 and 4 are two requests** because they need opposite things. `verify` waits for Google, so it runs outside the request's transaction and commits its two short writes itself, before and after the wait. `login` writes to several tables, so it is one transaction that takes the write lock first, like sign-in with a password. `PortalSqliteConcurrencyTest` proves with parallel processes that another customer's change goes through while Google keeps `verify` waiting.

**`google_sign_in_attempts`** holds one row for each press: hashes of the state and of the browser's cookie, the nonce, the PKCE verifier and the proven identity (both encrypted), «تذكرني», and the time it ends. `login` deletes the row that it uses, unless the account wants its password first. Every press deletes the rows whose time is over, so the last ones stay until the next press. Google's tokens are never stored: we ask Google nothing after the sign-in.

### What proves that the answer is ours

- **The same browser, once, for a short time.** `start` gives the browser a random cookie (`HttpOnly`, `SameSite=Lax`, only for `/api/customers/google`), and the attempt keeps its hash. An answer counts only with the state of an attempt that this browser began a few minutes ago, and only the first time. A link with somebody else's answer therefore cannot sign a visitor in to that person's account.
- **PKCE and the client's secret.** A code that leaks is worth nothing without our secret, the verifier in the database and the cookie in the customer's browser.
- **The ID token's content:** the issuer is Google, the audience is our client ID, it has not expired, and the nonce is the one of this attempt. Anything else counts as no answer from Google. An email that Google has not verified is refused, and the page says why.
- **Not the token's signature.** We get the token from Google itself, over TLS, in answer to our secret. [Google says](https://developers.google.com/identity/openid-connect/openid-connect#obtainuserinfo) that such a token needs no signature check. A token that ever reaches us through the browser would need it.

### Which account opens

- **Google's `sub` is the link** (`users.google_id`), never the email. The customer can change the email here or at Google and still open the same account.
- **Google vouches for an address** that ends in `@gmail.com`, or that has `hd` (an organisation that Google hosts). This is [Google's own rule](https://developers.google.com/identity/gsi/web/guides/verify-google-id-token). For any other address "verified" says only that the person could read it once, when the Google account was made; it can belong to somebody else today.
- **The first time, somebody has to prove the address:** Google by vouching for it, or else the customer, once, with the account's password or the activation email. After that Google opens the account alone, until [somebody takes it back](#when-the-account-is-taken-back).

  | The account here | Google vouches for the address | Google does not |
  | --- | --- | --- |
  | linked to this Google account, and active | It opens, whatever its address is by now. | The same. |
  | the same, after it was taken back | It opens if it has that address. Otherwise its password, once. | Its password, once. |
  | none has the address | A new account, active at once. No email goes out. | A new account that waits. The activation email goes out, and the page says to open it. |
  | waits for activation | It becomes active and opens. | It keeps waiting, with a new activation email. |
  | active, not linked | It opens and is linked. Its password keeps working. | Its password, once. Then it is linked. |
  | active, linked to another Google account | Its password, once. Then the link moves. | The same. |
  | staff, or disabled | The reason, and nothing changes. | The reason after the password, and nothing changes. |

- **A new account** gets the name and email, and [no password](0055-account-activation-by-email.md#an-account-without-a-password), phone or address. The order form asks for the phone and the address. An account at Google without a family name leaves that field empty.
- **A waiting account keeps its name, phone and address,** and loses what a stranger may have set up before: its password, its activation and password links, and another Google account that waited with it. A second press before the emailed link is opened leads back to the page that says to open it. It sends another email only when that link is over. The limits on these emails are the ones of sign-up, and past them the page stays the same.
- **The link moves only after the password,** also when Google vouches: an organisation gives an address to its next employee.
- **The rules of who may come in are the ones of the password form.** Both ways in end in `OpensPortalSessions`.
- **The reason for a refusal is told only to the owner:** when the account is linked to this Google account (also after it was taken back, because a customer without a password could not learn it otherwise), when Google vouches for the address, or after the right password. Anybody else gets the same password page as for every account, so nobody can ask Google sign-in who has a staff or a disabled account.
- **Somebody already signed in** keeps the session when the answer is for the same account, and is told to sign out first when it is for another.

### The password step

`login` answers `409 password_needed`, and the page sends the same `state` again with the password ([API](../docs/api.md#sign-in-with-google)).

- **It works for some minutes from Google's answer.** A wrong password adds no time, so the customer corrects it without going to Google again, and the step still ends soon.
- **The rules of a sign-in with a password hold:** one limit for the attempts here and in the form together, and one hash whatever the account is.
- **The page keeps the `state` in memory only.** A reload leads to the sign-in page, where the customer presses the button again.

### When the account is taken back

A stranger can have their own Google account linked to somebody's account here. They sat at an open session, gave the account their own Gmail address, confirmed it and pressed the button. Or their old Google account still names an address, and the person who has it today opened the activation email.

They may not stay once the account is taken back. `users.google_asks_password` therefore becomes true when all sessions of the account end (a new password, whoever sets it, a disabled account, another role: `RevokeUserCredentials`), and when an Admin gives the account another address. While it is true, Google opens the account only when it vouches for the address that the account has today. Otherwise the page asks for the password once, and the right one makes it false.

- **Google's word does not make it false,** and it becomes true also for an account without a link: the password may be changed before the address is put back, and until then Google vouches for the stranger's.
- **An account that nobody has activated** had no session to end. Its link goes for good when somebody signs up with a password, when a password comes from the inbox or an Admin, and when an Admin gives it another address.
- **The page names no address** when the account has another one than Google, and `email` in the answer is `null`. The stranger would learn the new address there.

**The price:** after such a change, a customer whose address here is not one that Google vouches for types the password once. Without a password, «نسيت كلمة المرور؟» gives one first. The link stays, so that nobody gets a second account, and the Google account of whoever was locked out leads to this page until the customer links their own.

### The return address

It comes from `Storefront::url('login/google')`, never from the request, and Google accepts only the addresses registered for our client. A site opened at another address, such as `127.0.0.1` instead of `localhost`, would come back without its cookie. `start` therefore answers `409 wrong_address`, and the page links to the right address before anybody goes to Google. `npm run doctor` warns when the setting and the site's address differ.

### The code in the address

Google puts the code in the query of `/login/google`. On 2026-12-23 it did so also when asked for `response_mode=fragment`, which browsers do not send to servers. So:

- `main.jsx` takes the answer out of the address and the history before anything else runs.
- Our logs never hold the code, the state or a token; tests read the log to prove it.
- **For the production server:** leave the query of `/login/google` out of the web server's access log, and out of the `Referer` it logs. The first request for the page and the `Referer` of its first files carry the code. The development gateway writes no address to its log. Vite 8.0 writes one only when it runs with `DEBUG`, or for a request that it passes on to another server and that fails (`middlewares/time.ts` and `middlewares/proxy.ts` in its source), and this page is not passed on.

The page that the customer wanted waits in `sessionStorage` while they are at Google. It is a page name with its ID, not a credential (ADR 0014).

### Settings

- `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` turn Google sign-in on. With one of them missing, the pages show no button and the requests above answer `404`.
- `GOOGLE_TEST_SERVER` sends the requests to a stand-in instead of Google. It counts only when `APP_ENV` is `testing` or `e2e`, and only for an address on `127.0.0.1`. So no production setting can lead our secret or a customer to another server.

### The project at Google

The [backend README](../backend/README.md#sign-in-with-google) has the steps. The choices come from Google's help pages of 2026-12-23.

- **External, and always in the status Testing.** Testing normally admits only listed test users, at most 100, and warns them. [Google exempts](https://support.google.com/cloud/answer/15549945#publishing-status-testing) an app that asks only for the name, the email and the profile: every Google account can sign in, with no list and no warning. Publishing would add nothing for the customer, and Google would then show the store's name only [after a verification](https://support.google.com/cloud/answer/15549049) that needs a domain of our own.
- **No other scope.** One more would end that exemption, and Google would refuse everybody who is not on the list.
- **Never Personal.** Google offers it as the quick way to a client, but [only the account that created the project](https://support.google.com/cloud/answer/15549945#user-type-personal) can sign in, and it cannot become External later. **Internal** admits only the members of an organisation.
- **Customers read "Damascene Art" on Google's page,** in Arabic and in English (read there on 2026-12-23, before choosing an account). The help pages left it open: one says that a project in Testing needs no verification for its name, and also that only a verified app shows it.

### The picture

- **It is copied once: the first time Google opens the account.** `users.google_opened_at` keeps that moment, also when Google sent no picture, the account already had a photo, or the download failed. A photo that the customer deletes or changes therefore never comes back.
- **The open page asks for it.** `login` only notes the address of the picture (`users.google_picture`), so nobody waits for it. A second later the page calls `POST /customers/profile/photo/google`, and the photo appears without a reload. That request runs outside a transaction, like `verify`, and clears the address before it waits for Google, so there is one try. A photo that the customer uploads meanwhile wins.
- **Only a picture from Google is fetched:** from `https://lh3.googleusercontent.com/`, without redirects, in a few seconds, and no larger than an uploaded photo may be. The file then passes the rule of an uploaded photo, which looks at its content, and is stored and deleted like one (`ProfilePhotoService`).
- **A failure stays silent.** The initials remain, and the log line names neither the person nor the address.
- **The host and the size are no promise of Google.** Its documentation says that the ID token can hold a `picture` address and can lack it ([OpenID Connect](https://developers.google.com/identity/openid-connect/openid-connect#an-id-tokens-payload)). The host comes from the example in [Google's JavaScript reference](https://developers.google.com/identity/gsi/web/reference/js-reference#CredentialResponse). On 2026-12-23 Google's public default picture answered `=s96-c`, `=s256-c` and `=s1024-c` with exactly those sizes. So an address that ends in `=s<number>-c` is asked for at the size that «حسابي» needs, any other address on that host is used as it is, and one on another host is skipped, `lh4` to `lh6` too.

## What this does not hide

- **The password page says that the address has an account here,** and nothing about its kind. Sign-up and «نسيت كلمة المرور؟» say so only in the inbox. The page says it only to somebody whose Google account proved the address at some time.
- **A stranger with an old Google account can still be first.** When they press the button and the owner of the inbox opens the activation email, the account opens for the stranger's Google account, with the name, phone and address that the owner may have typed at an earlier sign-up. That lasts until the owner sets a password through «نسيت كلمة المرور؟», which they need to get in at all. The picture of that Google account stays until the owner deletes or changes it, as a name does that a stranger typed (ADR 0055). Closing this fully needs a code from the email typed where the button was pressed, or a question on the activation page. The spec chose the activation email as it is.
- **A customer who only puts their address back leaves the intruder's link.** The spec wants Google to go on opening an account whose customer changed the address, and the site cannot tell the two apart. No page shows a link either. A new password ends it, as it ends the intruder's sessions, which another address alone does not ([ADR 0055](0055-account-activation-by-email.md)).

## Rejected

- **Laravel Socialite** (read at 5.33). Google's addresses are fixed inside its provider, so a test would need its own version of the class, and would then not test the one that customers use. It keeps one state in the session, so a second tab breaks the first. It sends no nonce, and calls Google twice. What is left for us to use is less than `GoogleClient`.
- **Google's own button or One Tap:** both load Google's script on our pages, and One Tap was left out by the spec.
- **A popup:** a browser can block it, and the spec chose the whole page.
- **One request on the way back:** it would hold SQLite's only writer while Google answers.
- **Linking on Google's word for every verified address:** it would hand an account to whoever had the address before.
- **Saying at once that an account is disabled or belongs to staff,** when Google does not vouch: anybody with an old Google account could ask.
- **A table for links that wait:** the waiting account says it already.
- **Fetching the picture in `verify`:** each first sign-in would wait for it (0.8 to 1.7 seconds on the development laptop), also for people whose account then does not open. **In the queue,** the page would have to ask again and again to show it without a reload.
- **Showing the picture from Google's address:** each visit would call Google from the customer's browser, and the photo would change or vanish without the customer.
- **Linking by email:** an address changes hands, and [Google says](https://developers.google.com/identity/openid-connect/openid-connect#obtainuserinfo) not to use it as the identifier.
- **Keeping the attempt in the visitor's session:** `verify` would have to write the session outside the transaction that owns it.

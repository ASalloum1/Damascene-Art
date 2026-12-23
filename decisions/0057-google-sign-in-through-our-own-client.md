# 0057. Customers sign in with Google through a small client of our own

- **Status:** Accepted
- **Date:** 2026-12-23
- **Decided by:** the owner, in spec [#389](https://github.com/ASalloum1/Damascene-Art/issues/389). [#390](https://github.com/ASalloum1/Damascene-Art/issues/390) builds the button and the new customer, and [#391](https://github.com/ASalloum1/Damascene-Art/issues/391) the email that already has an account or that Google does not vouch for. The choices below that the spec leaves open come from there. [#392](https://github.com/ASalloum1/Damascene-Art/issues/392) adds the picture and the first password.

## Context

A customer types a name, a phone, an address and a password, then waits for an email, before the first order ([ADR 0055](0055-account-activation-by-email.md)). Google can prove the email and give the name in one press. Staff keep the password form.

Two facts shape the solution. SQLite has one writer, and `BootstrapPortalSession` runs a customer request as one transaction ([ADR 0054](0054-store-emails-through-gmail.md)), so a request that waits for Google must not be such a request. And the customer app is a page that talks to an API with its own cookies ([ADR 0014](0014-scoped-browser-sessions.md)), not pages rendered by Laravel.

## Decision

### The way there and back

1. The button calls `POST /customers/google/start`, which answers with the address of Google's account chooser. The whole page goes there.
2. Google sends the browser back to `/login/google`, a page of the customer app, with a one-time code and our `state`.
3. That page calls `POST /customers/google/verify`. It trades the code at Google and keeps what Google proved, for five minutes. It opens no session.
4. The page calls `POST /customers/google/login`, which opens the session with what was kept.

**Steps 3 and 4 are two requests** because they need opposite things. `verify` waits for Google, up to five seconds, so it runs outside the request's transaction and commits its two short writes itself, before and after the wait. `login` reads the session and writes to several tables, so it is one transaction that takes the write lock first, like sign-in with a password. `start` takes the lock first as well. `PortalSqliteConcurrencyTest` proves with parallel processes that another customer's change goes through while Google keeps `verify` waiting.

**`google_sign_in_attempts`** holds one row for each press: hashes of the state and of the browser's cookie, the nonce, the PKCE verifier and the proven identity (both encrypted), «تذكرني», and the time it ends. `login` deletes the row that it uses, unless the account wants its password first (below), and every press deletes the rows whose time is over. Google's tokens are never stored: we ask Google nothing after the sign-in.

### What proves that the answer is ours

- **The same browser, once, for a short time.** `start` gives the browser a random cookie (`HttpOnly`, `SameSite=Lax`, only for `/api/customers/google`), and the attempt keeps its hash. An answer counts only with the state of an attempt that this browser began in the last ten minutes, and only the first time. A link with somebody else's answer therefore cannot sign a visitor in to that person's account.
- **PKCE and the client's secret.** A code that leaks is worth nothing without our secret, the verifier in the database and the cookie in the customer's browser.
- **The ID token's content:** the issuer is Google, the audience is our client ID, it has not expired, the nonce is the one of this attempt, and the email is verified (Google can send that as text). Any other content counts as no answer from Google.
- **Not the token's signature.** We get the token from Google itself, over TLS, in answer to our secret. [Google says](https://developers.google.com/identity/openid-connect/openid-connect#obtainuserinfo) that such a token needs no signature check. Checking it would mean fetching and caching Google's keys, a second reason to fail. A token that ever reaches us through the browser would need it.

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

- **A new account** gets the name and email, and no password, phone or address. The order form asks for the phone and the address. A name longer than our fields is cut, and an account at Google without a family name leaves that field empty.
- **A waiting account keeps its name, phone and address,** and loses what a stranger may have set up before: its password, its activation and password links, and another Google account that waited with it. A second press before the emailed link is opened leads back to the page that says to open it. It sends another email only when that link is over. The limits on these emails are the ones of sign-up ([ADR 0055](0055-account-activation-by-email.md)), and past them the page stays the same.
- **The link moves only after the password,** also when Google vouches. An organisation gives an address to its next employee, and Google then vouches for that person too.
- **The rules of who may come in are the ones of the password form.** Both ways in end in `OpensPortalSessions`, which refuses staff, disabled and waiting accounts, sets how long the session lasts, and opens it. Without «تذكرني», which the register page does not have, it is the usual session.
- **The reason for a refusal is told only to the owner:** when the account is linked to this Google account (also after it was taken back, because a customer without a password could not learn it otherwise), when Google vouches for the address, or after the right password. The staff message leads to the staff sign-in page. Anybody else gets the same password page as for every account, so Google does not become a way to ask who has a staff or a disabled account.
- **Somebody already signed in** keeps the session when the answer is for the same account, and is told to sign out first when it is for another.

### The password step

`login` answers `409 password_needed`, and the page sends the same `state` again with the password.

- **The attempt goes back for it,** for ten minutes from Google's answer. A wrong password leaves it there and adds no time, so the customer corrects the password without going to Google again, and the step still ends soon. It works only in the browser that pressed the button, as before.
- **The rules of a sign-in with a password hold:** one limit for the attempts here and in the form together, and one hash whatever the account is. A wrong password changes nothing.
- **The page keeps the `state` in memory only.** A reload leads to the sign-in page, where the customer presses the button again.
- **An account without a password** gets the same page. «نسيت كلمة المرور؟» there gives it one.

### When the account is taken back

Two kinds of people can have their own Google account linked to somebody else's account here:

- Somebody at an open session gave the account their own email, confirmed it in their own inbox, and pressed the button. Google vouches for that address, so nothing asked them for a password.
- Somebody whose old Google account still names an address pressed the button, and the person who has the address today opened the activation email.

Neither may stay once the account is taken back. `users.google_asks_password` therefore becomes true

- when all sessions of the account end: a new password, whoever sets it and however, a disabled account, another role (`RevokeUserCredentials`);
- when an Admin gives the account another address.

While it is true, Google opens the account only when it vouches for the address that the account has today. Otherwise the page asks for the password once, and the right one makes it false.

- **Google's word does not make it false,** and it becomes true also for an account without a link. The password may be changed before the address is put back, and until then Google vouches for the intruder's address.
- **An account that nobody has activated** had no session to end. Its link goes for good when somebody signs up with a password, when a password comes from the inbox or an Admin, and when an Admin gives it another address.
- **The page names no address** when the account has another one than Google, and `email` in the answer is `null`. An intruder would learn the new address there.

**The price:** after such a change, a customer whose address here is not one that Google vouches for types the password once. Without a password, «نسيت كلمة المرور؟» gives one first. The link stays, so that nobody gets a second account, and the Google account of whoever was locked out leads to this page until the customer links their own.

### The return address

It comes from `Storefront::url('login/google')`, never from the request, and Google accepts only the addresses registered for our client. A site opened at another address, such as `127.0.0.1` instead of `localhost`, would come back without its cookie. `start` therefore compares the page's origin with the setting and answers `409 wrong_address`, and the page shows a link to the right address before anybody goes to Google. `npm run dev` and the README name the same address as the setting, and `npm run doctor` warns when they differ.

### The code in the address

Google puts the code in the query of `/login/google`. Its discovery document also lists `response_mode=fragment`, which browsers do not send to servers. On 2026-12-23 its sign-in page still answered in the query when asked for the fragment, so the app relies on the query:

- `main.jsx` takes the answer out of the address before anything else runs, so it stays neither in the address bar nor in the history.
- Our code and Laravel's logs never write the code, the state or a token; tests read the log to prove it.
- **For the production server:** leave the query of `/login/google` out of the web server's access log, and out of the `Referer` it logs. The first request for the page carries the code, and so does the `Referer` of the page's first files. The development gateway and Vite log no addresses.

The page that the customer wanted waits in `sessionStorage` while they are at Google. It is a page name with its ID, not a credential (ADR 0014).

### Settings

- `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` turn Google sign-in on. With one of them missing, `GET /customers/sign-in-options` says so, the pages show no button, and the three requests above answer `404`. The rest of the site works as before.
- `GOOGLE_TEST_SERVER` sends the requests to a stand-in instead of Google. It counts only when `APP_ENV` is `testing` or `e2e`, and only for an address on `127.0.0.1`. In any other environment it is ignored, so no production setting can lead our secret or a customer to another server.

### The project at Google

The [backend README](../backend/README.md#sign-in-with-google) has the steps. The choices come from Google's help pages as they were on 2026-12-23.

- **External, and always in the status Testing.** Testing normally admits only listed test users, at most 100, and warns them. [Google exempts](https://support.google.com/cloud/answer/15549945#publishing-status-testing) an app that asks only for the name, the email and the profile: every Google account can sign in, with no list and no warning. Publishing would add nothing for the customer, and Google would then show the store's name only [after a verification](https://support.google.com/cloud/answer/15549049) that needs a domain of our own.
- **No other scope.** One more would end that exemption, and Google would refuse everybody who is not on the list.
- **Never Personal.** Google offers it as the quick way to a client, but [only the account that created the project](https://support.google.com/cloud/answer/15549945#user-type-personal) can sign in, and it cannot become External later. **Internal** admits only the members of an organisation.
- **Not settled by the help pages:** which name customers read on Google's page. The page on branding says that a project in Testing needs no verification for it, and also that only a verified app shows its name. The first real sign-in will tell.

### An account without a password

`users.password` can be empty. Sign-in with a password then gives the general error after one hash, as for an unknown address, so neither the answer nor its time tells how the account was made. «نسيت كلمة المرور؟» gives the account a password.

The account page offers the same. A signed-in customer's own data says `has_password`, and nothing more about it. While it is false, «إنشاء كلمة مرور» stands where the change form stands, and sends the link of «نسيت كلمة المرور؟» to the account's email. From there on everything is as in [ADR 0055](0055-account-activation-by-email.md): the sessions end, the customer signs in with the new password, Google still opens the account (after that password once, when it does not vouch for the address), and the page shows the change form.

**The page has a request of its own** (`POST /customers/profile/password-link`) instead of calling the public one with its own address:

- It names no address, so nobody who is signed in can send the link anywhere else.
- It can be honest about the limit. The public request answers `202` even when it sends nothing, so that it tells nothing about an address. "Open your email" would then be false. Here the reader owns the inbox, so past the limit the answer is `429` and the page says to try again in an hour.

Both requests count together, per IP and per address, and make the same link with the same lifetime. The new one takes the write lock first ([ADR 0054](0054-store-emails-through-gmail.md)).

### The picture

- **It is copied once: the first time Google opens the account.** `users.google_opened_at` keeps that moment, also when Google sent no picture, the account already had a photo, or the download failed. A photo that the customer deletes or changes therefore never comes back, and an existing one stays.
- **The open page asks for it.** `login` only notes the address of the picture (`users.google_picture`), so nobody waits for it. The customer's data then says `google_picture_waiting`, and a second later the page calls `POST /customers/profile/photo/google`. The photo appears in the header and on «حسابي» without a reload. That request runs outside a transaction, like `verify`, and clears the address before it waits for Google, so there is one try. A photo that the customer uploads meanwhile wins.
- **Only a picture from Google is fetched:** `https://lh3.googleusercontent.com/`, no redirects, 2 seconds to connect and 3 in all, and no more than an uploaded photo may weigh. The file then passes the rule of an uploaded photo, which looks at its content, and is stored and deleted like one (`ProfilePhotoService`). libcurl before 8.4 stops a file that is too large only when the server announces its size; the time limit and the photo rule still hold there.
- **A failure stays silent.** The initials remain, the customer reads no message, and the log line names neither the person nor the address.
- **256 pixels,** because «حسابي» shows it at 64 and a phone's screen can need three times that. What Google documents is that the ID token can hold a `picture` address and can lack it ([OpenID Connect](https://developers.google.com/identity/openid-connect/openid-connect#an-id-tokens-payload)). Neither the host nor the size in the address is a documented promise: the host comes from the example in [Google's JavaScript reference](https://developers.google.com/identity/gsi/web/reference/js-reference#CredentialResponse). On 2026-12-23 Google's public default picture answered `=s96-c`, `=s256-c` and `=s1024-c` with exactly those sizes. So an address that ends in `=s<number>-c` is asked for at 256, any other address on that host is used as it is, and one on another host is skipped. That includes `lh4` to `lh6`, which answered too, because the examples of Google that we read name only `lh3`.

## What this does not hide

- **The password page says that the address has an account here.** Sign-up and «نسيت كلمة المرور؟» say so only in the inbox. The page says it to somebody whose Google account proved the address at some time, one address for each press, and it says nothing about the kind of account.
- **A stranger with an old Google account can still be first.** When they press the button and the owner of the inbox opens the activation email, the account opens for the stranger's Google account, with the name, phone and address that the owner may have typed at an earlier sign-up. That lasts until the owner sets a password through «نسيت كلمة المرور؟», which they need to get in at all: it ends the stranger's sessions, and Google then asks the stranger for that password. The picture that came with that Google account stays until the owner deletes or changes it, as a name does that a stranger typed (ADR 0055). The email says to ignore it when the reader did not sign up. Closing this fully needs a code from the email typed where the button was pressed, or a question on the activation page. The spec chose the activation email as it is.
- **A customer who only puts their address back leaves the intruder's link.** The spec wants Google to go on opening an account whose customer changed the address, and the site cannot tell the two apart. No page shows a link either. A new password ends it, as it ends the intruder's sessions, which another address alone does not ([ADR 0055](0055-account-activation-by-email.md)).

## Rejected

- **Laravel Socialite** (read at 5.33). Google's addresses are fixed inside its provider, so a test would need its own version of the class, and would then not test the one that customers use. It keeps one state and one verifier in the session, so a second tab breaks the first. It sends no nonce, uses PKCE only when asked, and calls Google twice, for the token and then for the profile. What is left for us to use is less than `GoogleClient`, about 150 lines.
- **Google's own button or One Tap:** both load Google's script on our pages, and One Tap was left out by the spec.
- **A popup:** a browser can block it, and its window would need another way to report back. The spec chose the whole page.
- **One request on the way back:** it would hold SQLite's only writer while Google answers.
- **Linking on Google's word for every verified address:** it would hand an account to whoever had the address before.
- **Saying at once that an account is disabled or belongs to staff,** when Google does not vouch: anybody with an old Google account could ask.
- **A request of its own for the password:** it would need the same limit, the same lock and the same cookie as `login`, kept equal by hand.
- **A table for links that wait:** the waiting account says it already. A row that refers to it would also stop it from giving its address up to somebody who proves it (ADR 0055).
- **Fetching the picture in `verify`:** each first sign-in would wait for it, 0.8 to 1.7 seconds in a measurement on the development laptop, also for people whose account then does not open.
- **Fetching it in the queue:** the page would have to ask again and again, or listen for an event, to show it without a reload.
- **Showing the picture from Google's address:** each visit would call Google from the customer's browser, and the photo would change or vanish without the customer.
- **Linking by email:** an address changes hands, and [Google says](https://developers.google.com/identity/openid-connect/openid-connect#obtainuserinfo) not to use it as the identifier.
- **Keeping the attempt in the visitor's session:** `verify` would have to write the session outside the transaction that owns it.

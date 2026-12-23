# 0055. A customer account opens from an emailed link, and sign-up answers the same for every address

On 2026-12-22 the owner chose stores' usual practice for customer accounts (spec [#379](https://github.com/ASalloum1/Damascene-Art/issues/379)): prove the address by email before the account opens, and never tell a visitor who has an account. [#383](https://github.com/ASalloum1/Damascene-Art/issues/383) builds it on the emails of [ADR 0054](0054-store-emails-through-gmail.md). It ends the sign-up exception in [ADR 0034](0034-error-display-toast-field-card.md): there is no "already registered" error any more.

## Decision

- **One answer at sign-up.** `POST /customers/register` answers `202` with the same message for every well-formed address. Only the email differs, and only the owner of the address reads it:

  | The address belongs to | What happens |
  | --- | --- |
  | nobody | A new account waiting for activation, and an email with a link. |
  | an account waiting for activation | The new details and password replace the earlier ones, the earlier link and a Google account linked before stop working, and a new link is sent. |
  | an active customer | Nothing changes. An email says "you have an account" and leads to sign-in. |
  | staff, or a disabled account | Nothing changes and no email goes out. |

- **No delivery address** (owner, 2026-12-23). A customer adds addresses on the account page or while ordering, so the group «عنوان التوصيل» of the approved sign-up design ([#250](https://github.com/ASalloum1/Damascene-Art/issues/250), variant B) is gone. The server ignores an address that a page opened earlier still sends. Addresses saved before stay, but an account that still waits loses it with its other old details when somebody signs up again.
- **The same time as well.** Every address costs one password hash and one queued email. An address that must get no email still queues one: its token belongs to no link, so the email is dropped when its turn comes. Sign-in does one hash for an unknown address too.
- **These emails are saved inside the transaction,** also "you have an account", which changes nothing and could wait for the commit under ADR 0054. If one kind of address skipped the transaction's write, a busy SQLite database would refuse only the others, and the errors would tell them apart.
- **The link** carries a random token, works once, for 24 hours, and a new link replaces the earlier one. Only the token's SHA-256 hash is stored (`one_time_links`). A slow password hash would add nothing: nobody can guess 64 random characters.
- **The token sits after `#`** (`/activate#<token>`), a part browsers send neither to servers nor in the Referer header. Opening the link therefore changes nothing. The page sends the token itself, so a mail scanner that only loads addresses does not use it up.
- **After activation the customer signs in.** The link opens no session: whoever holds the email does not get in without the password.
- **Sign-in names the reason only after the correct password:** `403 not_activated`, no session, and a button for a new link. A wrong password gets the general `401`.
- **Limits.** One address gets only a few emails an hour from sign-up, and as many from asking for a link. Past that nothing is sent and the answer stays the same. Each device has its own limit, which answers `429`. The numbers are in `backend/config/auth.php`.
- **A new email waits for the same kind of link** ([#385](https://github.com/ASalloum1/Damascene-Art/issues/385)). See below.
- **`users.activated_at`** holds the moment of activation. Only customer sign-up leaves it empty, with the form or with a Google account whose address Google does not vouch for. `User` fills it for every other new account (staff, customers an Admin creates, seeders), so a new way to create accounts cannot lock anyone out by forgetting it. The migration marked every existing account as active.

## A forgotten password

[#384](https://github.com/ASalloum1/Damascene-Art/issues/384) adds the link that lets a customer choose a new password, under the same rules: one answer, one hash and one queued email for every address, a token after `#`, and no session at the end. What is particular to it:

- **Who gets the email:** every customer whose account is not disabled, activated or not. The link reached the inbox, so saving the new password also activates a waiting account.
- **Laravel's password broker keeps the tokens** in `password_reset_tokens`: hashed, for one hour, one for each address, deleted on use. We make the token with `Password::createToken()`. `sendResetLink()` waits until 200 ms have passed (`$timeboxDuration` in Laravel's `PasswordBroker`), for a known address with the SQLite database already locked by the request's transaction. It also silently drops a request that comes too soon after the last one (`throttle` in `backend/config/auth.php`).
- **Every address takes the same steps in the same order.** An address that gets no link has a token made for a random stand-in name and deleted at once. So the database is locked equally long, and no address that a visitor typed is stored.
- **The link is sealed:** the account's ID and the token, encrypted with the application key into one value. The email address appears nowhere in it. Nobody can pair an account with a guessed token and learn from the answer's time whether a link is waiting. Because the broker finds a token by the account's current address, a link sent to an earlier address stops working by itself.
- **The page asks whether the link works when it opens** (`POST /customers/password-reset/check`), so nobody types a password for nothing. Asking does not use the link up.
- **One message for a link that is over,** whether an hour passed, it was used or a newer one replaced it. The broker answers only yes or no, and the next step is the same: ask for a new link.
- **Saving ends every session and token of the account,** through the same `RevokeUserCredentials::changePassword()` as the password form in the account. A linked Google account then asks for the new password once, unless Google vouches for the address ([ADR 0057](0057-google-sign-in-through-our-own-client.md#when-the-account-is-taken-back)).
- **It has its own count per address.** It stays open when a stranger has used up the counts for sign-up and activation of someone else's address, and it is then the owner's way in.

## Changing the email

A customer who saves another email on the account page keeps the current one, for sign-in and for every message, until the link sent to the new one is opened (`/confirm-email#<token>`). The other fields are saved at once.

- **The new email waits in the link itself** (`one_time_links.email`), so it needs no column of its own, and there is one at a time: asking again replaces the link, and cancelling deletes it. After 24 hours the account page looks as it did before, and the customer can ask again.
- **The page never says that an address is taken.** Asking does not look up who has it, so the answer, its time and the waiting state are the same. The email is dropped when its turn comes if another account has the address. Only the confirmation names the reason, and only the reader of that inbox can reach it. It checks again, because the address can be taken in between.
- **A proven address wins over an account that nobody activated.** Otherwise a stranger's sign-up would hold the address against its owner. The email goes out, and the confirmation removes that account in the same transaction. It never had a session, so it owns nothing. If anything refers to it all the same, the address counts as taken and nothing is removed. The addresses of active, disabled and staff accounts always count as taken. So does the address of a waiting account when an Admin gives it to a customer: the Admin proves nothing.
- **The link works signed out and in the account's own session.** Another customer's session is told that the link belongs to another account, and nothing changes. It opens no session, and open sessions stay.
- **The links sent to the old address stop working** once the account has another one: activation, password and email change. The same happens when an Admin sets the address, which stays immediate.
- **Whatever ends every session of an account also ends a new email that waits and a password link sent before:** a new password, disabling the account, and another role. Otherwise someone who used an open session to ask for the change could take the account with its link after the customer had locked them out, and a password link left open on a shared computer would win over a password chosen later. For the same reason a linked Google account asks for the password again ([ADR 0057](0057-google-sign-in-through-our-own-client.md#when-the-account-is-taken-back)).
- **Limits.** An account can ask only a few times an hour, answered with `429` past that; each address and each device has the limits above. Past the limit of an address, the link it already has goes on working.
- **Letter case never makes a second account.** Sign-in ignores it, so every form that saves an email does too, the staff ones included (`App\Rules\UniqueEmail`).

## An account without a password

A customer who signs up with Google has no password ([ADR 0057](0057-google-sign-in-through-our-own-client.md), which also says when the link above is needed all the same). `users.password` is then empty, and everything above holds:

- **Sign-in with a password** gives the general `401` after one hash, so neither the answer nor its time tells how the account was made.
- **Signing up again with the address** changes nothing, and the email says "you have an account".
- **«نسيت كلمة المرور؟» gives the account its first password.** The account page offers the same: while the customer's own data says `has_password: false`, «إنشاء كلمة مرور» stands where the change form stands and sends the same link.
- **That button has a request of its own** (`POST /customers/profile/password-link`). It names no address, so nobody can send the link anywhere else. And past the limit it can answer `429` instead of a `202` that sends nothing, because the reader owns the inbox. Both requests count together.
- **A proven address wins** over an account that Google left waiting too, and not over one that Google activated.
- **Changing the email** works as for everybody: Google opens the account by its own number for the person, not by the address.

## What this does not hide

- Someone who signs up with an address and then signs in with the same password sees `not_activated` for a new address and `401` for one that has an active account. The clear message at sign-in, which the spec asks for, makes this possible. Only the limits slow it down.
- Whoever reads the inbox of a mistyped address can confirm it, and then choose a new password through it (#384), which gives them the account. The account page therefore shows the address while it waits, so that the customer can cancel or replace it, and the email says to ignore it when the reader did not ask for it. The old address gets no message about the change.
- The latest sign-up wins, with the form or with Google. When a stranger signs up with the same address after its owner did, the owner's earlier link stops working, and the newest link opens an account with the stranger's password. The email therefore says to ignore it when the reader did not sign up.
- When a stranger signed up with an address and its owner opens that account with "Forgot password", the name and phone that the stranger typed stay in it. The owner sees them on the account page and can change them.
- A stranger who signs up and asks for links until both limits of an address are used up keeps its owner from getting a working link for an hour. "Forgot password" is the way out: it opens a waiting account too, and has its own limit per address.

## Rejected

- **Laravel's signed verification links:** the token stays valid until it expires even after a newer one, and it sits in the part of the address that servers log.
- **Laravel's password broker for activation:** it deletes a token once it is used, so opening the link again could not say that the account is already active.
- **Signing the customer in from the link:** see above.
- **Activating when the link loads:** mail scanners open links before the reader does.
- **The address in the password link,** as Laravel's own reset link has it: it would show in the browser's history, and the page would need it only for the lookup.
- **Queueing no email for staff and disabled accounts:** the faster answer would give them away.
- **An error for a taken address on the account page:** it tells any customer who has an account, and the field error it replaces did.
- **Ending every session when the email changes:** the password stays the same, and whoever opened the link proved only the address.

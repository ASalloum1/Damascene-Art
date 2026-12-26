# 0063. The API reference is made from the code, in development only

- **Status:** Accepted
- **Date:** 2026-12-26
- **Decided by:** the owner chose the tool and the two stages, on [#419](https://github.com/ASalloum1/Damascene-Art/issues/419). The rest was decided while building them.

## Context

`docs/api.md` is written by hand. It explains rules well, but nothing fails when a route or a field changes, and it does not list every route. The graduation report and new developers need a complete list by role, with fields, answers and refusals. Before #419, most of our validation rules and answers were arrays inside controllers and services, which no tool can read.

## Decision

- **[Scramble](https://scramble.dedoc.co/) reads the code**, as a development package. `App\ApiDocs\ApiReference` makes one OpenAPI 3.1 document of it. The page, the exported file, the tests and the counts all come from that document.
- **The code says what it takes and what it answers.** The fields of a route are the rules of its form request (`app/Http/Requests/`). The answer about one record is a resource (`app/Http/Resources/`) that lists its fields, so a new column of a table reaches no page by itself. A service resolves the resource where it reads the record, so its queries stay in the same transaction. A row that one report alone puts together, and that Scramble reads by itself, stays an array there.
- **We add what Scramble cannot see** in `backend/app/ApiDocs/`: single values read without a rule, who may call a route (from its middleware), the refusals on the way, and answers wrapped by our controllers. Names, topics and the sentences of the main routes are written by hand there, because no code holds them.
- **It stops instead of leaving out.** A route without a name, a middleware or a validation rule nobody taught it, a check without a comment, a check outside a form request, a part of an answer that nothing describes, and a whole database record as an answer fail the tests.
- **The page is a copy of [Redoc](https://github.com/Redocly/redoc) in the repository**, so it opens without internet, and the browser may ask no other server.
- **Development only.** The routes answer `404` unless `APP_ENV` is `local`, and a production install (`composer install --no-dev`) does not have them.
- **`docs/api.md` stays** for the explanations and rules that no code says.

## Alternatives rejected

- **OpenAPI attributes written on each controller** ([swagger-php](https://zircote.github.io/swagger-php/)). 381 routes described by hand would drift like `docs/api.md`.
- **Scramble alone.** It showed neither the fields that our services check nor most of the refusals, and its own page loads its viewer from the internet.
- **The page without form requests and resources.** It was the first stage of #419 and left parts of 109 routes undescribed.
- **[Laravel Data](https://spatie.be/docs/laravel-data)** for fields and answers in one class. A new package on every route, while Laravel's own form requests and resources are enough.

## Consequences

- `app/ApiDocs/` reads our source and depends on the insides of Scramble. After an update of Scramble, run `php artisan test tests/Feature/ApiDocs`. `MainRoutesTest` compares the main routes with the server's real answers.
- To read a rule, it runs that expression of our code with empty stand-ins, and sends none of its queries to the database.
- The second stage changed how the code is written, not what the server does: the answers of the whole test suite and of 15,790 further calls were recorded before it and compared after each area. Four small things differ, which the owner accepted on 2026-12-27:
  - The fields are checked before the controller's method starts. So on the 47 routes with fields and a number in the address, a word instead of that number no longer always answers `500`: it answers `422` when the fields are wrong too, `403` to a manager without a store, and `404` where the check looks the record up.
  - A check that itself breaks, for example on a list where a text belongs, still answers `500`, with the text `Unable to check the request right now.`
  - The answers that make a cart, an address or a wish, and the one that deletes an address, have the same fields and values in another order.
  - A few refusals and the cart pages read the database less, or in another order. Their answers are the same.
- The answers of custom orders stay in `App\Support\SpecialOrderPresenter`, which already describes them in one place.

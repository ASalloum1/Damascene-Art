# 0063. The API reference is made from the code, in development only

- **Status:** Accepted
- **Date:** 2026-12-26
- **Decided by:** the owner chose the tool and the two stages, on [#419](https://github.com/ASalloum1/Damascene-Art/issues/419). The rest was decided while building the first stage.

## Context

`docs/api.md` is written by hand. It explains rules well, but nothing fails when a route or a field changes, and it does not list every route. The graduation report and new developers need a complete list by role, with fields, answers and refusals. Most of our validation rules and answers are arrays inside controllers and services, not form requests and resources, and the first stage may not change how the server works.

## Decision

- **[Scramble](https://scramble.dedoc.co/) reads the code**, as a development package. `App\ApiDocs\ApiReference` makes one OpenAPI 3.1 document of it. The page, the exported file, the tests and the counts all come from that document.
- **We add what Scramble cannot see** in `backend/app/ApiDocs/`: rules checked in closures and services, who may call a route (from its middleware), the refusals on the way, and answers wrapped by our controllers. Names, topics and the sentences of the main routes are written by hand there, because no code holds them.
- **It stops instead of leaving out.** A route without a name, a middleware or a validation rule nobody taught it, and a check without a comment fail the tests. An answer it cannot read is listed on the page as "Not described yet".
- **The page is a copy of [Redoc](https://github.com/Redocly/redoc) in the repository**, so it opens without internet, and the browser may ask no other server.
- **Development only.** The routes answer `404` unless `APP_ENV` is `local`, and a production install (`composer install --no-dev`) does not have them.
- **`docs/api.md` stays** for the explanations and rules that no code says.

## Alternatives rejected

- **OpenAPI attributes written on each controller** ([swagger-php](https://zircote.github.io/swagger-php/)). 381 routes described by hand would drift like `docs/api.md`.
- **Scramble alone.** It showed neither the fields that our services check nor most of the refusals, and its own page loads its viewer from the internet.
- **Rewriting the controllers first**, with form requests and typed resources, so that Scramble needs less help. That is the second stage of #419: it touches every route shortly before the defense, so it is built and merged apart.

## Consequences

- `app/ApiDocs/` reads our source and depends on the insides of Scramble. After an update of Scramble, run `php artisan test tests/Feature/ApiDocs`. `MainRoutesTest` compares the main routes with the server's real answers.
- To read a rule, it runs that expression of our code with empty stand-ins, and sends none of its queries to the database.
- Each area that the second stage moves to form requests and resources needs less of our own reading, which can then be deleted.

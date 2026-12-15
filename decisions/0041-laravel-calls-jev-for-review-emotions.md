# 0041. Laravel calls Jev directly for review emotions

On 2026-12-16 the owner chose to implement #235 before #121's test scoring, expecting Jev to win. Laravel calls TypeSafe System One directly. A small Python service in `ai-services` would add another deployment just to forward the request. If a from-scratch model wins, we will need a Python serving path.

The [ADR 0033](0033-review-emotion-analysis.md) job sends one paid request after commit, without retries. If the default queue is synchronous, configured Jev jobs use the database queue. Saving a review and listing reviews never wait for Jev (#227).

Laravel reads `TYPESAFE_API_KEY` through `config/services.php`. A missing, blank or invalidly formatted key binds the unavailable analyser. Staff still see stored results, and text reviews awaiting analysis stay pending. Availability checks read configuration only. A failed call leaves the review pending for `reviews:analyse-pending` and logs only its type and ID.

On 2026-12-16 the owner chose `npm run secrets:sync` to give the backend its key: it copies `TYPESAFE_API_KEY` from `~/.config/damascene-art/jev.env`, the one file the experiment harness also reads, into `backend/.env`.

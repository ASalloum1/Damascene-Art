# 0033. Reviews are analysed for emotions on the queue, behind one analyser that is unavailable until a model is wired

- **Status:** Accepted
- **Date:** 2026-12-11
- **Scope:** Ticket #122 (the review analysis screens, under spec #134). Decision #94 §3 set the plan; the owner's rules for #122 (2026-12-11) and the approval of design A on #238 settled the rest. #235 wires the chosen model later.

## Context

Decision #94 asked for **Emotion analysis** of **Product reviews** and **Store ratings**, shown to the Admin and the **Online manager** beside each review, so that reviews needing follow-up stand out rather than low stars. Customers never see it, and the physical store manager does not either. A review is always saved for the customer, even when the analyser fails, and is then marked pending analysis. Only the active emotions are kept, with their probabilities and the model's id and version.

No model is tuned yet: #121 compares candidates and #235 wires the winner. The screens still have to ship now, without any made-up result. The owner set these rules on #122:

1. Every review with anger, disgust or sadness needs follow-up, and that list must stay editable.
2. The review status and the emotion are independent filters. A status alone shows every review in it, analysed or not; both show only reviews matching both.
3. While the analysis service is down, stored results stay visible, a new text review shows «بانتظار التحليل», a page notice says the analysis is unavailable, and the moderation status is unaffected.
4. A review with stars and no text shows «تقييم بلا نص», and no emotion is read from its stars.
5. The screens show six emotions plus neutral today, rendered from the list the server sends. #247 may grow it to 17 later.

## Decision

- **One analyser interface.** `App\Services\reviews\ReviewEmotionAnalyser` has `available()` and `analyse(text)`. `analyse` returns the active emotions after the model's own thresholds, each with its probability, and the model id and version. Tests can bind a fake at this interface. For #235, `AppServiceProvider` binds Jev when configured and `UnavailableReviewEmotionAnalyser` otherwise ([ADR 0041](0041-laravel-calls-jev-for-review-emotions.md)).
- **Analysis runs on the queue, after the save commits.** `CustomerReviewService` queues `AnalyseReviewEmotions` with `afterCommit` when a product review or store rating with text is created, or when its text changes. Analysis takes model time, and the project sends slow work to the queue. The dev launcher's `queue:listen` runs these jobs.
- **A job never fails.** With no model, the job ends at once and leaves the review pending, with no exception, no retry, no failed-job row and no log line, because that is the normal state until #235. If the analyser throws for any other reason, the job logs one warning with the review's type and id and leaves the review pending. It is tried once.
- **A stale result is dropped.** Before storing, the job locks the review and checks its text is still the text it analysed. If the customer edited it meanwhile, the edit's own job will analyse the new text.
- **The state follows the text.** A model hook on both review models sets the state whenever a review is created or its text changes: pending analysis when it has text, no text otherwise, and any earlier result is cleared. An edit that changes only the stars keeps the stored result, since the analysis reads the text alone. A review without text is never sent to the analyser.
- **Storage: five columns on each review table.** `analysis_status` (`pending`, `analysed` or `no_text`), `analysis_emotions` (JSON of the active emotions and their probabilities), `analysis_model_id`, `analysis_model_version` and `analysed_at`, on `rate_feedback_products` and `rate_feedbacks`. The migration marks stored reviews with text as pending and stars-only reviews as no text. It analyses nothing.
- **`php artisan reviews:analyse-pending`** queues every text review still pending. #235 runs it once a model is wired, and it serves after any outage. It warns when no model answers yet.
- **The server owns the emotion list and the follow-up set.** `config/review_analysis.php` lists the emotions in display order and the follow-up ones (anger, disgust and sadness), each overridable from the environment. The staff review list sends them as `analysis.emotions`, with `follow_up` on each, plus `analysis.service` (`available` or `unavailable`). The screens hold only the look of each emotion (label, tone, icon) with a fallback for a key they do not know, so a longer list needs no change there. Neutral is not in the list: it is an analysed review with no active emotion.
- **Who sees it.** Only the Admin's and the online manager's review routes (`ManagesReviews`) carry the catalogue and each review's `analysis`, including the answers to a decision or a public reply, so a row keeps its result after an action. The store-scoped review list, which no route serves today, drops the field. The physical store manager gets `403` from both staff review routes. No customer route returns any analysis field; a backend test checks every customer-facing review response.
- **Screens.** Design A from #238: the analysis sits inside the #96 moderation board. A strip keeps product reviews and store ratings apart, with the follow-up toggle and the emotion picker; each row shows its emotions; the review panel has an analysis card before the decision. While the service is unavailable, the page notice shows and the stored results and filters keep working (rule 3).

## Considered Options

- **One `review_analyses` table keyed by review type and id.** It keeps the review tables narrow, but every list read needs a join over two review kinds, and an edit would have to clear a row in another table in the same transaction. The analysis belongs to exactly one review and changes with its text, so it lives on the review row.
- **A row per detected emotion.** It would allow filtering by emotion in SQL, but the staff screens load the whole list and filter in the browser, as the moderation board already does, and the stored set is small.
- **Analysing inside the request.** A slow or failing model would delay or fail the customer's save, which decision #94 forbids.
- **Retrying failed jobs automatically.** With no model, every job would fail and retry, filling `failed_jobs` with the normal state. Ending quietly and re-queuing with the command keeps the queue clean, and a real outage is fixed by the same command.
- **A fake analyser bound in development, or an environment switch for E2E.** It would put made-up results in a running app. The E2E stacks instead seed stored results for a few reviews in their own fixture (`E2EReviewAnalysisSeeder`), and the dev and production seeds hold none.
- **Re-analysing on a stars-only edit.** The analysis reads only the text, so the result would be the same, and while no model answers the review would lose a valid result.
- **Hiding stored results while the service is down,** as the #238 prototype did. The owner's rule 3 keeps them: a stored result stays true when the service stops.
- **Hard-coding the six emotions in the screens.** #247 may move to 17 emotions; the owner asked for a list the server sends.

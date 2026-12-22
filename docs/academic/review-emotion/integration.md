# Integration in the application

Item 8 of the report list in #94 §7: the architectural effect of the adopted model, the data model, the integration path and what happens when the service is down. The decisions and their alternatives are in [ADR 0033](../../../decisions/0033-review-emotion-analysis.md) and [ADR 0052](../../../decisions/0052-laravel-calls-jev-for-review-emotions.md).

## Path of one review

1. A customer saves a product review or a store rating. The save commits and the customer gets the answer; the analysis never delays or fails it.
2. The queued job `AnalyseReviewEmotions` sends the text alone to Jev through `ReviewEmotionAnalyser`, the one interface the application knows. No name, email, order or star rating is sent.
3. Laravel applies the frozen dev thresholds to the six probabilities and stores the active emotions. None active means neutral.
4. The Admin's and the online manager's review lists carry the stored result, the emotion list and the service state. No customer route carries any of them, and the branch manager gets `403`.

A review with stars and no text is never sent. An edited text clears the old result and queues a new analysis; an edit to the stars alone keeps it.

## Data model

Both review entities, `RateFeedbackProduct` and `RateFeedback`, hold their own analysis ([ERD](../../ERD/erd.drawio)):

| Column | Holds |
| --- | --- |
| `analysis_status` | `pending`, `analysed` or `no_text` |
| `analysis_emotions` | JSON of the active emotions with their probabilities |
| `analysis_model_id`, `analysis_model_version` | the model that produced the result |
| `analysed_at` | when it was stored |

## When the service is down

- Reviews stay readable and can be moderated. Stored results and the emotion filter keep working.
- A review that got no answer stays pending («بانتظار التحليل»).
- A refused or failed connection, an HTTP 5xx, or an answer about the key, the balance or the rate limit pauses the analysis for one minute, and the review page says «التحليل غير متاح» meanwhile.
- `reviews:analyse-pending` runs hourly, lifts the pause and queues everything still pending. Without a key nothing is sent and the notice stays.

## Review management screen

The analysis sits inside the existing review board on both dashboards. A strip above it separates product reviews from store ratings and holds the follow-up switch and the emotion filter. Each queue row shows its emotions, and the open review has an analysis card before the decision. Anger, disgust and sadness mark a review «تحتاج متابعة», whatever its stars. The analysis never changes a review's moderation status.

<?php

namespace App\Http\Requests\Reviews;

use App\Http\Requests\ApiFormRequest;
use App\Support\ApiPresenter;
use App\Support\ReviewVisibility;
use Closure;
use Illuminate\Validation\Rule;

class ReviewStatusRequest extends ApiFormRequest
{
    public function rules(): array
    {
        return [
            // Any stored spelling of the three statuses; anything else would skip the reason below.
            'status' => ['required', 'string', 'max:255', /** `published`, `pending` or `rejected`. */ function (string $attribute, mixed $value, Closure $fail): void {
                if (is_string($value) && ! in_array(ApiPresenter::normalizeReviewStatus($value), ['published', 'pending', 'rejected'], true)) {
                    $fail('The status must be published, pending or rejected.');
                }
            }],
            /** Required when `status` is `rejected`: hiding always names one of the listed reasons (ADR 0031, rule 2). */
            'reason' => [
                Rule::requiredIf(fn (): bool => is_string($this->input('status')) && ApiPresenter::normalizeReviewStatus($this->input('status')) === 'rejected'),
                'nullable',
                'string',
                Rule::in(ReviewVisibility::HIDE_REASONS),
            ],
        ];
    }
}

<?php

namespace App\Http\Requests\Notifications;

use App\Http\Requests\ApiFormRequest;
use App\Services\backoffice\NotificationIndex;
use Illuminate\Validation\Rule;

/** Any of these gives one page of the notifications. Without them the answer holds them all. */
class ListNotificationsRequest extends ApiFormRequest
{
    public function rules(): array
    {
        return [
            /** How many notifications the page has, the latest first. 25 when it is left out. */
            'per_page' => ['sometimes', 'integer', 'between:1,50'],
            /** `next_cursor` of the page before this one. */
            'cursor' => ['sometimes', 'string', 'regex:/^[0-9]{1,12}_[0-9]{1,18}$/'],
            /** `0`: only the ones that nobody has read yet. `1`: only the ones that were read. */
            'read' => ['sometimes', 'boolean'],
            /** One kind. `other` is every type that has no kind of its own. */
            'category' => ['sometimes', Rule::in([...NotificationIndex::CATEGORIES, NotificationIndex::OTHER])],
        ];
    }
}

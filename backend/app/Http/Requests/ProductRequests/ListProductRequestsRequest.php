<?php

namespace App\Http\Requests\ProductRequests;

use App\Http\Requests\ApiFormRequest;
use Illuminate\Validation\Rule;

class ListProductRequestsRequest extends ApiFormRequest
{
    public function rules(): array
    {
        return [
            'type' => ['sometimes', Rule::in(['restock', 'addition', 'modification'])],
            /** One status. A restock request also counts when only one of its lines has it. */
            'status' => ['sometimes', 'string', 'max:40'],
            /** `open`: only the requests that somebody still has to answer or to fill. */
            'state' => ['sometimes', Rule::in(['open'])],
            /** One request by its `id`, such as `restock-12` or `34`, whatever its state is. */
            'request' => ['sometimes', 'string', 'regex:/^(restock-)?[0-9]{1,18}$/'],
            /** A page of all requests in every state. Without it the answer holds every request that fits the other filters. */
            'page' => ['sometimes', 'integer', 'min:1', 'max:100000'],
            'per_page' => ['sometimes', 'integer', Rule::in([10, 25, 50])],
            /** With `page`: words of the number, the products or who asked. */
            'q' => ['sometimes', 'nullable', 'string', 'max:200'],
            /** With `page`: `name` gives one row for each product that is asked for. */
            'sort' => ['sometimes', Rule::in(['newest', 'oldest', 'name'])],
        ];
    }
}

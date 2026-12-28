<?php

namespace App\Http\Requests\shared;

use App\Http\Requests\ApiFormRequest;
use App\Services\assistant\CustomerOrders;
use App\Services\assistant\ProductAgent;
use App\Services\shared\ChatbotService;
use Illuminate\Contracts\Validation\ValidationRule;

class SendChatMessageRequest extends ApiFormRequest
{
    /**
     * Mirrors the chatbot service's ChatRequest (INTEGRATION.md section 4).
     *
     * @return array<string, ValidationRule|array<mixed>|string>
     */
    public function rules(): array
    {
        return [
            'message' => ['required', 'string', 'max:500'],
            'session_id' => ['required', 'string', 'max:100'],
            'conversation_history' => ['sometimes', 'nullable', 'array', 'max:'.ChatbotService::HISTORY_LIMIT],
            'conversation_history.*' => ['array'],
            'conversation_history.*.role' => ['required', 'string', 'in:user,assistant'],
            'conversation_history.*.content' => ['required', 'string', 'max:10000'],
            // The products that an answer showed, so that «the second one, but cheaper» can be understood (#199).
            'conversation_history.*.products' => ['sometimes', 'array', 'max:'.ProductAgent::MOST_SHOWN],
            'conversation_history.*.products.*' => ['integer'],
            // The customer's own orders that an answer was about. Any other id means nothing (CustomerOrders).
            'conversation_history.*.orders' => ['sometimes', 'array', 'max:'.CustomerOrders::MOST_SHOWN],
            'conversation_history.*.orders.*' => ['integer'],
            // The answer ended in a question to the customer.
            'conversation_history.*.asked' => ['sometimes', 'boolean'],
            // The answer did not help.
            'conversation_history.*.weak' => ['sometimes', 'boolean'],
        ];
    }
}

<?php

namespace App\Http\Requests\shared;

use App\Http\Requests\ApiFormRequest;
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
        ];
    }
}

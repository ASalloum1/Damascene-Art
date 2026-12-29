<?php

namespace App\Http\Requests\shared;

use App\Http\Requests\ApiFormRequest;
use App\Services\assistant\CustomerOrders;
use App\Services\assistant\PictureCard;
use App\Services\assistant\ProductAgent;
use App\Services\assistant\PurchaseChoice;
use App\Services\shared\ChatbotService;
use Illuminate\Contracts\Validation\ValidationRule;
use Illuminate\Validation\Rule;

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
            'conversation_history.*.line_id' => ['sometimes', 'integer', 'min:1'],
            // The unanswered choice. The order and its line are checked together against this customer's purchases.
            'conversation_history.*.choice' => ['sometimes', 'array:topic,rows'],
            'conversation_history.*.choice.topic' => ['required_with:conversation_history.*.choice', 'string', Rule::in(PurchaseChoice::TOPICS)],
            'conversation_history.*.choice.rows' => ['required_with:conversation_history.*.choice', 'array', 'list', 'min:2', 'max:'.CustomerOrders::MOST_KNOWN],
            'conversation_history.*.choice.rows.*' => ['array:order_id,line_id'],
            'conversation_history.*.choice.rows.*.order_id' => ['required', 'integer', 'min:1'],
            'conversation_history.*.choice.rows.*.line_id' => ['nullable', 'integer', 'min:1'],
            // The answer ended in a question to the customer.
            'conversation_history.*.asked' => ['sometimes', 'boolean'],
            // The answer did not help.
            'conversation_history.*.weak' => ['sometimes', 'boolean'],
            // The card for a picture under an answer, with what the customer chose on it.
            'conversation_history.*.picture' => ['sometimes', 'array'],
            'conversation_history.*.picture.kind' => ['required_with:conversation_history.*.picture', 'string', Rule::in(PictureCard::KINDS)],
            'conversation_history.*.picture.product' => ['nullable', 'integer'],
            'conversation_history.*.picture.text' => ['nullable', 'string', 'max:'.PictureCard::LONGEST_TEXT],
            'conversation_history.*.picture.hand' => ['nullable', 'string', Rule::in(PictureCard::HANDS)],
            'conversation_history.*.picture.craft' => ['nullable', 'string', Rule::in(PictureCard::CRAFTS)],
            'conversation_history.*.picture.wish' => ['nullable', 'string', 'max:'.PictureCard::LONGEST_WISH],
            // The product whose page is open beside the conversation.
            'page_product' => ['sometimes', 'nullable', 'integer'],
        ];
    }
}

# Damascene Art — Chatbot RAG Service

A bilingual (Arabic/English) RAG-powered chatbot API for the Damascene Art e-commerce platform.

## Architecture

```
Customer → Laravel API → RAG Service (FastAPI) → Gemini (OpenAI-compatible endpoint)
                              ↕
                         ChromaDB (Vector DB)
                              ↑
                     Knowledge Base (2,046 QA pairs)
```

The LLM call goes through an OpenAI-compatible endpoint. The default is Google Gemini's (`https://generativelanguage.googleapis.com/v1beta/openai/`), so any other compatible provider (OpenRouter, vLLM, LM Studio, etc.) can be swapped in by changing `LLM_BASE_URL`, `LLM_API_KEY` and `LLM_MODEL`.

## Quick Start

### 1. Install dependencies

```bash
cd ai-services/damascene-chatbot
pip install -r requirements.txt
```

> **Note:** First run of the ingest script will download the embedding model (~2.2 GB) into the Hugging Face cache. This is a one-time download.

### 2. Configure environment

```bash
cp .env.example .env
```

From the repository root, `npm run secrets:sync` creates `.env` from `.env.example` and sets `API_KEY` to the shared value of Laravel's `CHATBOT_API_KEY`. Fill in the Gemini key by hand:

```
LLM_API_KEY=            # from Google AI Studio
API_KEY=                # the same value as CHATBOT_API_KEY in backend/.env
```

The service refuses to start while either is empty ([ADR 0028](../../decisions/0028-chatbot-refuses-to-start-without-its-keys.md)). The endpoint and model default to Gemini's OpenAI-compatible endpoint and `gemini-helium` in `app/config.py`; `.env.example` shows them commented out. Check for an existing `LLM_MODEL` override before restarting the service.

- **Key:** create one at <https://aistudio.google.com/apikey> (Google AI Studio). Put it in `.env` on your machine, or in the environment's secrets in cloud sessions. Never commit it. The SDK sends it as `Authorization: Bearer <key>`, which the Gemini endpoint accepts.
- **Model:** all agents, plain answers and translations use the same model. We omit `temperature` and `top_p` because [Helium ignores in-range values and rejects out-of-range values](https://ai.google.dev/gemini-api/docs/whats-new-gemini-helium). Translation checks still apply to every answer.
- **Thinking effort:** every call uses `LLM_REASONING_EFFORT` (default `low`). Empty or `default` omits `reasoning_effort`, which selects [Helium’s default of `high`](https://ai.google.dev/gemini-api/docs/thinking). The [compatibility guide](https://ai.google.dev/gemini-api/docs/openai) also lists `minimal`, `medium` and `xhigh` for Helium.
- **Base URL:** keep the trailing slash; the SDK appends `chat/completions` to it.
- **Errors:** a `503 UNAVAILABLE` ("high demand") or `429 RESOURCE_EXHAUSTED` comes from Google, not the service; retry later, pick another model, or check the key's quota.

To use a different OpenAI-compatible provider, set all three values in `.env` (`npm run doctor` then notes that they override the code defaults):

```
LLM_BASE_URL=https://your-provider.example/v1
LLM_API_KEY=your_key_here
LLM_MODEL=your-model-id
```

### 3. Place the knowledge base file

Copy `damascene_knowledge_base.json` into the project root directory.

### 4. Ingest the knowledge base

```bash
python scripts/ingest.py
```

This embeds all 2,046 QA pairs into ChromaDB. Takes ~5-10 minutes on CPU.
After editing `damascene_knowledge_base.json`, rebuild the index with
`python scripts/ingest.py --force`; without it an index of the same size is kept.

The policy answers follow the app, and the policy block in `app/prompts.py`
states the same facts in both languages. The docstring of
`tests/test_knowledge_base.py` lists the approved policy, and its tests fail when
an answer contradicts it. A prompt change needs only a restart of the service.

What the chatbot says about the store's emails (invoice, cancellation, rating
request, account links) changes together with them. When you add, change or remove
an email in `backend/app/Mail/`:

1. Update the email lines of both prompts and `EMAIL_FACTS`
   (`tests/test_prompts.py`).
2. Update the answers listed in `ABOUT_EMAILS` (`tests/test_knowledge_base.py`).
   No other answer may name an email or an invoice, except those in `ABOUT_GOOGLE`.
3. Rebuild the index with `--force`. The embedding model runs locally, so this
   makes no paid call.

`tests/test_backend_limits.py` fails when a link's lifetime changes in the backend
and the texts still state the old one.

What it says about signing in with Google follows
[ADR 0057](../../decisions/0057-google-sign-in-through-our-own-client.md) in the
same way: change the Google lines of both prompts with `GOOGLE_FACTS`, the answers
listed in `ABOUT_GOOGLE`, then rebuild the index. `tests/test_site_words.py` fails
when a button that these texts name gets another name in the customer app.

### 5. Start the server

```bash
python scripts/run.py
```

Server starts at `http://127.0.0.1:18001`.

### 6. Test it

```bash
# Health check
curl http://127.0.0.1:18001/health

# Chat (Arabic)
curl -X POST http://127.0.0.1:18001/chat \
  -H "Content-Type: application/json" \
  -d '{"message": "ما هي طريقة العناية بالصندوق الخشبي المطعم بالصدف؟", "session_id": "test-1"}'

# Chat (English)
curl -X POST http://127.0.0.1:18001/chat \
  -H "Content-Type: application/json" \
  -d '{"message": "Do you ship internationally?", "session_id": "test-2"}'

# Debug: search KB without generating response
curl -X POST "http://127.0.0.1:18001/search?query=shipping+to+europe&top_k=3"
```

## API Endpoints

| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | `/chat` | Main chat endpoint |
| GET | `/health` | Health check + KB size |
| POST | `/ingest` | Trigger KB ingestion |
| POST | `/search` | Debug: search KB only |

### POST /chat

**Request:**
```json
{
  "message": "هل تشحنون للخارج؟",
  "session_id": "unique-session-id",
  "conversation_history": [
    {"role": "user", "content": "مرحبا"},
    {"role": "assistant", "content": "أهلاً وسهلاً! كيف يمكنني مساعدتك؟"}
  ]
}
```

**Response:**
```json
{
  "response": "نركّز حالياً على التوصيل داخل سوريا...",
  "session_id": "unique-session-id"
}
```

## Tests

The contract tests run on a fake LLM client and fake embeddings, so they need
neither chromadb nor sentence-transformers, no model weights and no key:

```bash
python -m venv .venv && .venv/bin/pip install -r requirements-test.txt
.venv/bin/python -m pytest -q
```

CI runs them in the `chatbot-tests` job.

## Agents

`POST /chat` is the conversation agent: it answers from the knowledge base. When
Laravel names other agents in the request, it may hand the question over to one
of them instead of answering. Each of those is a file in `app/agents/` with a
route of its own, `POST /agents/<name>`, which returns the tool that its model
chose. Laravel carries the tool out, owns the loop and checks every word
([ADR 0067](../../decisions/0067-the-assistant-finds-products-with-an-agent-of-its-own.md)).

- `products.py`: finds products for a wish. The rows come with the request; this
  service never reads the shop's database.
- `orders.py`: says which of the signed-in customer's own orders a question means,
  and what about them. It writes no text.
- `person.py`: hands over to the store's team. It has no route: the topic and the
  customer's message come with the hand-over.
- `picture.py`: offers a picture of a product as the customer wishes it. It has no route
  either, and makes no picture: it only says which product, and what is known.

The service requests `tool_choice="required"` for agent steps and rejects a missing or unknown choice. Google’s [OpenAI compatibility guide](https://ai.google.dev/gemini-api/docs/openai) shows `auto` and leaves `required`, chunk boundaries and tool-call indexes unspecified. The [native API guide](https://ai.google.dev/gemini-api/docs/function-calling) describes parallel calls and partial arguments. Our reader keeps only the first call and joins its pieces before parsing JSON.

A new agent needs its file, a line in `app/agents/__init__.py` and its class in
Laravel (`backend/app/Services/assistant/`). To try the real models on the
questions of `backend/resources/assistant/` (this costs money), run
`php artisan assistant:questions` against a database such as
[the demo shop](../../docs/demo-shop.md).

The command checks the configured model through `/health` before asking.
Each answer or step carries an internal `X-Assistant-Usage` header with the
requested and served models and token counts. A missing count or an unpriced
model stops the run before the next call. The estimate discounts only reported
cache hits. The ceiling prices every input token at the full rate. Both cover
calls already made. [Helium’s implicit cache](https://ai.google.dev/gemini-api/docs/whats-new-gemini-helium)
starts at 4,096 prompt tokens, with no guarantee of a hit.

## Project Structure

```
damascene-chatbot/
├── app/
│   ├── __init__.py
│   ├── agents/            # The agents that a question can be handed over to
│   ├── config.py          # Environment configuration
│   ├── embeddings.py      # ChromaDB + embedding model
│   ├── errors.py          # Typed failures and their HTTP statuses
│   ├── language.py        # Session language (short replies keep it)
│   ├── llm.py             # OpenAI-compatible LLM client
│   ├── prompts.py         # System prompts (AR/EN)
│   ├── store_amounts.py   # The amounts of money that the store's own texts name
│   └── main.py            # FastAPI app + endpoints
├── scripts/
│   ├── ingest.py          # KB ingestion script
│   └── run.py             # Server start script
├── tests/                 # pytest suite on fakes
├── .env.example
├── requirements.txt
├── requirements-test.txt
├── damascene_knowledge_base.json
└── README.md
```

## Laravel Integration

Add to your Laravel backend:

```php
// app/Services/ChatbotService.php
namespace App\Services;

use Illuminate\Support\Facades\Http;

class ChatbotService
{
    private string $ragUrl;

    public function __construct()
    {
        $this->ragUrl = config('services.chatbot.url', 'http://127.0.0.1:18001');
    }

    public function chat(string $message, string $sessionId, array $history = []): array
    {
        // A little more than the service gives the provider (ANSWER_SECONDS in app/llm.py).
        $response = Http::timeout(10)
            ->post("{$this->ragUrl}/chat", [
                'message'              => $message,
                'session_id'           => $sessionId,
                'conversation_history' => $history,
            ]);

        if ($response->failed()) {
            return [
                'response'   => 'نعتذر، حدث خطأ تقني. يرجى المحاولة مرة أخرى.',
                'session_id' => $sessionId,
            ];
        }

        return $response->json();
    }
}
```

```php
// config/services.php — add:
'chatbot' => [
    'url' => env('CHATBOT_SERVICE_URL', 'http://127.0.0.1:18001'),
],
```

```php
// routes/api.php
Route::post('/chat', [ChatController::class, 'send'])
    ->middleware(['throttle:10,1']);
```

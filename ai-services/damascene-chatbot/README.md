# Damascene Art — Chatbot RAG Service

A bilingual (Arabic/English) RAG-powered chatbot API for the Damascene Art e-commerce platform.

## Architecture

```
Customer → Laravel API → RAG Service (FastAPI) → Gemini (OpenAI-compatible endpoint)
                              ↕
                         ChromaDB (Vector DB)
                              ↑
                     Knowledge Base (2,035 QA pairs)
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

`.env.example` points at Gemini's OpenAI-compatible endpoint. Fill in the key:

```
LLM_BASE_URL=https://generativelanguage.googleapis.com/v1beta/openai/
LLM_API_KEY=            # from Google AI Studio
LLM_MODEL=gemini-3.5-flash
```

- **Key:** create one at <https://aistudio.google.com/apikey> (Google AI Studio). Put it in `.env` on your machine, or in the environment's secrets in cloud sessions. Never commit it. The SDK sends it as `Authorization: Bearer <key>`, which the Gemini endpoint accepts.
- **Model:** any Gemini text model your key can use. List them with `curl -H "Authorization: Bearer $LLM_API_KEY" https://generativelanguage.googleapis.com/v1beta/openai/models`. Google retires older models for new keys (for example `gemini-2.5-flash` answers 404 "no longer available to new users"), so switch `LLM_MODEL` if that happens.
- **Base URL:** keep the trailing slash; the SDK appends `chat/completions` to it.
- **Errors:** a `503 UNAVAILABLE` ("high demand") or `429 RESOURCE_EXHAUSTED` comes from Google, not the service; retry later, pick another model, or check the key's quota.

To use a different OpenAI-compatible provider, change all three values:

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

This embeds all 2,035 QA pairs into ChromaDB. Takes ~5-10 minutes on CPU.

### 5. Start the server

```bash
python scripts/run.py
```

Server starts at `http://localhost:8000`.

### 6. Test it

```bash
# Health check
curl http://localhost:8000/health

# Chat (Arabic)
curl -X POST http://localhost:8000/chat \
  -H "Content-Type: application/json" \
  -d '{"message": "ما هي طريقة العناية بالصندوق الخشبي المطعم بالصدف؟", "session_id": "test-1"}'

# Chat (English)
curl -X POST http://localhost:8000/chat \
  -H "Content-Type: application/json" \
  -d '{"message": "Do you ship internationally?", "session_id": "test-2"}'

# Debug: search KB without generating response
curl -X POST "http://localhost:8000/search?query=shipping+to+europe&top_k=3"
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
  "response": "نعم، نوفّر خدمة الشحن إلى جميع أنحاء العالم...",
  "session_id": "unique-session-id"
}
```

## Project Structure

```
damascene-chatbot/
├── app/
│   ├── __init__.py
│   ├── config.py          # Environment configuration
│   ├── embeddings.py      # ChromaDB + embedding model
│   ├── llm.py             # OpenAI-compatible LLM client
│   ├── prompts.py         # System prompts (AR/EN)
│   └── main.py            # FastAPI app + endpoints
├── scripts/
│   ├── ingest.py          # KB ingestion script
│   └── run.py             # Server start script
├── .env.example
├── requirements.txt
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
        $this->ragUrl = config('services.chatbot.url', 'http://localhost:8000');
    }

    public function chat(string $message, string $sessionId, array $history = []): array
    {
        // Timeout is 60s because the RAG service streams the LLM response
        // and very long answers can take 20–30s to fully arrive.
        $response = Http::timeout(60)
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
    'url' => env('CHATBOT_SERVICE_URL', 'http://localhost:8000'),
],
```

```php
// routes/api.php
Route::post('/chat', [ChatController::class, 'send'])
    ->middleware(['throttle:10,1']);
```

// A stand-in for ai-services/damascene-chatbot, so the chat drawer runs
// through the real Laravel /api/chat proxy without a model. It speaks the
// service's contract (see its INTEGRATION.md and decisions/0025):
//
//   message contains "[markdown]"       → 200 with a Markdown-formatted Arabic reply
//   message contains "[contact]"        → 200 with the store's lines by their names, as the assistant writes them
//   message contains "[provider-down]"  → 503 {detail: {code: "provider_unavailable"}}
//   message contains "[fail-once:<id>]" → 503 the first time for <id>, then 200
//   anything else                       → 200 echo in the message's script with
//                                         the number of history turns received
//
// GET /health answers ok with kb_size 2035. Every route checks the API key.
import { createServer } from 'node:http';

export const CHATBOT_STAND_IN_KEY = 'e2e-chatbot-key';

const MARKDOWN_REPLY = [
  '## طرق الدفع',
  '**الدفع عند الاستلام** فقط، نقداً عند وصول الطلب.',
  '- لا نقبل البطاقات أو الدفع الإلكتروني',
  '- تظهر رسوم الشحن عند إتمام الطلب',
  '<b>نص خام</b> [تصفح المتجر](https://example.com/shop)',
].join('\n');

const CONTACT_REPLY = [
  'يمكنكم الاتصال بنا على {phone}، أو مراسلتنا على واتساب **{whatsapp}**.',
  '- البريد: {email}',
  '- انستغرام: {instagram}',
].join('\n');

export async function startChatbotStandIn(port) {
  const failedOnce = new Set();
  const server = createServer(async (request, response) => {
    response.setHeader('content-type', 'application/json');
    if (request.headers['x-api-key'] !== CHATBOT_STAND_IN_KEY) {
      response.writeHead(401).end(JSON.stringify({ detail: 'Invalid or missing API key' }));
      return;
    }
    if (request.method === 'GET' && request.url === '/health') {
      response.writeHead(200).end(JSON.stringify({ status: 'ok', kb_size: 2035, model: 'stand-in' }));
      return;
    }
    if (request.method !== 'POST' || request.url !== '/chat') {
      response.writeHead(404).end(JSON.stringify({ detail: 'Not Found' }));
      return;
    }

    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    const { message = '', session_id: sessionId = '', conversation_history: history = [] } = JSON.parse(Buffer.concat(chunks).toString('utf8'));

    const failOnce = /\[fail-once:([\w-]+)\]/.exec(message);
    if (message.includes('[provider-down]') || (failOnce && !failedOnce.has(failOnce[1]))) {
      if (failOnce) failedOnce.add(failOnce[1]);
      response.writeHead(503).end(JSON.stringify({
        detail: { code: 'provider_unavailable', message: 'The language model provider is unavailable.' },
      }));
      return;
    }

    const english = !/[؀-ۿ]/.test(message);
    const reply = message.includes('[markdown]')
      ? MARKDOWN_REPLY
      : message.includes('[contact]')
      ? CONTACT_REPLY
      : english
        ? `English reply ${history.length}: ${message}`
        : `رد عربي ${history.length}: ${message}`;
    response.writeHead(200).end(JSON.stringify({ response: reply, session_id: sessionId }));
  });

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', resolve);
  });
  return server;
}

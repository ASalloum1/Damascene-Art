// A stand-in for ai-services/damascene-chatbot, so the chat drawer runs
// through the real Laravel /api/chat proxy without a model. It speaks the
// service's contract (see its INTEGRATION.md and decisions/0025):
//
//   message contains "[markdown]"       → 200 with a Markdown-formatted Arabic reply
//   message contains "[contact]"        → 200 with the store's lines by their names, as the assistant writes them
//   message contains "[provider-down]"  → 503 {detail: {code: "provider_unavailable"}}
//   message contains "[fail-once:<id>]" → 503 the first time for <id>, then 200
//   "[refuse-once:<id>]" or "[wish-refused]" → 429 on the first question or on the product step
//   message contains "[wish:<words>:<dollars>]" → handed over to the product agent, which searches for
//                                         that (each part may be empty) and shows the first three found;
//                                         "[and-returns]" beside it: a second question, answered apart;
//                                         "[wish-down]" beside it: the agent's own call answers 503
//   message contains "[orders:<rows>:<about>]" → handed over to the orders agent, which means those rows of the
//                                         customer's latest orders ("[orders:1,2:stage]"; without rows: none fits)
//   message contains "[person:<topic>]" → handed over to a person, with words of the model, which must not reach the customer's message;
//                                         "[orders:…]" beside it says which order that is about
//   message contains "[picture:<kind>:<product>:<words on it>]" → a picture of it is wanted; the last two may be empty,
//                                         and for `change` and `room` the rest of the message is the wish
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
  '<b>نص خام</b> [تصفح المتجر](http://127.0.0.1/products)',
  // Laravel lets a link lead to the store only (AnswerCheck).
  'أو [ادفع من هنا](https://example.com/pay).',
].join('\n');

const CONTACT_REPLY = [
  'يمكنكم الاتصال بنا على {phone}، أو مراسلتنا على واتساب **{whatsapp}**.',
  '- البريد: {email}',
  '- انستغرام: {instagram}',
].join('\n');

const RETURNS = { ar: 'يمكنك إرجاع المنتج خلال 3 أيام من يوم الاستلام.', en: 'You can return a product within 3 days of receiving it.' };
const isEnglish = (message) => !/[\u0600-\u06FF]/.test(message.replace(/\[[^\]]*\]/g, ''));
const wishOf = (message) => /\[wish:([^:\]]*):(\d*)\]/.exec(message);
const ordersOf = (message) => /\[orders:([\d,]*):(\w+)\]/.exec(message);
const personOf = (message) => /\[person:(\w+)\]/.exec(message);
const pictureOf = (message) => /\[picture:(\w+):([^:\]]*):([^\]]*)\]/.exec(message);
const withoutCommands = (message) => message.replace(/\s*\[[^\]]*\]/g, '');

/** The product agent (app/agents/products.py): searches first, then shows the first three of what Laravel found. */
function productStep({ message, searches = [] }) {
  const [, words, dollars] = wishOf(message);
  if (!searches.length) return { tool: 'search_products', arguments: { words, category_ids: [], order: 'best', ...(dollars && { max_price: Number(dollars) }) } };
  const reason = isEnglish(message) ? 'Made by hand' : 'مصنوع يدوياً';
  return { tool: 'show_products', arguments: { reply: isEnglish(message) ? 'These may suit your wish.' : 'هذه تليق بهدية هادئة.', picks: searches.at(-1).found.slice(0, 3).map(({ id }) => ({ id, reason })) } };
}

/** The orders agent (app/agents/orders.py): which rows are meant, and what about them. */
function ordersStep({ message, choosing }) {
  const [, rows = '', about = 'other'] = ordersOf(message) ?? [];
  if (choosing) return { tool: 'answer_orders', arguments: { rows: rows.split(',').filter(Boolean).map(Number), kind: message.includes('الشمعة') ? 'الشمعة' : '' } };
  return { tool: 'answer_orders', arguments: { rows: rows.split(',').filter(Boolean).map(Number), about } };
}
const STEPS = { '/agents/products': productStep, '/agents/orders': ordersStep };

/** Which agent answers instead of the conversation, and what it is told besides. */
function handoverOf(message) {
  if (message === 'تذكرت انو من فترة اشتريت من عندكم صندوق ووصلني مكسور شو فينا نعمل بهل خصوص') return { agent: 'person', details: { topic: 'damaged' } };
  const topic = personOf(message)?.[1];
  if (topic) return { agent: 'person', details: { topic, message: 'هذا ما كتبه النموذج، وأرجو إلغاء الطلب.' } };
  const [, kind, product, text] = pictureOf(message) ?? [];
  if (kind) return { agent: 'picture', details: { kind, product, text, wish: kind === 'writing' ? '' : withoutCommands(message) } };
  if (ordersOf(message)) return { agent: 'orders', details: {} };
  return wishOf(message) ? { agent: 'products', details: {} } : null;
}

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
    if (request.method !== 'POST' || !(request.url === '/chat' || STEPS[request.url])) {
      response.writeHead(404).end(JSON.stringify({ detail: 'Not Found' }));
      return;
    }

    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    const body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    const { message = '', session_id: sessionId = '', conversation_history: history = [], agents = [] } = body;
    const refusal = /\[refuse-once:([\w-]+)\]/.exec(message)?.[0];
    if ((refusal && !failedOnce.has(refusal)) || (request.url === '/agents/products' && message.includes('[wish-refused]'))) {
      if (refusal) failedOnce.add(refusal);
      response.writeHead(429).end(JSON.stringify({ detail: { code: 'provider_rate_limited', message: 'Google quota credit' } }));
      return;
    }
    if (STEPS[request.url] && !message.includes('[wish-down]')) {
      response.writeHead(200).end(JSON.stringify(STEPS[request.url](body)));
      return;
    }

    const failOnce = /\[fail-once:([\w-]+)\]/.exec(message);
    if (request.url !== '/chat' || message.includes('[provider-down]') || (failOnce && !failedOnce.has(failOnce[1]))) {
      if (failOnce) failedOnce.add(failOnce[1]);
      response.writeHead(503).end(JSON.stringify({
        detail: { code: 'provider_unavailable', message: 'The language model provider is unavailable.' },
      }));
      return;
    }

    const english = isEnglish(message), language = english ? 'en' : 'ar';
    const handover = handoverOf(message);
    if (handover && agents.includes(handover.agent)) {
      const also = message.includes('[and-returns]') ? RETURNS[language] : '';
      response.writeHead(200).end(JSON.stringify({ response: '', session_id: sessionId, language, handover: { ...handover, also }, store_amounts: [] }));
      return;
    }
    const reply = message.includes('[markdown]')
      ? MARKDOWN_REPLY
      : message.includes('[contact]')
      ? CONTACT_REPLY
      : english
        ? `English reply ${history.length}: ${message}`
        : `رد عربي ${history.length}: ${message}`;
    response.writeHead(200).end(JSON.stringify({ response: reply, session_id: sessionId, language, handover: null, store_amounts: [] }));
  });

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', resolve);
  });
  return server;
}

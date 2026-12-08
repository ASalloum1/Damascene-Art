// A stand-in for ai-services/visual-search, so the customer e2e journeys run
// through the real Laravel bridge (POST /api/visual-search) and the real
// outbox sync, without DINOv2. It keeps an in-memory index of the image bytes
// that `php artisan product-images:sync-visual-search` sends, and answers a
// search by byte identity:
//
//   - bytes equal to indexed images  -> those images, best first (one card per product
//                                       after Laravel groups them)
//   - bytes of the unavailable fixture -> 503, like a crashed service
//   - anything else                    -> results: [] (below min_score)
//
// Every route requires the X-API-Key the backend is configured with.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';

export async function startVisualSearchStandIn({ port, apiKey, unavailableFixture }) {
  const unavailableHash = sha256(readFileSync(unavailableFixture));
  /** @type {Map<number, string>} product_images.id -> sha256 of its bytes */
  const index = new Map();

  const server = createServer(async (request, response) => {
    const url = new URL(request.url, `http://127.0.0.1:${port}`);
    response.setHeader('content-type', 'application/json');
    if (request.headers['x-api-key'] !== apiKey) {
      response.writeHead(401).end(JSON.stringify({ detail: 'invalid or missing X-API-Key' }));
      return;
    }

    if (request.method === 'DELETE' && url.pathname.startsWith('/api/v1/index/')) {
      const itemId = Number(url.pathname.split('/').pop());
      const removed = index.delete(itemId);
      response.writeHead(200).end(JSON.stringify({ item_id: itemId, removed, total_vectors: index.size, revision: Number(url.searchParams.get('revision') ?? 0), applied: true }));
      return;
    }

    if (request.method !== 'POST') {
      response.writeHead(404).end(JSON.stringify({ detail: 'not found' }));
      return;
    }

    const form = parseMultipart(await readBody(request), request.headers['content-type']);
    if (!form.file) {
      response.writeHead(422).end(JSON.stringify({ detail: 'file is required' }));
      return;
    }

    if (url.pathname === '/api/v1/index/add') {
      const itemId = Number(form.fields.item_id);
      index.set(itemId, sha256(form.file));
      response.writeHead(201).end(JSON.stringify({ item_id: itemId, indexed: true, total_vectors: index.size, revision: Number(form.fields.revision ?? 0), applied: true }));
      return;
    }

    if (url.pathname === '/api/v1/search') {
      const queryHash = sha256(form.file);
      if (queryHash === unavailableHash) {
        response.writeHead(503).end(JSON.stringify({ detail: 'Visual search service is not initialized.' }));
        return;
      }
      const results = [...index.entries()]
        .filter(([, hash]) => hash === queryHash)
        .map(([itemId]) => itemId)
        .sort((left, right) => left - right)
        .map((itemId, position) => ({ item_id: itemId, score: Number((0.97 - position * 0.04).toFixed(2)), rank: position + 1 }));
      response.writeHead(200).end(JSON.stringify({ query_processed: true, results_count: results.length, results, response_time_ms: 1, min_score: 0.3 }));
      return;
    }

    response.writeHead(404).end(JSON.stringify({ detail: 'not found' }));
  });

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', resolve);
  });

  return {
    url: `http://127.0.0.1:${port}`,
    indexedCount: () => index.size,
    close: () => new Promise((resolve) => server.close(() => resolve())),
  };
}

function sha256(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

async function readBody(request) {
  const chunks = [];
  for await (const chunk of request) chunks.push(chunk);
  return Buffer.concat(chunks);
}

// Minimal multipart/form-data reader: text fields plus the part named "file".
function parseMultipart(body, contentType = '') {
  const boundary = /boundary="?([^";]+)"?/i.exec(contentType)?.[1];
  const result = { fields: {}, file: null };
  if (!boundary) return result;

  const delimiter = Buffer.from(`--${boundary}`);
  let start = body.indexOf(delimiter);
  while (start !== -1) {
    const next = body.indexOf(delimiter, start + delimiter.length);
    if (next === -1) break;
    const part = body.subarray(start + delimiter.length + 2, next - 2); // skip CRLF after delimiter and before the next one
    const headerEnd = part.indexOf('\r\n\r\n');
    if (headerEnd !== -1) {
      const headers = part.subarray(0, headerEnd).toString('utf8');
      const name = /name="([^"]+)"/i.exec(headers)?.[1];
      const content = part.subarray(headerEnd + 4);
      if (name === 'file') result.file = content;
      else if (name) result.fields[name] = content.toString('utf8');
    }
    start = next;
  }
  return result;
}

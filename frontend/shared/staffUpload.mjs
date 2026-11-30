import { createStaffClient } from './staffSession.mjs';

const uploadProgress = Symbol('staffUploadProgress');

export function createStaffUpload({ origin, baseUrl = '', cookie, fetcher, xhr, identity }) {
  const client = createStaffClient({
    origin,
    baseUrl,
    cookie,
    identity,
    fetcher: (url, init) => {
      if (init.method !== 'POST') return fetcher(url, init);
      return new Promise((resolve, reject) => {
        const request = xhr();
        const signal = init.signal;
        const onProgress = init[uploadProgress];
        const cleanup = () => signal?.removeEventListener('abort', abort);
        const abort = () => request.abort();
        if (signal?.aborted) { reject(signal.reason); return; }
        signal?.addEventListener('abort', abort, { once: true });
        request.open(init.method, url);
        request.withCredentials = true;
        init.headers.forEach((value, name) => request.setRequestHeader(name, value));
        try { onProgress?.({ loaded: 0, total: 0, percent: 0 }); } catch { /* Consumer callbacks must not interrupt an upload. */ }
        request.upload.onprogress = (event) => {
          if (!event.lengthComputable) return;
          try { onProgress?.({ loaded: event.loaded, total: event.total, percent: event.total ? Math.round(event.loaded * 100 / event.total) : 0 }); } catch { /* Consumer callbacks must not interrupt an upload. */ }
        };
        request.onload = () => {
          cleanup();
          const headers = new Headers();
          const contentType = request.getResponseHeader('content-type');
          if (contentType) headers.set('content-type', contentType);
          resolve(new Response(request.responseText || null, { status: request.status, headers }));
        };
        request.onerror = () => { cleanup(); reject(new TypeError('Upload failed.')); };
        request.onabort = () => { cleanup(); reject(signal?.reason ?? new DOMException('Aborted', 'AbortError')); };
        request.send(init.body);
      });
    },
  });
  return (path, body, onProgress, signal) => client.request(path, {
    method: 'POST', body, signal, [uploadProgress]: onProgress,
  });
}

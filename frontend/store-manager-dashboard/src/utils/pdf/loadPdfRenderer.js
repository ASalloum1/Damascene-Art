let rendererPromise;

export function loadPdfRenderer() {
  if (!rendererPromise) {
    rendererPromise = (async () => {
      if (typeof globalThis.Buffer === 'undefined') {
        const { Buffer } = await import('buffer');
        globalThis.Buffer = Buffer;
      }

      return import('@react-pdf/renderer');
    })();
  }

  return rendererPromise;
}

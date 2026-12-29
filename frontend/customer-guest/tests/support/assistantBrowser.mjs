/** A fresh store per tab or browser in the assistant unit tests. */
export function storage() {
  const kept = new Map();
  return { getItem: (key) => kept.get(key) ?? null, setItem: (key, value) => kept.set(key, value), removeItem: (key) => kept.delete(key) };
}

export function assistantBrowser() {
  globalThis.localStorage = storage();
  globalThis.sessionStorage = storage();
  globalThis.window ??= globalThis;
  globalThis.document ??= { documentElement: { lang: 'ar' }, cookie: 'XSRF-CUSTOMER=token' };
  globalThis.matchMedia ??= () => ({ matches: true, addEventListener() {} });
  globalThis.requestAnimationFrame ??= (step) => setTimeout(() => step(performance.now()), 1);
  globalThis.cancelAnimationFrame ??= clearTimeout;
  Object.defineProperty(globalThis, 'navigator', { value: { onLine: true }, configurable: true });
}

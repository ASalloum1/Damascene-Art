import type { Stroke } from './photo';

// What the customer has begun and not sent yet, kept on this device: a reload or a wrong press never costs the photo.
export type Draft = { photo: Blob; width: number; height: number; strokes: Stroke[]; note: string };
const base = () => new Promise<IDBDatabase>((done, fail) => { const ask = indexedDB.open('damascene-repair', 1); ask.onupgradeneeded = () => ask.result.createObjectStore('draft'); ask.onsuccess = () => done(ask.result); ask.onerror = () => fail(ask.error); });
async function act<T>(mode: IDBTransactionMode, what: (store: IDBObjectStore) => IDBRequest<T>) {
  const db = await base();
  try { return await new Promise<T>((done, fail) => { const ask = what(db.transaction('draft', mode).objectStore('draft')); ask.onsuccess = () => done(ask.result); ask.onerror = () => fail(ask.error); }); } finally { db.close(); }
}
const lost = (error: unknown) => { console.warn('draft: this browser keeps nothing', error); return undefined; };
export const keptDraft = (user: number) => act<Draft | undefined>('readonly', (store) => store.get(user)).catch(lost);
export const keepDraft = (user: number, draft: Draft) => act('readwrite', (store) => store.put(draft, user)).catch(lost);
export const dropDraft = (user: number) => act('readwrite', (store) => store.delete(user)).catch(lost);

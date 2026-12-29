import { useEffect, useRef, useState, type ChangeEvent, type DragEvent, type MouseEvent, type RefObject } from 'react';
import { useSearchParams } from 'react-router';
import { ApiError, errorText } from '../lib/answer';
import { shop, type Piece } from '../lib/api';
import { primeCsrf } from '../lib/customer';
import { useLang } from '../lib/lang';
import { freshen, mine, put, reload, useLoad } from '../lib/load';
import { calm } from '../lib/near';
import { useSession } from '../lib/session';
import { useTitle } from '../lib/title';
import { useToast } from '../lib/toast';
import { handOverScene } from '../requests/scene';
import { draftOf, keepDraft, LONGEST, type Draft } from './draft';
import { dayFull, fullText, lastScenes, lengthOf, makeScene, markUsed, missing, MOST, PHOTO_TYPES, photoProblem, refusedAt, saveScene, sceneError, type Scene, type Wrong } from './scenes';
import { SCENE } from './words';

/** Seconds between two scenes. */
const PAUSE = 5;
/** A scene that the customer left while it was made is asked for this often. */
const ASK_AGAIN = 5_000;
/** After this time a scene takes longer than usual. */
const SLOW = 60_000;

/** Counts the seconds until the next scene may be asked for. */
function usePause() {
  const [left, setLeft] = useState(0), counting = left > 0;
  useEffect(() => {
    if (!counting) return;
    const timer = setInterval(() => setLeft((seconds) => Math.max(0, seconds - 1)), 1000);
    return () => clearInterval(timer);
  }, [counting]);
  return { left, start: () => setLeft(PAUSE) };
}

/** Whether something has gone on for longer than `after` milliseconds. */
function useLongerThan(after: number, going: boolean) {
  const [longer, setLonger] = useState(false);
  useEffect(() => {
    if (!going) return;
    const timer = setTimeout(() => setLonger(true), after);
    return () => { clearTimeout(timer); setLonger(false); };
  }, [after, going]);
  return longer;
}

export type SceneMaking = {
  /** The product of the shop that the scene shows. `bringing`: the address names one (`?product=42`), and it is on its way. */
  piece: Piece | null; bringing: boolean;
  /** The customer chooses it (useShopProducts). `pick` closes the choice too. */
  choosing: { pick: (product: Piece) => void; cancel: () => void } | null; choose: () => void;
  /** The customer's photo of the place. `placeLost`: a reload took it. */
  place: File | null; placeLost: boolean;
  /** For an <input type="file">. A photo the rules refuse is not taken: the one before it stays, and `problems.place` says why. */
  fileInput: { type: 'file'; accept: string; onChange: (event: ChangeEvent<HTMLInputElement>) => void };
  /** For what a photo of the place may be dropped on, and whether one is held over it. */
  drop: { onDragOver: (event: DragEvent) => void; onDragLeave: (event: DragEvent) => void; onDrop: (event: DragEvent) => void }; over: boolean;
  /** The chosen file is no picture that a browser can show, whatever its name says. */
  placeBroken: () => void;
  /** Where in the place, in the customer's words, or nothing. A little more than `most` can be written, so that a pasted text is not cut without a word. */
  description: string; describe: (text: string) => void; used: number; most: number; atMost: number;
  /** What is wrong, each said beside its own slot. */
  problems: { [slot in keyof Wrong]?: string };
  /** Makes the scene, or says what is still missing and moves the focus there. Does nothing while `busy` or while `wait` counts. */
  make: () => void;
  /** The scene is being made. Nothing may be changed. */
  busy: boolean;
  /** Seconds until the next one may be asked for, 0 when it may. */
  wait: number;
  /** The pictures of the day are used up: the sentence that says so, and when the next one is possible. Null while there are some. */
  full: string | null;
  /** The customer left while a scene was made, or the connection was lost, and it is not here yet. A new one may be asked for. */
  arriving: boolean;
  /** Why no scene came, when it is about none of the slots. */
  failure: string | null;
  /** For one `role="status"` that is always there: that the scene is being made, that it is ready. */
  news: string;
  /** The scene to look at: the one just made, or one of the last. */
  scene: Scene | null; show: (scene: Scene) => void;
  save: () => void;
  /** For the link from a scene to a custom order of its product: the scene goes along. */
  order: (event: MouseEvent) => void;
  /** Another place for `piece`, the product of the scene, which may not be the chosen one. */
  another: (piece: Piece | null) => void;
  /** The last scenes of this customer, the newest first, three at most. The one just made is among them. */
  last: { state: 'loading' | 'failed' | 'ready'; all: Scene[]; problem: string | null; retry: () => void };
  /** For the controls that choose the product and the photo of the place, for the field of the text, and for what holds the scene: it comes into sight when a scene is asked for or shown again. */
  chooser: RefObject<HTMLButtonElement | null>; taker: RefObject<HTMLButtonElement | null>; field: RefObject<HTMLTextAreaElement | null>; answer: RefObject<HTMLElement | null>;
};

/** A picture of a product in the customer's own place. Behind sign-in. Sets the browser's title. */
export function useScene(): SceneMaking {
  const { lang } = useLang(), words = SCENE[lang], say = useToast();
  const customer = useSession().user?.id ?? 0;
  const [draft, setDraft] = useState(() => draftOf(customer));
  const [wrong, setWrong] = useState<Wrong>({}), [failed, setFailed] = useState<{ error: unknown } | null>(null);
  const [step, setStep] = useState<'idle' | 'busy' | 'done'>('idle');
  const [choosing, setChoosing] = useState(false), [over, setOver] = useState(false);
  const pause = usePause(), running = useRef<AbortController | null>(null);
  const chooser = useRef<HTMLButtonElement>(null), taker = useRef<HTMLButtonElement>(null), field = useRef<HTMLTextAreaElement>(null), answer = useRef<HTMLElement>(null);
  const { piece, place, description, scene, making } = draft, busy = step === 'busy';
  // A scene that was finished after the customer left is in this list too, so it is asked for on every visit.
  const key = mine('scenes'), last = useLoad(key, lastScenes, 0), newest = last.data?.all[0], full = last.data?.full ?? null;
  const change = (fields: Partial<Draft>) => setDraft((now) => ({ ...now, ...fields }));

  useTitle(words.documentTitle);
  useEffect(() => { keepDraft(customer, draft); }, [customer, draft]);
  useEffect(() => { primeCsrf().catch(() => { /* the request itself asks again */ }); }, []);
  useEffect(() => () => running.current?.abort(), []);

  // A product's page names its product in the address. Once it is here the address forgets it, so a reload keeps a later choice.
  const [query, setQuery] = useSearchParams(), asked = Number(query.get('product')) || null;
  const { data: brought, error: notBrought } = useLoad(asked ? `piece:${asked}` : null, () => shop.piece(asked!));
  useEffect(() => {
    if (!asked || (!brought && !notBrought)) return;
    /* eslint-disable react-hooks/set-state-in-effect -- the answer goes into the draft once, together with the change of the address */
    if (brought) setDraft((now) => ({ ...now, piece: brought }));
    setWrong((now) => ({ ...now, product: brought ? undefined : notBrought instanceof ApiError && [404, 422].includes(notBrought.status) ? 'productGone' : 'productFailed' }));
    /* eslint-enable react-hooks/set-state-in-effect */
    setQuery((now) => { now.delete('product'); return now; }, { replace: true, preventScrollReset: true });
  }, [asked, brought, notBrought, setQuery]);

  const arriving = making !== null && !busy, since = arriving ? making.since : null;
  // Another tab may have asked for a different picture in the meantime.
  const arrived = arriving && last.data?.all.find((one) => one.id > making.before
    && one.product === (making.product ?? piece?.id) && one.prompt === (making.prompt ?? description.trim()));
  if (arrived) { change({ making: null, scene: arrived }); setStep('done'); setFailed(null); }
  useEffect(() => {
    if (since === null || !key) return;
    const timer = setInterval(() => { if (Date.now() - since > LONGEST) setDraft((now) => ({ ...now, making: null })); else freshen(key); }, ASK_AGAIN);
    return () => clearInterval(timer);
  }, [since, key]);
  // The time that is left is said in minutes, and one day it is over.
  const dayOver = full !== null, slow = useLongerThan(SLOW, busy);
  useEffect(() => {
    if (!dayOver || !key) return;
    const timer = setInterval(() => freshen(key), 60_000);
    return () => clearInterval(timer);
  }, [dayOver, key]);

  /** A slot was changed: what was said about it, and about the last attempt, is over. */
  const settle = (slot?: keyof Wrong) => { setFailed(null); if (slot) setWrong((now) => ({ ...now, [slot]: undefined })); };
  const takePlace = (file: File | undefined) => {
    if (!file || busy) return;
    const problem = photoProblem(file);
    if (problem) { setWrong((now) => ({ ...now, place: problem })); return; }
    change({ place: file, placeLost: false });
    settle('place');
  };
  /** Says what is wrong with the slots, and moves the focus to the first of them. */
  const pointAt = (slots: Wrong) => { setWrong(slots); (slots.product ? chooser : slots.place ? taker : field).current?.focus(); };
  // On a phone the scene can be out of sight.
  const look = () => answer.current?.scrollIntoView({ block: 'nearest', behavior: calm() ? 'auto' : 'smooth' });

  const make = async () => {
    if (busy || pause.left || full || running.current) return;
    setFailed(null);
    const lacks = missing(draft);
    if (!piece || !place || lacks.description) { pointAt(lacks); return; }
    const leaving = new AbortController(), { signal } = leaving, pressed = document.activeElement;
    running.current = leaving;
    setWrong({});
    setStep('busy');
    pause.start();
    look();
    const before = newest?.id ?? (last.data ? 0 : null);
    change({ making: before === null ? null : { since: Date.now(), before, product: piece.id, prompt: description.trim() } });
    try {
      const made = await makeScene(piece, place, description, signal);
      change({ scene: made, making: null });
      setStep('done');
      if (key) void reload(key);
    } catch (error) {
      if (signal.aborted) return;
      if (!(error instanceof ApiError && error.code === 'scene.down')) console.error('useScene.make: the scene was not made', { product: piece.id }, error);
      // The server can finish after a disconnect. Look for the saved picture as after leaving.
      if (!(error instanceof TypeError) && !(error instanceof ApiError && error.code === 'scene.in_progress')) change({ making: null });
      setStep('idle');
      const slots = refusedAt(error), over = dayFull(error);
      if (over && key && put<Awaited<ReturnType<typeof lastScenes>>>(key, (now) => ({ ...now, full: over }))) return;
      if (!slots) setFailed({ error });
      // Not away from something else that the customer went to in the meantime.
      else if ([pressed, document.body].includes(document.activeElement)) pointAt(slots);
      else setWrong(slots);
    } finally {
      if (running.current === leaving) running.current = null;
    }
  };

  // A scene that this tab has kept since before scenes named their product: the list knows it.
  const shown = scene && { ...scene, product: scene.product ?? last.data?.all.find(({ id }) => id === scene.id)?.product ?? null };
  const said = (slot: keyof Wrong) => { const name = wrong[slot]; return name && words[name]; };
  return {
    piece, bringing: asked !== null && !brought && !notBrought,
    choosing: choosing ? { pick: (next) => { change({ piece: next }); settle('product'); setChoosing(false); }, cancel: () => setChoosing(false) } : null, choose: () => { if (!busy) setChoosing(true); },
    place, placeLost: draft.placeLost,
    fileInput: { type: 'file', accept: PHOTO_TYPES, onChange: ({ target }) => { const file = target.files?.[0]; target.value = ''; takePlace(file); } },
    drop: {
      onDragOver: (event) => { event.preventDefault(); if (!busy) setOver(true); },
      onDragLeave: (event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOver(false); },
      onDrop: (event) => { event.preventDefault(); setOver(false); takePlace(event.dataTransfer.files[0]); },
    }, over,
    placeBroken: () => { if (busy) return; change({ place: null }); setWrong((now) => ({ ...now, place: 'placeRefused' })); },
    description, describe: (text) => { if (busy) return; change({ description: text }); settle('description'); }, used: lengthOf(description), most: MOST, atMost: MOST + 100,
    problems: { product: said('product'), place: said('place'), description: said('description') },
    make: () => void make(), busy, wait: busy ? 0 : pause.left, full: full && fullText(full, lang), arriving,
    failure: failed && sceneError(failed.error, lang),
    news: busy ? (slow ? words.slow : `${words.making} ${words.howLong}`) : arriving ? words.stillMaking : step === 'done' ? words.ready : '',
    scene: shown, show: (next) => { change({ scene: next }); setStep((now) => (now === 'done' ? 'idle' : now)); settle(); look(); },
    save: () => { if (scene) saveScene(scene).catch((error: unknown) => { console.error('useScene.save: the scene did not arrive', { scene: scene.id }, error); say({ text: words.saveFailed, kind: 'error' }); }); },
    // Another tab does not get what this one keeps, and here it would wait for an order that has nothing to do with it.
    order: ({ button, metaKey, ctrlKey, shiftKey, altKey }) => { if (!shown?.product || button || metaKey || ctrlKey || shiftKey || altKey) return; handOverScene({ address: shown.address, product: shown.product }); markUsed(shown); },
    another: (of) => { if (of) { change({ piece: of }); settle('product'); } taker.current?.focus(); },
    last: { state: last.data ? 'ready' : last.failed ? 'failed' : 'loading', all: last.data?.all ?? [], problem: last.data || !last.failed ? null : errorText(last.error, lang), retry: last.retry },
    chooser, taker, field, answer,
  };
}

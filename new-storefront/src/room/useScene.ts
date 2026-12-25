import { useEffect, useRef, useState, type ChangeEvent, type DragEvent, type RefObject } from 'react';
import { useNavigate } from 'react-router';
import { ApiError, errorText } from '../lib/answer';
import { primeCsrf } from '../lib/customer';
import { nameOf, useLang } from '../lib/lang';
import { freshen, mine, reload, useLoad } from '../lib/load';
import { calm } from '../lib/near';
import { useSession } from '../lib/session';
import { useTitle } from '../lib/title';
import { useToast } from '../lib/toast';
import { handOverScene } from '../requests/scene';
import { lastScenes, lengthOf, makeScene, markUsed, MOST, PHOTO_TYPES, photoProblem, pieceImage, saveScene, sceneError, type Scene, type Source } from './scenes';
import { SCENE } from './words';

/** Seconds between two scenes. */
const PAUSE = 5;
/** A scene that the customer left while it was made is asked for this often, and for as long as the server may take. */
const ASK_AGAIN = 10_000, LONGEST = 180_000;

/** `making`: since when the server works on a scene, and the newest scene there was before it. */
type Draft = { source: Source | null; description: string; scene: Scene | null; making: { since: number; before: number } | null };
const EMPTY: Draft = { source: null, description: '', scene: null, making: null };
/** What each customer chose and wrote, until this tab is closed: another page and back does not lose it. */
const drafts = new Map<number, Draft>();
const KEPT = 'damascene.scene.draft.v1.';
/** A reload loses only a photo from the device: a phone can drop the page while the customer chooses one. */
function keep(customer: number, draft: Draft) {
  drafts.set(customer, draft);
  try { sessionStorage.setItem(`${KEPT}${customer}`, JSON.stringify({ ...draft, source: draft.source && 'piece' in draft.source ? draft.source : null })); } catch { /* without storage only a reload loses it */ }
}
function keptOf(customer: number): Draft {
  let kept = drafts.get(customer);
  try { kept ??= { ...EMPTY, ...JSON.parse(sessionStorage.getItem(`${KEPT}${customer}`) ?? '{}') as Partial<Draft> }; } catch { /* nothing was kept there */ }
  if (!kept) return EMPTY;
  return kept.making && Date.now() - kept.making.since > LONGEST ? { ...kept, making: null } : kept;
}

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

/** What is wrong, as the name of its words or as the failed request, so that it follows a change of language. */
type Troubles = { photo?: 'photoMissing' | 'photoType' | 'photoSize' | 'productGone'; description?: 'descriptionMissing' | 'descriptionTooLong'; failed?: 'productPhotoFailed' | { error: unknown } };

export type SceneMaking = {
  /** The one photo the scene is made from: a file of the customer, or a product of the shop. */
  source: Source | null;
  /** The product's name, or the file's. */
  sourceName: string | null;
  /** For an <input type="file">. A photo the rules refuse is not taken: the one before it stays, and `problems.photo` says why. */
  fileInput: { type: 'file'; accept: string; onChange: (event: ChangeEvent<HTMLInputElement>) => void };
  /** For whatever a photo may be dropped on, and whether one is held over it. */
  drop: { onDragOver: (event: DragEvent) => void; onDragLeave: (event: DragEvent) => void; onDrop: (event: DragEvent) => void }; over: boolean;
  /** Takes the photo away. The focus goes to `chooser`. */
  removeSource: () => void;
  /** The customer chooses a product of the shop as the photo (useShopProducts). `pick` closes the choice too. */
  choosing: { pick: (product: Extract<Source, { piece: unknown }>['piece']) => void; cancel: () => void } | null; choose: () => void;
  /** The place, in the customer's words. A little more than `most` can be written, so that a pasted text is not cut without a word. */
  description: string; describe: (text: string) => void; used: number; most: number; atMost: number;
  problems: { photo?: string; description?: string };
  /** Makes the scene, or says what is still missing and moves the focus there. Does nothing while `busy` or while `wait` counts. */
  make: () => void;
  /** Everything is there: a press of the button makes a scene now. */
  ready: boolean;
  /** The scene is being made. Nothing may be changed. */
  busy: boolean;
  /** Seconds until the next one may be asked for, 0 when it may. */
  wait: number;
  /** The customer left while a scene was made, and it is not here yet. A new one may be asked for. */
  arriving: boolean;
  /** Why no scene came. */
  failure: string | null;
  /** For one `role="status"` that is always there: that the scene is being made, that it is ready. */
  news: string;
  /** The scene to look at: the one just made, or one of the last. */
  scene: Scene | null; show: (scene: Scene) => void;
  save: () => void;
  /** Takes the scene and its description into a custom order. */
  order: () => void;
  /** The last scenes of this customer, the newest first, three at most. The one just made is among them. */
  last: { state: 'loading' | 'failed' | 'ready'; all: Scene[]; problem: string | null; retry: () => void };
  /** For the control that chooses the photo, for the field of the description, and for what holds the scene: it comes into sight when a scene is asked for or shown again. */
  chooser: RefObject<HTMLButtonElement | null>; field: RefObject<HTMLTextAreaElement | null>; place: RefObject<HTMLElement | null>;
};

/** A picture of a product in a place that the customer describes. Behind sign-in. Sets the browser's title. */
export function useScene(): SceneMaking {
  const { lang } = useLang(), words = SCENE[lang], say = useToast(), go = useNavigate();
  const customer = useSession().user?.id ?? 0;
  const [draft, setDraft] = useState(() => keptOf(customer));
  const [troubles, setTroubles] = useState<Troubles>({});
  const [step, setStep] = useState<'idle' | 'busy' | 'done'>('idle');
  const [choosing, setChoosing] = useState(false), [over, setOver] = useState(false);
  const pause = usePause(), running = useRef<AbortController | null>(null);
  const chooser = useRef<HTMLButtonElement>(null), field = useRef<HTMLTextAreaElement>(null), place = useRef<HTMLElement>(null);
  const { source, description, scene, making } = draft, busy = step === 'busy', used = lengthOf(description);
  // A scene that was finished after the customer left is in this list too, so it is asked for on every visit.
  const key = mine('scenes'), last = useLoad(key, lastScenes, 0), newest = last.data?.[0];
  const change = (fields: Partial<Draft>) => setDraft((now) => ({ ...now, ...fields }));

  useTitle(words.documentTitle);
  useEffect(() => { keep(customer, draft); }, [customer, draft]);
  useEffect(() => { primeCsrf().catch(() => { /* the request itself asks again */ }); }, []);
  useEffect(() => () => running.current?.abort(), []);

  const arriving = making !== null && !busy, since = arriving ? making.since : null;
  if (arriving && newest && newest.id > making.before) { change({ making: null, scene: newest }); setStep('done'); }
  useEffect(() => {
    if (since === null || !key) return;
    const timer = setInterval(() => { if (Date.now() - since > LONGEST) setDraft((now) => ({ ...now, making: null })); else freshen(key); }, ASK_AGAIN);
    return () => clearInterval(timer);
  }, [since, key]);

  const settle = (...names: (keyof Troubles)[]) => setTroubles((now) => Object.fromEntries(Object.entries(now).filter(([name]) => name !== 'failed' && !names.includes(name as keyof Troubles))));
  const take = (next: Source | null) => { change({ source: next }); settle('photo'); };
  const takeFile = (file: File | undefined) => {
    if (!file || busy) return;
    const problem = photoProblem(file);
    if (problem) setTroubles((now) => ({ ...now, photo: problem }));
    else take({ file });
  };
  // On a phone the scene can be out of sight.
  const look = () => place.current?.scrollIntoView({ block: 'nearest', behavior: calm() ? 'auto' : 'smooth' });

  const make = async () => {
    if (busy || pause.left || running.current) return;
    if (!source || !used || used > MOST) {
      setTroubles({ ...(!source && { photo: 'photoMissing' }), ...(!used ? { description: 'descriptionMissing' } : used > MOST && { description: 'descriptionTooLong' }) });
      (source ? field : chooser).current?.focus();
      return;
    }
    const leaving = new AbortController(), { signal } = leaving;
    running.current = leaving;
    setTroubles({});
    setStep('busy');
    look();
    let sent = false;
    try {
      const image = 'file' in source ? source.file : await pieceImage(source.piece.id, signal);
      signal.throwIfAborted();
      pause.start(); // A product whose photo did not arrive costs no waiting.
      sent = true;
      const before = newest?.id ?? (last.data ? 0 : null);
      change({ making: before === null ? null : { since: Date.now(), before } });
      const made = await makeScene(source, image, description, signal);
      change({ scene: made, making: null });
      setStep('done');
      if (key) void reload(key);
    } catch (error) {
      if (signal.aborted) return;
      const gone = !sent && error instanceof ApiError && [404, 422].includes(error.status);
      console.error('useScene: the scene was not made', { product: 'piece' in source ? source.piece.id : null, sent }, error);
      change({ making: null });
      setStep('idle');
      setTroubles(gone ? { photo: 'productGone' } : { failed: sent ? { error } : 'productPhotoFailed' });
    } finally {
      if (running.current === leaving) running.current = null;
    }
  };

  const { photo, description: wrong, failed } = troubles;
  return {
    source, sourceName: source && ('piece' in source ? nameOf(source.piece, lang) : source.file.name),
    fileInput: { type: 'file', accept: PHOTO_TYPES, onChange: ({ target }) => { const file = target.files?.[0]; target.value = ''; takeFile(file); } },
    drop: {
      onDragOver: (event) => { if (busy) return; event.preventDefault(); setOver(true); },
      onDragLeave: (event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOver(false); },
      onDrop: (event) => { event.preventDefault(); setOver(false); takeFile(event.dataTransfer.files[0]); },
    }, over,
    removeSource: () => { if (busy) return; take(null); chooser.current?.focus(); },
    choosing: choosing ? { pick: (piece) => { take({ piece }); setChoosing(false); }, cancel: () => setChoosing(false) } : null, choose: () => { if (!busy) setChoosing(true); },
    description, describe: (text) => { if (busy) return; change({ description: text }); settle('description'); }, used, most: MOST, atMost: MOST + 100,
    problems: { ...(photo && { photo: words[photo] }), ...(wrong && { description: wrong === 'descriptionTooLong' ? words.descriptionTooLong(MOST) : words[wrong] }) },
    make: () => void make(), ready: !busy && !pause.left && source !== null && used > 0 && used <= MOST, busy, wait: busy ? 0 : pause.left, arriving,
    failure: !failed ? null : typeof failed === 'string' ? words[failed] : sceneError(failed.error, lang),
    news: busy ? `${words.making} ${words.howLong}` : arriving ? words.stillMaking : step === 'done' ? words.ready : '',
    scene, show: (next) => { change({ scene: next }); setStep((now) => (now === 'done' ? 'idle' : now)); settle(); look(); },
    save: () => { if (scene) saveScene(scene).catch((error: unknown) => { console.error('useScene.save: the scene did not arrive', { scene: scene.id }, error); say({ text: words.saveFailed, kind: 'error' }); }); },
    order: () => { if (!scene) return; handOverScene(scene.id, { url: scene.address, prompt: scene.prompt }); markUsed(scene); void go('/custom-order'); },
    last: { state: last.data ? 'ready' : last.failed ? 'failed' : 'loading', all: last.data ?? [], problem: last.data || !last.failed ? null : errorText(last.error, lang), retry: last.retry },
    chooser, field, place,
  };
}

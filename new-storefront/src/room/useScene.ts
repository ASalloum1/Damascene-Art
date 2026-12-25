import { useEffect, useRef, useState } from 'react';
import { primeCsrf } from '../lib/customer';
import { mine, reload, useLoad } from '../lib/load';
import { lastScenes, makeScene, MOST, photoProblem, pieceImage, type Scene, type Source } from './scenes';

const PAUSE = 5;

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

/** What went wrong: the name of a sentence of the page, or the failed request, worded while it is shown. */
export type Trouble = 'imageType' | 'imageSize' | 'catalogImageFailed' | { error: unknown };

export function useScene() {
  const [source, setSource] = useState<Source | null>(null);
  const [prompt, setPrompt] = useState('');
  const [scene, setScene] = useState<Scene | null>(null);
  const [busy, setBusy] = useState(false);
  const [trouble, setTrouble] = useState<Trouble | null>(null);
  const pause = usePause();
  const running = useRef<AbortController | null>(null);
  // A scene that was finished after the customer left is in this list too, so it is asked for on every visit.
  const key = mine('scenes'), last = useLoad(key, lastScenes, 0);

  useEffect(() => { primeCsrf().catch(() => { /* the request itself asks again */ }); }, []);
  useEffect(() => () => running.current?.abort(), []);

  const choose = (next: Source | null) => { setSource(next); setTrouble(next && 'file' in next ? photoProblem(next.file) : null); };
  const show = (next: Scene) => { setScene(next); setTrouble(null); };
  const ready = !busy && !pause.left && source !== null && prompt.length > 0 && prompt.length <= MOST;

  const generate = async () => {
    if (!ready || running.current) return;
    const problem = 'file' in source ? photoProblem(source.file) : null;
    if (problem) { setTrouble(problem); return; }
    const leaving = new AbortController(), { signal } = leaving;
    running.current = leaving;
    setTrouble(null);
    setBusy(true);
    let sent = false;
    try {
      const image = 'file' in source ? source.file : await pieceImage(source.piece.id, signal);
      signal.throwIfAborted();
      pause.start(); // A product whose photo did not arrive costs no waiting.
      sent = true;
      const made = await makeScene(source, image, prompt, signal);
      setScene(made);
      if (key) void reload(key);
    } catch (error) {
      if (signal.aborted) return;
      console.error('useScene: the scene was not made', error);
      setTrouble(sent ? { error } : 'catalogImageFailed');
    } finally {
      if (running.current === leaving) { running.current = null; setBusy(false); }
    }
  };
  return { source, choose, prompt, setPrompt, scene, show, busy, trouble, wait: pause.left, ready, generate, last };
}

import { useEffect, useRef, useState, type ComponentType } from 'react';
import { useLocation } from 'react-router';
import { customerSession } from '../lib/customer';
import { useLang } from '../lib/lang';
import { useWayBack } from '../lib/places';
import { useToast } from '../lib/toast';
import { closeAssistant, openAssistant, useAssistantOpen } from './open';
import { wordsOf } from './words';

const SEEN = 'damascene.chatbot.seenFab';
const seen = () => { try { return Boolean(localStorage.getItem(SEEN)); } catch { return true; } };
/** Nothing may stand in the way of paying, or over a request that is being written. The way in words, in the footer, is on these pages too. */
const AWAY = new Set(['/checkout', '/confirmation', '/custom-order', '/repair']);

/**
 * The way to the assistant, on every page. Its window and the conversation load when somebody first asks for them: `load`
 * brings the component, and `Window` is there once it has come. Another page starts without the window in front of it,
 * but who left the conversation to sign in finds it open when they are back.
 */
export function useAssistant(load: () => Promise<ComponentType>) {
  const { lang } = useLang(), words = wordsOf(lang), say = useToast(), open = useAssistantOpen(), { pathname } = useLocation();
  const [Window, setWindow] = useState<ComponentType | null>(null), [met, setMet] = useState(seen);
  useEffect(() => {
    if (!open) return;
    try { localStorage.setItem(SEEN, '1'); } catch { /* it greets again next time */ }
    if (Window) return;
    let gone = false;
    load().then((loaded) => { if (!gone) setWindow(() => loaded); }, (error: unknown) => {
      console.error('useAssistant: the window did not load', error);
      if (gone) return;
      closeAssistant();
      say({ text: words.errors.server, kind: 'error' });
    });
    return () => { gone = true; };
  }, [open, Window, load, say, words]);
  const { chat = false } = useWayBack(), left = useRef(false);
  useEffect(() => {
    if (left.current && customerSession().user) openAssistant();
    return closeAssistant;
  }, [pathname]);
  useEffect(() => { left.current = chat; }, [pathname, chat]); // after the one above, which asks about the page before
  return {
    words, open,
    /** Somebody asked, and its window is still on its way. */
    loading: open && !Window,
    Window: open ? Window : null,
    toggle: () => { setMet(true); openAssistant(!open); },
    /** False on the pages the button stays away from. */
    offered: !AWAY.has(pathname),
    /** Nobody has opened the assistant in this browser yet. */
    unknown: !met && !open,
  };
}

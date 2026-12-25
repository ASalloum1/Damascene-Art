import { MessageCircleQuestionMark } from 'lucide-react';
import { useEffect, useState, type ComponentType } from 'react';
import { useLocation } from 'react-router';
import { useLang } from '../lib/lang';
import { useToast } from '../lib/toast';
import { closeAssistant, openAssistant, useAssistantOpen } from './open';
import '../styles/assistant.css';

const SEEN = 'damascene.chatbot.seenFab';
const seen = () => { try { return Boolean(localStorage.getItem(SEEN)); } catch { return true; } };
/** Nothing may stand in the way of paying. */
const HIDDEN = new Set(['/checkout', '/confirmation']);

/** The button of the assistant on every page, and its window. The window and the conversation load when somebody asks for them. */
export function Assistant() {
  const { t } = useLang(), say = useToast(), open = useAssistantOpen(), { pathname } = useLocation();
  const [Window, setWindow] = useState<ComponentType | null>(null), [fresh, setFresh] = useState(() => !seen());
  useEffect(() => {
    if (!open) return;
    try { localStorage.setItem(SEEN, '1'); } catch { /* it greets again next time */ }
    if (Window) return;
    let gone = false;
    import('./Chat').then(({ Chat }) => { if (!gone) setWindow(() => Chat); }, (error: unknown) => {
      console.error('Assistant: its window did not load', error);
      if (gone) return;
      closeAssistant();
      say({ text: t('تعذّر الوصول إلى المساعد. أعد المحاولة.', 'The assistant could not be reached. Try again.'), kind: 'error' });
    });
    return () => { gone = true; };
  }, [open, Window, say, t]);
  // Another page starts without the window in front of it.
  useEffect(() => closeAssistant, [pathname]);
  return (
    <>
      {!HIDDEN.has(pathname) && (
        <button id="assistant-button" type="button" className="ask-button" data-fresh={(fresh && !open) || undefined} onClick={() => { setFresh(false); openAssistant(!open); }}
          aria-expanded={open} aria-controls="assistant" aria-label={t('المساعد الذكي، Damascene Art', 'Smart assistant, Damascene Art')}><MessageCircleQuestionMark aria-hidden /></button>
      )}
      {open && Window && <Window />}
    </>
  );
}

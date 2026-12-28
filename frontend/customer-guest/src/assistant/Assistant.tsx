import { useAssistant } from './useAssistant';
import { OPENER } from './useConversation';
import '../styles/assistant.css';

const load = () => import('./Window').then((all) => all.Window);

/** The button of the assistant, the jasmine of the store's logo, and its window. */
export function Assistant() {
  const { words, open, toggle, offered, unknown, Window } = useAssistant(load);
  return (
    <>
      {offered && (
        <button id={OPENER} type="button" className="ask-button" data-fresh={unknown || undefined} onClick={toggle} aria-expanded={open} aria-controls="assistant" aria-label={words.open}><img src="/assistant/jasmine.svg" width={72} height={72} alt="" /></button>
      )}
      {Window && <Window />}
    </>
  );
}

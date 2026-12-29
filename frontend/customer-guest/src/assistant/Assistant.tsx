import { Ask } from './Ask';
import { useAssistant } from './useAssistant';
import '../styles/assistant.css';

const load = () => import('./Window').then((all) => all.Window);

/** The assistant's button on a laptop, and its window. On a phone the button is in the header. */
export function Assistant() {
  const { Window } = useAssistant(load);
  return <><Ask at="page" />{Window && <Window />}</>;
}

import { useEffect, useState } from 'react';
import { useLocation } from 'react-router';
import { useLang } from '../lib/lang';
import { useMedia } from '../lib/media';
import { openAssistant, OPENER, useAssistantMet, useAssistantOpen } from './open';
import { wordsOf } from './words';

/** Nothing may stand in the way of paying, or over a request that is being written. The way in words, in the menu and the footer, is on these pages too. */
const AWAY = new Set(['/checkout', '/confirmation', '/custom-order', '/repair']);

/**
 * The button of the assistant, the jasmine of the store's logo. On a laptop it floats in the corner of the page. Below that
 * width it would lie over what is read or pressed, so it stands in the header beside the cart (the owner, 28 Dec 2026).
 */
export function Ask({ at }: { at: 'page' | 'header' }) {
  const { lang } = useLang(), open = useAssistantOpen(), met = useAssistantMet(), { pathname } = useLocation();
  const floats = useMedia('(min-width: 60em)');
  if (floats !== (at === 'page') || AWAY.has(pathname)) return null;
  const button = (
    <button id={OPENER} type="button" className={floats ? 'ask-button' : 'icon hr-ask'} data-fresh={(!met && !open) || undefined} onClick={() => openAssistant(!open)} aria-expanded={open} aria-controls="assistant" aria-label={wordsOf(lang).open}>
      <img src="/assistant/jasmine.svg" width={72} height={72} alt="" />
    </button>
  );
  return floats ? button : <div className="hr-asks">{button}{!met && ROOMY.has(pathname) && <Here />}</div>;
}

/** The pages with room for the word under the flower. On the others it would lie over the title or a photo. */
const ROOMY = new Set(['/', '/cart']);
const TOLD = 'damascene.assistant.told';
const told = () => { try { return Boolean(localStorage.getItem(TOLD)); } catch { return true; } };

/** Says once in each browser where the assistant is, and goes with the first scroll or press. The button has its own name, so it is for the eye alone. */
function Here() {
  const { t } = useLang();
  const [shown, setShown] = useState(() => !told());
  useEffect(() => {
    if (!shown) return;
    const from = scrollY;
    const go = () => { setShown(false); try { localStorage.setItem(TOLD, '1'); } catch { /* it says it again next time */ } };
    const moved = () => { if (Math.abs(scrollY - from) > 4) go(); };
    addEventListener('scroll', moved, { passive: true });
    addEventListener('pointerdown', go, true);
    addEventListener('keydown', go, true);
    return () => { removeEventListener('scroll', moved); removeEventListener('pointerdown', go, true); removeEventListener('keydown', go, true); };
  }, [shown]);
  return shown && <p className="hr-here" aria-hidden="true">{t('اسأل المساعد من هنا', 'Ask the assistant here')}</p>;
}

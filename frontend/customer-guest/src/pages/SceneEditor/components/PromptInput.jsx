// PromptInput — RTL-aware textarea with a 1..1000 char counter.
//
// The textarea's `dir` attribute is recomputed from the current value on
// every render via the `isRTL` helper. We do NOT cache the dir on a state
// flag — the input is short, the regex is cheap, and a derived value
// keeps mid-edit edge cases (paste, IME, partial Arabic) correct without
// extra effects.

import { useLayoutEffect, useRef } from 'react';
import { isRTL } from '../../../utils/rtl.js';
import { sceneEditorCopy } from '../sceneEditorCopy.js';
import styles from '../SceneEditor.module.css';

const MAX_LEN = 1000;
// autoGrow (#252 round 2): starts at 2 lines and grows with the text up to this height, then scrolls.
const AUTO_GROW_MAX_PX = 220;

export function PromptInput({
  value,
  onChange,
  disabled = false,
  id = 'scene-prompt',
  t = sceneEditorCopy(false),
  autoGrow = false,
}) {
  const textareaRef = useRef(null);
  // Keyed on value, so text set from outside (a restored prompt) resizes too.
  useLayoutEffect(() => {
    const el = textareaRef.current;
    if (!autoGrow || !el) return;
    el.style.height = 'auto';
    const border = el.offsetHeight - el.clientHeight;
    const wanted = el.scrollHeight + border;
    el.style.height = `${Math.min(wanted, AUTO_GROW_MAX_PX)}px`;
    el.style.overflowY = wanted > AUTO_GROW_MAX_PX ? 'auto' : 'hidden';
  }, [autoGrow, value]);

  const dir = isRTL(value) ? 'rtl' : 'ltr';
  const len = value?.length ?? 0;
  const tooShort = len === 0;
  const tooLong = len > MAX_LEN;
  const counterClass = tooLong
    ? `${styles.promptCounter} ${styles.promptCounterWarn}`
    : styles.promptCounter;

  const handleChange = (e) => {
    const next = e.target.value;
    // Soft-cap at MAX_LEN. We don't truncate in state — that would silently
    // delete characters during paste — but we let the value through so the
    // counter can flash a warning. The Generate button enforces the hard
    // cap via the disabled prop on the parent.
    onChange?.(next);
  };

  return (
    <div className={styles.promptField}>
      <label htmlFor={id} className={styles.promptLabel}>
        {t.promptLabel}
      </label>
      <textarea
        ref={textareaRef}
        id={id}
        className={autoGrow ? `${styles.promptTextarea} ${styles.promptTextareaAuto}` : styles.promptTextarea}
        value={value}
        onChange={handleChange}
        dir={dir}
        rows={autoGrow ? 2 : 4}
        maxLength={MAX_LEN + 100 /* let the user paste then trim */}
        placeholder={t.promptPlaceholder}
        disabled={disabled}
        aria-describedby={`${id}-counter`}
      />
      <div id={`${id}-counter`} className={counterClass} aria-live="polite">
        {tooShort ? (
          <span>{t.promptEmpty}</span>
        ) : (
          <span>
            {len} / {MAX_LEN}
          </span>
        )}
      </div>
    </div>
  );
}

export default PromptInput;

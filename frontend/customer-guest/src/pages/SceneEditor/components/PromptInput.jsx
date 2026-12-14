import { sceneEditorCopy } from '../sceneEditorCopy.js';
import styles from '../SceneEditor.module.css';

const MAX_LEN = 1000;

export function PromptInput({
  value,
  onChange,
  disabled = false,
  id = 'scene-prompt',
  t = sceneEditorCopy(false),
}) {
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
        id={id}
        className={styles.promptTextarea}
        value={value}
        onChange={handleChange}
        dir="auto"
        rows={4}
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

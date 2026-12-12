// PROTOTYPE ONLY (#252): «وصف المشهد» built from the assistant's composer, as the owner asked in
// round 7 («المربع النصي هاد مع الزر يلي فيه يعتبر ممتاز جدا… صير تقتبس منه»): the composer's
// rounded well, its textarea and its gold button inside, reused from
// components/chatbot/ChatbotComposer.module.css rather than redrawn. The text grows one line at a
// time up to 8 lines, then scrolls, and shrinks when text goes; no resize handle. The button is
// icon only, named «توليد المشهد», and shows the waiting seconds or a spinner. The waiting and
// generating words read in the status line under the field, which the button points to.
// Scene editor only: no other field in the app uses this.
import { useLayoutEffect, useRef } from 'react';
import { Loader2, Sparkles } from 'lucide-react';
import { isRTL } from '../../../utils/rtl.js';
import composer from '../../../components/chatbot/ChatbotComposer.module.css';
import styles from './SceneDescriptionField.module.css';

const MAX_LEN = 1000;
const MAX_LINES = 8;

export function SceneDescriptionField({
  id = 'scene-prompt',
  value,
  onChange,
  disabled = false,
  onGenerate,
  canGenerate,
  generating = false,
  throttleRemaining = 0,
  t,
  className = '',
  label = t.promptLabel,
}) {
  const textareaRef = useRef(null);

  // Keyed on value, so a restored prompt resizes too; 'auto' first lets the field shrink.
  useLayoutEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    const style = getComputedStyle(el);
    const line = parseFloat(style.lineHeight);
    const padding = parseFloat(style.paddingTop) + parseFloat(style.paddingBottom);
    const max = line * MAX_LINES + padding;
    el.style.height = 'auto';
    const wanted = el.scrollHeight;
    el.style.height = `${Math.min(wanted, max)}px`;
    el.style.overflowY = wanted > max + 1 ? 'auto' : 'hidden';
  }, [value]);

  const len = value?.length ?? 0;
  const waiting = throttleRemaining > 0;
  const blocked = !canGenerate || generating || waiting;
  const statusId = `${id}-status`;
  let status;
  if (generating) status = t.generating;
  else if (waiting) status = t.wait(throttleRemaining);
  else if (len === 0) status = t.promptEmpty;
  else status = null;

  return (
    <div className={`${styles.field} ${className}`}>
      <label htmlFor={id} className={styles.label}>{label}</label>
      <div className={`${composer.fieldWrap} ${styles.wrap} ${len > MAX_LEN ? composer.fieldOver : ''}`}>
        <textarea
          ref={textareaRef}
          id={id}
          className={`${composer.textarea} ${styles.input}`}
          value={value}
          onChange={(event) => onChange?.(event.target.value)}
          dir={isRTL(value) ? 'rtl' : value ? 'ltr' : undefined}
          rows={1}
          maxLength={MAX_LEN + 100}
          placeholder={t.promptPlaceholder}
          disabled={disabled}
          aria-describedby={statusId}
        />
        <button
          type="button"
          className={`${composer.sendBtn} ${styles.generate} ${waiting ? styles.generateWaiting : ''} ${generating ? styles.generateBusy : ''}`}
          onClick={onGenerate}
          disabled={blocked}
          aria-label={t.generate}
          title={t.generate}
          aria-busy={generating || undefined}
          aria-describedby={statusId}
        >
          {generating ? (
            <Loader2 size={18} className={styles.spin} aria-hidden="true" />
          ) : waiting ? (
            <span className={styles.seconds} aria-hidden="true">{throttleRemaining}</span>
          ) : (
            <Sparkles size={18} aria-hidden="true" />
          )}
        </button>
      </div>
      <div className={styles.meta}>
        <span id={statusId} className={`${styles.status} ${generating || waiting ? styles.statusBusy : ''}`} aria-live="polite">
          {status}
        </span>
        {len > 0 ? (
          <span className={`${styles.counter} ${len > MAX_LEN ? styles.counterWarn : ''}`}>
            {len} / {MAX_LEN}
          </span>
        ) : null}
      </div>
    </div>
  );
}

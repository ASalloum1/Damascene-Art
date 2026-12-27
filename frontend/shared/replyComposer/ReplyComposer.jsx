import { useEffect, useId, useRef } from 'react';
import { ImagePlus, X } from 'lucide-react';
import { focusWasLost } from '../focusWasLost.js';
import SendIcon from '../SendIcon.jsx';
import { toLatinDigits } from '../toLatinDigits.mjs';
import styles from './ReplyComposer.module.css';

const COPY = {
  send: { ar: 'إرسال', en: 'Send' },
  enterHint: { ar: '\u2066Enter\u2069 للإرسال، و\u2066Shift+Enter\u2069 لسطر جديد', en: 'Enter to send, Shift+Enter for a new line' },
};

export function PhotoChip({ file, size, title, removeLabel, onRemove }) {
  const imageRef = useRef(null);
  // The object URL lives only as long as this effect run, so StrictMode's extra
  // cleanup revokes nothing the image still shows.
  useEffect(() => {
    if (!file || !imageRef.current) return undefined;
    const url = URL.createObjectURL(file);
    imageRef.current.src = url;
    return () => URL.revokeObjectURL(url);
  }, [file]);
  if (!file) return null;
  return (
    <span className={styles.photoChip}>
      <img ref={imageRef} alt="" width={40} height={40} />
      <span className={styles.photoName} title={title}><bdi>{toLatinDigits(file.name)}</bdi></span>
      {size ? <bdi className={styles.photoSize}>{size}</bdi> : null}
      <button type="button" className={styles.iconButton} onClick={onRemove} aria-label={removeLabel}>
        <X size={14} aria-hidden="true" />
      </button>
    </span>
  );
}

/**
 * A hidden file input with a visible trigger. `children` renders the trigger's content.
 * `errorId` names the element that shows the photo's error, when there is one.
 */
export function PhotoInput({ onPick, accept, label, title, fileLabel, className, errorId, children }) {
  const inputRef = useRef(null);
  return (
    <>
      <input
        ref={inputRef}
        type="file"
        name="image"
        accept={accept}
        className={styles.hiddenFile}
        aria-label={fileLabel}
        tabIndex={-1}
        onChange={(event) => {
          onPick(event.target.files?.[0] ?? null);
          event.target.value = '';
        }}
      />
      <button
        type="button"
        className={className}
        onClick={() => inputRef.current?.click()}
        aria-label={label}
        title={title}
        aria-invalid={errorId ? true : undefined}
        aria-describedby={errorId}
      >
        {children}
      </button>
    </>
  );
}

// On a touch screen a focused field opens the keyboard over the messages.
const typesOnKeys = () => window.matchMedia('(pointer: fine)').matches;

/**
 * Omit onPick for text-only threads. Enter sends, Shift+Enter breaks the line.
 *
 * @param {number} [talk] — on the messages page: which conversation this answers. The field takes the focus when it opens
 *   from the list, and where the pressed button went (sent, claimed, reopened, photo removed)
 * @param {number} [claimed] — who claimed that conversation
 */
export function ReplyComposer({
  talk, claimed, body, onBodyChange, image, onPick, sending, onSend, accept, labels, english,
  imageSize, imageError, error, reopenNote, titles, className = '',
}) {
  const errorId = useId();
  const imageErrorId = useId();
  const language = english ? 'en' : 'ar';
  const canSend = !sending && !imageError && (body.trim() || image);
  const field = useRef(null);
  useEffect(() => {
    if (talk === undefined || sending || !typesOnKeys()) return undefined;
    // After the closing window has given its focus back.
    const frame = requestAnimationFrame(() => {
      if (focusWasLost() || document.activeElement.closest('.im-sidebar')) field.current?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [talk, claimed, sending, image]);
  return (
    <form className={`${styles.composer} ${className}`} onSubmit={onSend}>
      {reopenNote ? <p className={styles.reopen} role="status">{reopenNote}</p> : null}
      {image ? (
        <PhotoChip file={image} size={imageSize} title={titles?.image} removeLabel={labels.removePhoto} onRemove={() => onPick(null)} />
      ) : null}
      <div className={styles.composerRow}>
        {onPick ? (
          <PhotoInput
            onPick={onPick}
            accept={accept}
            label={labels.addPhoto}
            title={titles?.addPhoto}
            fileLabel={labels.photoFile}
            errorId={imageError ? imageErrorId : undefined}
            className={styles.iconButtonLarge}
          >
            <ImagePlus size={20} aria-hidden="true" />
          </PhotoInput>
        ) : null}
        <textarea
          ref={field}
          className={styles.composerInput}
          rows={1}
          name="body"
          autoComplete="off"
          value={body}
          onChange={(event) => onBodyChange(event.target.value)}
          placeholder={labels.replyPlaceholder}
          aria-label={labels.replyLabel}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? errorId : undefined}
          dir="auto"
          onKeyDown={(event) => {
            // The Enter that commits an IME composition must not send, and Enter
            // follows the Send button: nothing goes while it is disabled.
            if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
              event.preventDefault();
              if (canSend) void onSend(event);
            }
          }}
        />
        <button type="submit" className={styles.send} disabled={!canSend} aria-label={COPY.send[language]} title={titles?.send}>
          <SendIcon size={18} aria-hidden="true" />
        </button>
      </div>
      {imageError ? (
        <p id={imageErrorId} className={styles.fieldError} role="alert">
          {imageError}
          <button type="button" className={styles.iconButton} onClick={() => onPick(null)} aria-label={labels.removePhoto}>
            <X size={14} aria-hidden="true" />
          </button>
        </p>
      ) : null}
      {error ? <p id={errorId} className={styles.fieldError} role="alert">{error}</p> : null}
      <p className={styles.hint}>{COPY.enterHint[language]}</p>
    </form>
  );
}

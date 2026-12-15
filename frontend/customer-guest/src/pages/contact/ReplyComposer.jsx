import { useEffect, useId, useRef } from 'react';
import { ImagePlus, Loader2, Send, X } from 'lucide-react';
import { IMAGE_TYPES } from './photo.js';
import { CONTACT_COPY, t } from './contactCopy.js';
import { toLatinDigits } from '../../utils/locale.js';
import styles from './ReplyComposer.module.css';

export function PhotoChip({ file, english, onRemove, disabled }) {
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
      <img ref={imageRef} alt="" width="40" height="40" />
      <span className={styles.photoName}><bdi>{toLatinDigits(file.name)}</bdi></span>
      <button type="button" disabled={disabled} className={styles.iconButton} onClick={onRemove} aria-label={t(CONTACT_COPY.removePhoto, english)}>
        <X size={14} aria-hidden="true" />
      </button>
    </span>
  );
}

/** A hidden file input with a visible trigger. `children` renders the trigger's content. */
export function PhotoInput({ onPick, label, fileLabel, className, children, errorId, disabled }) {
  const inputRef = useRef(null);
  return (
    <>
      <input
        ref={inputRef}
        type="file"
        name="image"
        disabled={disabled}
        aria-invalid={Boolean(errorId)}
        aria-describedby={errorId}
        accept={IMAGE_TYPES.join(',')}
        className={styles.hiddenFile}
        aria-label={fileLabel}
        tabIndex={-1}
        onChange={(event) => {
          onPick(event.target.files?.[0] ?? null);
          event.target.value = '';
        }}
      />
      <button type="button" disabled={disabled} className={className} onClick={() => inputRef.current?.click()} aria-label={label} aria-describedby={errorId}>
        {children}
      </button>
    </>
  );
}

export function PhotoError({ id, english, onRemove, children }) {
  return (
    <p id={id} className={styles.fieldError} role="alert">
      {children}{' '}
      <button type="button" className={styles.withoutImage} onClick={onRemove}>
        {english ? 'Continue without a photo' : 'المتابعة دون صورة'}
      </button>
    </p>
  );
}

/** The reply box under a thread. Enter sends, Shift+Enter breaks the line. */
export function ReplyComposer({
  english, replyBody, setReplyBody, replyImage, pickReplyImage, replyError, sendingReply, onSubmit,
  placeholder, label, children, imageError,
}) {
  const errorId = useId();
  const canSend = !sendingReply && !imageError && (replyBody.trim() || replyImage);
  return (
    <form className={styles.composer} onSubmit={onSubmit} aria-busy={sendingReply}>
      {children}
      {replyImage ? <PhotoChip file={replyImage} disabled={sendingReply} english={english} onRemove={() => pickReplyImage(null)} /> : null}
      <div className={styles.composerRow}>
        <PhotoInput
          disabled={sendingReply}
          errorId={imageError ? errorId : undefined}
          onPick={pickReplyImage}
          label={t(CONTACT_COPY.addPhoto, english)}
          fileLabel={t(CONTACT_COPY.photoFile, english)}
          className={styles.iconButtonLarge}
        >
          <ImagePlus size={20} aria-hidden="true" />
        </PhotoInput>
        <textarea
          className={styles.composerInput}
          name="body"
          autoComplete="off"
          rows={1}
          disabled={sendingReply}
          aria-invalid={Boolean(replyError)}
          aria-describedby={replyError ? `${errorId}-body` : undefined}
          value={replyBody}
          onChange={(event) => setReplyBody(event.target.value)}
          placeholder={placeholder}
          aria-label={label}
          dir="auto"
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
              event.preventDefault();
              if (canSend) event.currentTarget.form.requestSubmit();
            }
          }}
        />
        <button type="submit" className={styles.send} disabled={!canSend} aria-label={t(CONTACT_COPY.send, english)}>
          {sendingReply
            ? <Loader2 size={18} aria-hidden="true" className={styles.spinner} />
            : <Send size={18} aria-hidden="true" className={styles.sendIcon} />}
        </button>
      </div>
      {imageError ? (
        <PhotoError id={errorId} english={english} onRemove={() => pickReplyImage(null)}>{imageError}</PhotoError>
      ) : null}
      {replyError ? <p id={`${errorId}-body`} className={styles.fieldError} role="alert">{replyError}</p> : null}
      <p className={styles.hint}>{t(CONTACT_COPY.enterHint, english)}</p>
    </form>
  );
}

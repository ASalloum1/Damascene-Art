import { useEffect, useId, useRef } from 'react';
import { ImagePlus, Send, X } from 'lucide-react';
import { IMAGE_TYPES } from './photo.js';
import { CONTACT_COPY, t } from './contactCopy.js';
import { toLatinDigits } from '../../utils/locale.js';
import styles from './ReplyComposer.module.css';

export function PhotoChip({ file, english, onRemove }) {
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
      <img ref={imageRef} alt="" />
      <span className={styles.photoName}><bdi>{toLatinDigits(file.name)}</bdi></span>
      <button type="button" className={styles.iconButton} onClick={onRemove} aria-label={t(CONTACT_COPY.removePhoto, english)}>
        <X size={14} aria-hidden="true" />
      </button>
    </span>
  );
}

/**
 * A hidden file input with a visible trigger. `children` renders the trigger's content.
 * `errorId` names the element that shows the photo's error, when there is one.
 */
export function PhotoInput({ onPick, label, fileLabel, className, errorId, children }) {
  const inputRef = useRef(null);
  return (
    <>
      <input
        ref={inputRef}
        type="file"
        accept={IMAGE_TYPES.join(',')}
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
        aria-invalid={errorId ? true : undefined}
        aria-describedby={errorId}
      >
        {children}
      </button>
    </>
  );
}

/** The reply box under a thread. Enter sends, Shift+Enter breaks the line. */
export function ReplyComposer({ support, english, className = '' }) {
  const { replyBody, setReplyBody, replyImage, pickReplyImage, replyError, replyImageError, sendingReply, handleSendReply, activeConversation } = support;
  const closed = activeConversation?.status === 'closed';
  const errorId = useId();
  const canSend = !sendingReply && !replyImageError && (replyBody.trim() || replyImage);
  return (
    <form className={`${styles.composer} ${className}`} onSubmit={handleSendReply}>
      {closed ? <p className={styles.reopen} role="status">{t(CONTACT_COPY.reopenNote, english)}</p> : null}
      {replyImage ? <PhotoChip file={replyImage} english={english} onRemove={() => pickReplyImage(null)} /> : null}
      <div className={styles.composerRow}>
        <PhotoInput onPick={pickReplyImage} label={t(CONTACT_COPY.addPhoto, english)} fileLabel={t(CONTACT_COPY.photoFile, english)} className={styles.iconButtonLarge}>
          <ImagePlus size={20} aria-hidden="true" />
        </PhotoInput>
        <textarea
          className={styles.composerInput}
          rows={1}
          value={replyBody}
          onChange={(event) => setReplyBody(event.target.value)}
          placeholder={t(CONTACT_COPY.replyPlaceholder, english)}
          aria-label={t(CONTACT_COPY.replyLabel, english)}
          aria-invalid={Boolean(replyError)}
          aria-describedby={replyError ? errorId : undefined}
          dir="auto"
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.shiftKey) {
              event.preventDefault();
              void handleSendReply(event);
            }
          }}
        />
        <button type="submit" className={styles.send} disabled={!canSend} aria-label={t(CONTACT_COPY.send, english)}>
          <Send size={18} aria-hidden="true" className={styles.sendIcon} />
        </button>
      </div>
      {replyImageError ? (
        <p className={styles.fieldError} role="alert">
          {replyImageError}
          <button type="button" className={styles.iconButton} onClick={() => pickReplyImage(null)} aria-label={t(CONTACT_COPY.removePhoto, english)}>
            <X size={14} aria-hidden="true" />
          </button>
        </p>
      ) : null}
      {replyError ? <p id={errorId} className={styles.fieldError} role="alert">{replyError}</p> : null}
      <p className={styles.hint}>{t(CONTACT_COPY.enterHint, english)}</p>
    </form>
  );
}

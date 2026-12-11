// PROTOTYPE ONLY (#251). Building blocks the «تواصل معنا» variants B and C compose
// differently: the thread, the reply composer, the photo picker, the conversation rows,
// the status and connection pills and the contact facts. None owns a page layout.
import { useEffect, useRef, useState } from 'react';
import { useConnectionStatus } from '@laravel/echo-react';
import {
  AlertCircle, Clock, ImagePlus, Link2, Mail, MapPin, MessageCircle, Phone, Send, Wifi, WifiOff, X,
} from 'lucide-react';
import { formatDayLabel, formatMessageStamp, formatShortStamp } from '../format.js';
import { CONTACT_COPY, CONTACT_FACTS, linkedLabel, previewText, t } from './contactCopy.js';
import { IMAGE_TYPES } from './useCustomerSupport.js';
import styles from './SupportParts.module.css';

const FACT_ICONS = { mail: Mail, phone: Phone, whatsapp: MessageCircle, place: MapPin, hours: Clock };

export function ContactFacts({ english, className = '' }) {
  return (
    <ul className={`${styles.facts} ${className}`}>
      {CONTACT_FACTS.map((fact) => {
        const Icon = FACT_ICONS[fact.icon];
        return (
          <li key={fact.icon} className={styles.fact}>
            <Icon size={16} aria-hidden="true" className={styles.factIcon} />
            <span dir={fact.ltr ? 'ltr' : undefined}>{t(fact.value, english)}</span>
          </li>
        );
      })}
    </ul>
  );
}

export function StatusPill({ status, english }) {
  const closed = status === 'closed';
  return (
    <span className={styles.status} data-tone={closed ? 'closed' : 'open'}>
      {t(closed ? CONTACT_COPY.closed : CONTACT_COPY.open, english)}
    </span>
  );
}

export function LinkedTag({ record, english }) {
  const label = linkedLabel(record, english);
  if (!label) return null;
  return (
    <span className={styles.linked}>
      <Link2 size={12} aria-hidden="true" />
      <bdi>{label}</bdi>
    </span>
  );
}

/** Must render inside the customer's Echo context (ensureCustomerEcho returned true). */
export function ConnectionPill({ english, onReconnected }) {
  const status = useConnectionStatus();
  const previous = useRef(status);
  const reconnected = useRef(onReconnected);
  useEffect(() => {
    reconnected.current = onReconnected;
  }, [onReconnected]);
  useEffect(() => {
    const before = previous.current;
    previous.current = status;
    if (status === 'connected' && before && before !== 'connected') reconnected.current?.();
  }, [status]);
  const connected = status === 'connected';
  return (
    <span className={styles.connection} data-connected={connected ? 'true' : 'false'} role="status">
      {connected ? <Wifi size={13} aria-hidden="true" /> : <WifiOff size={13} aria-hidden="true" />}
      {t(connected ? CONTACT_COPY.live : CONTACT_COPY.connecting, english)}
    </span>
  );
}

/** A conversation row: subject, time, status, linked record, last message, unread count. */
export function ConversationRow({ conversation, english, active, onOpen, compact = false }) {
  const fromTeam = conversation.last_message?.sender_role === 'support_team';
  const unread = Number(conversation.unread_count) || 0;
  return (
    <button
      type="button"
      className={styles.row}
      data-active={active ? 'true' : 'false'}
      data-unread={unread > 0 ? 'true' : 'false'}
      data-compact={compact ? 'true' : 'false'}
      aria-current={active ? 'true' : undefined}
      onClick={() => onOpen(conversation.id)}
    >
      <span className={styles.rowTop}>
        <span className={styles.rowSubject} dir="auto">{conversation.subject}</span>
        <time className={styles.rowTime} dateTime={conversation.last_message_at ?? undefined}>
          {formatShortStamp(conversation.last_message_at, english)}
        </time>
      </span>
      <span className={styles.rowPreview}>
        {conversation.last_message ? (
          <span className={styles.rowSender}>{t(fromTeam ? CONTACT_COPY.supportTeam : CONTACT_COPY.you, english)}: </span>
        ) : null}
        <span dir="auto">{previewText(conversation, english)}</span>
      </span>
      <span className={styles.rowMeta}>
        <StatusPill status={conversation.status} english={english} />
        <LinkedTag record={conversation.linked_record} english={english} />
        {unread > 0 ? (
          <span className={styles.unread} aria-label={`${unread} ${t(CONTACT_COPY.unread, english)}`}>{unread}</span>
        ) : null}
      </span>
    </button>
  );
}

export function ListSkeleton({ english, rows = 3 }) {
  return (
    <div className={styles.skeletonList} role="status" aria-label={t(CONTACT_COPY.loadingList, english)}>
      {Array.from({ length: rows }, (_, index) => (
        <div key={index} className={styles.skeletonRow} aria-hidden="true">
          <span />
          <span />
          <span />
        </div>
      ))}
    </div>
  );
}

export function ListError({ english, onRetry }) {
  return (
    <div className={styles.listError} role="alert">
      <AlertCircle size={18} aria-hidden="true" />
      <span>{t(CONTACT_COPY.listError, english)}</span>
      <button type="button" className={styles.textButton} onClick={onRetry}>{t(CONTACT_COPY.retry, english)}</button>
    </div>
  );
}

/** Messages grouped by day; the customer's on the end side, «فريق الدعم» on the start side. */
export function MessageList({ messages, english, loading }) {
  const endRef = useRef(null);
  const [lightbox, setLightbox] = useState(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'end' });
  }, [messages.length]);

  if (loading && messages.length === 0) {
    return (
      <div className={styles.messages} role="status" aria-label={t(CONTACT_COPY.loadingThread, english)}>
        <div className={styles.bubbleSkeleton} data-own="false" />
        <div className={styles.bubbleSkeleton} data-own="true" />
      </div>
    );
  }

  const days = messages.map((message) => formatDayLabel(message.created_at, english));
  return (
    <div className={styles.messages} aria-live="polite">
      {messages.map((message, index) => {
        const own = message.sender_role === 'customer';
        const day = days[index];
        const showDay = index === 0 || day !== days[index - 1];
        return (
          <div key={message.id} className={styles.messageGroup}>
            {showDay ? <p className={styles.day}><span>{day}</span></p> : null}
            <div className={styles.message} data-own={own ? 'true' : 'false'}>
              <p className={styles.sender}>
                {t(own ? CONTACT_COPY.you : CONTACT_COPY.supportTeam, english)}
                <time dateTime={message.created_at}>{formatMessageStamp(message.created_at, english)}</time>
              </p>
              <div className={styles.bubble}>
                {message.body ? <p dir="auto">{message.body}</p> : null}
                {(message.attachments ?? []).map((attachment) => (
                  <button
                    key={attachment.id}
                    type="button"
                    className={styles.attachment}
                    onClick={() => setLightbox(attachment.url)}
                    aria-label={t(CONTACT_COPY.imageMessage, english)}
                  >
                    <img src={attachment.url} alt="" loading="lazy" />
                  </button>
                ))}
              </div>
            </div>
          </div>
        );
      })}
      <div ref={endRef} />
      {lightbox ? (
        <div className={styles.lightbox} role="dialog" aria-modal="true" aria-label={t(CONTACT_COPY.imageMessage, english)} onClick={() => setLightbox(null)}>
          <img src={lightbox} alt="" />
        </div>
      ) : null}
    </div>
  );
}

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
      <span className={styles.photoName} dir="ltr">{file.name}</span>
      <button type="button" className={styles.iconButton} onClick={onRemove} aria-label={t(CONTACT_COPY.removePhoto, english)}>
        <X size={14} aria-hidden="true" />
      </button>
    </span>
  );
}

/** A hidden file input with a visible trigger. `children` renders the trigger's content. */
export function PhotoInput({ onPick, label, fileLabel, className, children }) {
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
      <button type="button" className={className} onClick={() => inputRef.current?.click()} aria-label={label}>
        {children}
      </button>
    </>
  );
}

/** The reply box under a thread. Enter sends, Shift+Enter breaks the line. */
export function ReplyComposer({ support, english, className = '' }) {
  const { replyBody, setReplyBody, replyImage, pickReplyImage, replyError, sendingReply, handleSendReply, activeConversation } = support;
  const closed = activeConversation?.status === 'closed';
  const canSend = !sendingReply && (replyBody.trim() || replyImage);
  return (
    <form className={`${styles.composer} ${className}`} onSubmit={handleSendReply}>
      {closed ? <p className={styles.reopen} role="status">{t(CONTACT_COPY.reopenNote, english)}</p> : null}
      {replyError ? <p className={styles.fieldError} role="alert">{replyError}</p> : null}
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
      <p className={styles.hint}>{t(CONTACT_COPY.enterHint, english)}</p>
    </form>
  );
}

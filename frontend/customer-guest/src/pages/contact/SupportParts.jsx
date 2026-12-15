import { useEffect, useRef, useState } from 'react';
import { useConnectionStatus } from '@laravel/echo-react';
import {
  Clock, Link2, Mail, MapPin, MessageCircle, Phone, Wifi, WifiOff, X,
} from 'lucide-react';
import { formatNumber, formatDayLabel, formatMessageStamp, formatShortStamp } from './format.js';
import { CONTACT_COPY, CONTACT_FACTS, linkedPrefix, previewText, t } from './contactCopy.js';
import { toLatinDigits } from '../../utils/locale.js';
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
            <bdi dir={fact.ltr ? 'ltr' : undefined}>{t(fact.value, english)}</bdi>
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
  if (!record) return null;
  return (
    <span className={styles.linked}>
      <Link2 size={12} aria-hidden="true" />
      <span>
        {linkedPrefix(record, english)}
        {record.type !== 'store_rating' && record.reference ? (
          <> <bdi dir={record.type === 'product_review' ? 'auto' : 'ltr'}>{toLatinDigits(record.reference)}</bdi></>
        ) : null}
      </span>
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
export function ConversationRow({ conversation, english, active, onOpen }) {
  const fromTeam = conversation.last_message?.sender_role === 'support_team';
  const unread = Number(conversation.unread_count) || 0;
  const count = formatNumber(unread, english);
  return (
    <button
      type="button"
      className={styles.row}
      data-active={active ? 'true' : 'false'}
      data-unread={unread > 0 ? 'true' : 'false'}
      aria-current={active ? 'true' : undefined}
      onClick={() => onOpen(conversation.id)}
    >
      <span className={styles.rowTop}>
        <span className={styles.rowSubject}><bdi>{toLatinDigits(conversation.subject)}</bdi></span>
        <time className={styles.rowTime} dateTime={conversation.last_message_at ?? undefined}>
          {formatShortStamp(conversation.last_message_at, english)}
        </time>
      </span>
      <span className={styles.rowPreview}>
        {conversation.last_message ? (
          <span className={styles.rowSender}>{t(fromTeam ? CONTACT_COPY.supportTeam : CONTACT_COPY.you, english)}: </span>
        ) : null}
        <bdi>{toLatinDigits(previewText(conversation, english))}</bdi>
      </span>
      <span className={styles.rowMeta}>
        <StatusPill status={conversation.status} english={english} />
        <LinkedTag record={conversation.linked_record} english={english} />
        {unread > 0 ? (
          <span className={styles.unread} aria-label={`${count} ${t(CONTACT_COPY.unread, english)}`}>{count}</span>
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

/** Messages grouped by day; the customer's on the end side, «فريق الدعم» on the start side. */
export function MessageList({ messages, english, loading }) {
  const listRef = useRef(null);
  const dialogRef = useRef(null);
  const [lightbox, setLightbox] = useState(null);

  useEffect(() => {
    const scroller = listRef.current?.parentElement;
    if (scroller) scroller.scrollTop = scroller.scrollHeight;
  }, [messages.length]);

  useEffect(() => {
    if (lightbox) dialogRef.current?.showModal();
  }, [lightbox]);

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
    <div ref={listRef} className={styles.messages} aria-live="polite">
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
                {message.body ? <p dir="auto">{toLatinDigits(message.body)}</p> : null}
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
      {lightbox ? (
        <dialog ref={dialogRef} className={styles.lightbox} aria-label={t(CONTACT_COPY.imageMessage, english)} onClose={() => setLightbox(null)}>
          <button type="button" onClick={() => dialogRef.current.close()} aria-label={english ? 'Close preview' : 'إغلاق المعاينة'}>
            <img src={lightbox} alt={t(CONTACT_COPY.imageMessage, english)} />
            <X size={24} aria-hidden="true" />
          </button>
        </dialog>
      ) : null}
    </div>
  );
}

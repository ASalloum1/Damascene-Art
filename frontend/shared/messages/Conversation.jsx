// The parts that the three lists of the messages page share: a row, the head of an opened talk, and the talk itself.
import { useEffect, useRef } from 'react';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import LoadFailure from '../LoadFailure.jsx';
import TruncatedValue from '../TruncatedValue.jsx';
import { apiErrorMessage } from '../apiErrorMessages.mjs';
import { ageOf } from '../home/homeModel.mjs';
import { timeText } from '../staffDateTime.mjs';
import Button from '../ui/Button.jsx';
import { exactTimeText, lastWords, rowTimeText, talkByDay } from './messageText.mjs';

/**
 * One conversation in a list.
 *
 * @param {React.ReactNode} name — with whom, or about what
 * @param {React.ReactNode} [second] — the line under it
 * @param {string} [at] — when the last message came
 * @param {boolean} [waits] — the last word is the other side's: how long it waits stands in place of the time
 * @param {object} [last] — the last message
 * @param {React.ReactNode} [speaker] — who said it, when it was not the other side
 */
export function ConversationRow({ english, name, second, at, waits = false, last, speaker, unread = 0, open, onOpen }) {
  const age = waits ? ageOf(at, new Date(), english ? 'en' : 'ar') : null;
  return (
    <div role="listitem">
      <button type="button" className="im-conv-item" data-active={open} data-waits={waits || undefined} onClick={onOpen}>
        <span className="im-conv-top">
          <span className="im-conv-name">{name}</span>
          {at ? (
            <time className="im-conv-time" dateTime={at} title={exactTimeText(at, english)} data-late={age?.late || undefined}>
              {age?.text ?? rowTimeText(at, english)}
            </time>
          ) : null}
        </span>
        {second ? <span className="im-conv-second">{second}</span> : null}
        <span className="im-conv-last">
          <span className="im-conv-preview">
            {speaker ? <span className="im-conv-speaker">{speaker}:</span> : null}
            <TruncatedValue>{lastWords(last, english)}</TruncatedValue>
          </span>
          {unread > 0 ? <span className="im-badge centred-digits">{unread}</span> : null}
        </span>
      </button>
    </div>
  );
}

/** The head of an opened talk; on a phone with the way back to the list. */
export function TalkHead({ english, title, meta, back, backLabel, className = '', children }) {
  const BackIcon = english ? ArrowLeft : ArrowRight;
  return (
    <header className={`im-talk-head ${className}`}>
      <Button variant="outline" size="sm" className="im-back-btn" onClick={back} aria-label={backLabel}><BackIcon size={16} aria-hidden="true" /></Button>
      <div className="im-talk-title">
        <h2>{title}</h2>
        <p>{meta}</p>
      </div>
      {children ? <div className="im-talk-actions">{children}</div> : null}
    </header>
  );
}

function Photo({ photo, english, onOpen, onLoad }) {
  const name = photo.original_name || (english ? 'Attached photo' : 'صورة مرفقة');
  return (
    <button type="button" className="im-msg-image-btn" aria-label={`${english ? 'Open image preview:' : 'فتح معاينة الصورة:'} ${name}`}
      onClick={(event) => onOpen?.(photo.url, event.currentTarget)}>
      <img src={photo.url} alt={name} className="im-msg-image" onLoad={onLoad} />
    </button>
  );
}

/**
 * The messages of an opened talk, by days. It opens at its end and follows a new message.
 *
 * @param {number} talk — which conversation it is
 * @param {(message) => boolean} isOwn — whether it stands on our side
 * @param {(message) => string} nameOf
 * @param {{ messages, loading, error, retry }} thread
 * @param {string} failed — the title when it does not load
 * @param {string} none — the words when nothing was said yet
 */
export function Talk({ english, talk, thread, isOwn, nameOf, onOpenPhoto, failed, none }) {
  const box = useRef(null);
  const seen = useRef({});
  const { messages, loading, error, retry } = thread;
  const last = messages.at(-1)?.id;
  useEffect(() => {
    const node = box.current;
    if (!node || last === undefined) return;
    // Opened, it stands at its end at once; a message that comes later is followed.
    node.scrollTo({ top: node.scrollHeight, behavior: seen.current.talk === talk ? 'smooth' : 'instant' });
    seen.current = { talk };
  }, [talk, last]);
  // A photo gets its height once it is loaded, which would push the last words out of sight.
  const keepEnd = (event) => {
    const node = box.current;
    if (node.scrollHeight - node.scrollTop - node.clientHeight <= event.currentTarget.offsetHeight + 40) node.scrollTo({ top: node.scrollHeight });
  };
  return (
    <div ref={box} className="im-messages" aria-live="polite" tabIndex={0} role="log" aria-label={english ? 'Messages' : 'الرسائل'}>
      {error ? (
        <LoadFailure inPanel compact title={failed} cause={apiErrorMessage(error, { lang: english ? 'en' : 'ar' })} onRetry={retry} retrying={loading} />
      ) : null}
      {messages.length === 0 && !error ? (
        <p className="im-talk-note" role="status">{loading ? (english ? 'Loading messages…' : 'جارٍ تحميل الرسائل…') : none}</p>
      ) : null}
      {talkByDay(messages, english).map((day) => (
        <section key={day.key} className="im-day" aria-label={day.title}>
          <h3><span>{day.title}</span></h3>
          {day.turns.map((turn) => {
            const end = turn.messages.at(-1);
            return (
              <div key={turn.key} className="im-msg-row" data-own={isOwn(end)}>
                {turn.messages.map((message) => (
                  <div key={message.id} className="im-bubble">
                    {message.body ? <p className="im-msg-text" dir="auto">{message.body}</p> : null}
                    {(message.attachments ?? []).map((photo) => <Photo key={photo.id} photo={photo} english={english} onOpen={onOpenPhoto} onLoad={keepEnd} />)}
                  </div>
                ))}
                <p className="im-msg-meta">
                  <bdi>{nameOf(end)}</bdi>{' · '}
                  <time dateTime={end.created_at} title={exactTimeText(end.created_at, english)}>{timeText(end.created_at, english)}</time>
                </p>
              </div>
            );
          })}
        </section>
      ))}
    </div>
  );
}

// Pieces every variant of the start-form photo control uses (#230 prototype).

import { LoaderCircle } from 'lucide-react';
import { START_PHOTO_ACCEPT, photoErrorText } from './useStartPhoto.js';
import styles from './StartPhoto.module.css';

/** The real file input. Its accessible name stays the same in every variant. */
export function StartPhotoInput({ photo, english, disabled }) {
  return (
    <input
      ref={photo.inputRef}
      type="file"
      accept={START_PHOTO_ACCEPT}
      className="im-file-input"
      aria-label={english ? 'First message photo' : 'صورة الرسالة الأولى'}
      disabled={disabled}
      onChange={(event) => photo.choose(event.target.files?.[0] ?? null)}
    />
  );
}

export function StartPhotoError({ photo, english, id }) {
  const text = photoErrorText(photo.error, english);
  if (!text) return null;
  return (
    <p id={id} className={styles.error} role="alert">
      {text}
    </p>
  );
}

/** Text or a photo starts the conversation (owner decision, 2026-12-10), so text is optional once a photo is attached. */
export function StartMessageField({ value, onChange, english, disabled, rows = 2, className = 'im-textarea', describedBy, optional = false }) {
  const placeholder = optional
    ? (english ? 'Add a note to the photo (optional)...' : 'أضف تعليقاً على الصورة (اختياري)...')
    : (english ? 'Initial message...' : 'الرسالة الأولى...');
  return (
    <textarea
      className={className}
      rows={rows}
      value={value}
      onChange={(event) => onChange(event.target.value)}
      placeholder={placeholder}
      aria-label={english ? 'Initial support message' : 'الرسالة الأولى للدعم'}
      aria-describedby={describedBy}
      disabled={disabled}
      required={!optional}
    />
  );
}

export function StartActions({ english, submitting, onCancel }) {
  return (
    <div className="im-thread-actions">
      <button type="submit" className="im-primary-btn" disabled={submitting} aria-busy={submitting}>
        {submitting ? <LoaderCircle size={15} className={styles.spin} aria-hidden="true" /> : null}
        <span>{submitting ? (english ? 'Starting...' : 'جارٍ البدء...') : (english ? 'Start thread' : 'بدء المحادثة')}</span>
      </button>
      <button type="button" className="im-secondary-btn" onClick={onCancel} disabled={submitting}>
        {english ? 'Cancel' : 'إلغاء'}
      </button>
    </div>
  );
}

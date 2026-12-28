// The first message and its photo on the «محادثة دعم جديدة» form (approved photo
// control C, #230). The photo is its own labelled, optional field under the message:
// a drop zone that also opens the picker while empty, a row with change and remove
// once filled. Text or a photo starts the conversation (owner decision, 2026-12-10).

import TruncatedValue from '../TruncatedValue.jsx';
import { useState } from 'react';
import { ImageUp, LoaderCircle } from 'lucide-react';
import { START_PHOTO_ACCEPT, formatPhotoSize, photoErrorText } from './useStartPhoto.js';
import parts from './SupportInboxParts.module.css';
import styles from './StartPhotoField.module.css';
import ui from '../ui/controls.module.css';

const LABEL_ID = 'support-start-photo-label';
const ERROR_ID = 'support-start-photo-error';
const BODY_ERROR_ID = 'support-start-body-error';

export default function StartPhotoField({ english, photo, inputRef, body, onBodyChange, bodyError, submitting }) {
  const [dragging, setDragging] = useState(false);
  const optional = Boolean(photo.file);
  const errorText = photoErrorText(photo.error, english);
  // A photo starts the conversation too, so adding one answers the missing text.
  const shownBodyError = optional ? undefined : bodyError;

  function handleDrop(event) {
    event.preventDefault();
    setDragging(false);
    if (submitting) return;
    photo.choose(event.dataTransfer.files?.[0] ?? null);
  }

  return (
    <>
      <textarea
        dir="auto"
        className={`${ui.field} ${styles.message}`}
        rows={2}
        value={body}
        onChange={(event) => onBodyChange(event.target.value)}
        placeholder={optional
          ? (english ? 'Add a note to the photo (optional)…' : 'أضف تعليقاً على الصورة (اختياري)…')
          : (english ? 'Initial message…' : 'الرسالة الأولى…')}
        aria-label={english ? 'Initial support message' : 'الرسالة الأولى للدعم'}
        disabled={submitting}
        required={!optional}
        aria-invalid={shownBodyError ? true : undefined}
        aria-describedby={shownBodyError ? BODY_ERROR_ID : undefined}
      />
      {shownBodyError ? <span id={BODY_ERROR_ID} className={parts.fieldError} role="alert">{shownBodyError}</span> : null}

      <div
        className={styles.field}
        role="group"
        aria-labelledby={LABEL_ID}
        onDragOver={(event) => {
          event.preventDefault();
          if (!dragging) setDragging(true);
        }}
        onDragLeave={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget)) setDragging(false);
        }}
        onDrop={handleDrop}
      >
        <span id={LABEL_ID} className={styles.fieldLabel}>
          {english ? 'Photo' : 'صورة'}
          <span className={styles.fieldOptional}>{english ? '(optional)' : '(اختيارية)'}</span>
        </span>
        <input
          ref={inputRef}
          type="file"
          accept={START_PHOTO_ACCEPT}
          className={styles.fileInput}
          aria-label={english ? 'First message photo' : 'صورة الرسالة الأولى'}
          disabled={submitting}
          onChange={(event) => photo.choose(event.target.files?.[0] ?? null)}
        />

        {photo.file && photo.previewUrl ? (
          <div className={styles.fileRow} data-dragging={dragging ? 'true' : 'false'}>
            <img src={photo.previewUrl} alt="" className={styles.fileRowThumb} />
            <span className={styles.fileText}>
              <span className={styles.fileName} title={photo.file.name}><TruncatedValue>{photo.file.name}</TruncatedValue></span>
              <span className={styles.fileSize}>
                {english
                  ? `${formatPhotoSize(photo.file.size, english)} of 5 MB`
                  : `${formatPhotoSize(photo.file.size, english)} من 5 ميغابايت`}
              </span>
            </span>
            <span className={styles.fileRowActions}>
              <button type="button" className={styles.linkBtn} onClick={photo.openPicker} disabled={submitting}>
                {english ? 'Change' : 'تغيير'}
              </button>
              <button type="button" className={styles.linkBtn} data-tone="danger" onClick={photo.clear} disabled={submitting}>
                {english ? 'Remove' : 'إزالة'}
              </button>
            </span>
          </div>
        ) : (
          <button
            type="button"
            className={styles.dropzone}
            data-dragging={dragging ? 'true' : 'false'}
            onClick={photo.openPicker}
            disabled={submitting}
            aria-describedby={errorText ? ERROR_ID : undefined}
          >
            <ImageUp size={22} aria-hidden="true" className={styles.dropIcon} />
            <span className={styles.dropTitle}>
              {english ? 'Drop a photo here, or choose a file' : 'اسحب صورة إلى هنا أو اختر ملفاً'}
            </span>
            <span className={styles.dropHint}>
              {english ? 'JPEG, PNG or WebP, up to 5 MB' : 'JPEG أو PNG أو WebP، حتى 5 ميغابايت'}
            </span>
          </button>
        )}
        {errorText ? (
          <p id={ERROR_ID} className={styles.error} role="alert">{errorText}</p>
        ) : null}
      </div>
    </>
  );
}

/** The form's buttons, in the popup's footer band below its body (owner review, 2026-12-20). */
export function StartActions({ english, submitting, onCancel }) {
  return (
    <div className={styles.actions} data-staff-dialog-footer="">
      <button type="button" className={`${ui.outline} ${ui.sm}`} onClick={onCancel} disabled={submitting}>
        {english ? 'Cancel' : 'إلغاء'}
      </button>
      <button type="submit" className={`${ui.primary} ${ui.sm}`} disabled={submitting} aria-busy={submitting}>
        {submitting ? <LoaderCircle size={15} className={styles.spin} aria-hidden="true" /> : null}
        <span>{submitting ? (english ? 'Starting…' : 'جارٍ البدء…') : (english ? 'Start thread' : 'بدء المحادثة')}</span>
      </button>
    </div>
  );
}

// PROTOTYPE variant C (#230): the photo as its own labelled, optional field
// after the message, so the form's «الرسالة الأولى» label stays on its box. An empty field is a drop zone that also opens the picker
// and states the rule; a filled one becomes a row with change and remove.

import { useState } from 'react';
import { ImageUp } from 'lucide-react';
import { formatPhotoSize } from './useStartPhoto.js';
import { StartActions, StartMessageField, StartPhotoError, StartPhotoInput } from './StartPhotoParts.jsx';
import styles from './StartPhoto.module.css';

export default function StartPhotoVariantC({ english, photo, body, onBodyChange, submitting, onCancel }) {
  const [dragging, setDragging] = useState(false);

  function handleDrop(event) {
    event.preventDefault();
    setDragging(false);
    if (submitting) return;
    photo.choose(event.dataTransfer.files?.[0] ?? null);
  }

  return (
    <>
      <StartMessageField value={body} onChange={onBodyChange}
          optional={Boolean(photo.file)} english={english} disabled={submitting} />

      <div
        className={styles.field}
        role="group"
        aria-labelledby="start-photo-label-c"
        onDragOver={(event) => {
          event.preventDefault();
          if (!dragging) setDragging(true);
        }}
        onDragLeave={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget)) setDragging(false);
        }}
        onDrop={handleDrop}
      >
        <span id="start-photo-label-c" className={styles.fieldLabel}>
          {english ? 'Photo' : 'صورة'}
          <span className={styles.fieldOptional}>{english ? '(optional)' : '(اختيارية)'}</span>
        </span>
        <StartPhotoInput photo={photo} english={english} disabled={submitting} />

        {photo.previewUrl ? (
          <div className={styles.fileRow} data-dragging={dragging ? 'true' : 'false'}>
            <img src={photo.previewUrl} alt="" className={styles.fileRowThumb} />
            <span className={styles.chipText}>
              <span className={styles.fileName} title={photo.file.name} dir="auto">{photo.file.name}</span>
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
            aria-describedby={photo.error ? 'start-photo-error-c' : undefined}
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
        <StartPhotoError photo={photo} english={english} id="start-photo-error-c" />
      </div>

      <StartActions english={english} submitting={submitting} onCancel={onCancel} />
    </>
  );
}

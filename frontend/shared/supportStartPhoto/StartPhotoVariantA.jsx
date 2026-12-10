// PROTOTYPE variant A (#230): the reply composer's own pattern, reused as-is.
// An icon button beside the message opens the picker; the chosen photo shows as
// the composer's attachment chip above it.

import { ImagePlus, X } from 'lucide-react';
import { formatPhotoSize } from './useStartPhoto.js';
import { StartActions, StartMessageField, StartPhotoError, StartPhotoInput } from './StartPhotoParts.jsx';
import styles from './StartPhoto.module.css';

export default function StartPhotoVariantA({ english, photo, body, onBodyChange, submitting, onCancel }) {
  return (
    <>
      {photo.previewUrl ? (
        <div className={`im-attachment-preview ${styles.chip}`}>
          <img src={photo.previewUrl} alt="" className="im-attachment-thumb" />
          <span className={styles.chipText}>
            <span className={styles.fileName} title={photo.file.name} dir="auto">{photo.file.name}</span>
            <span className={styles.fileSize}>{formatPhotoSize(photo.file.size, english)}</span>
          </span>
          <button
            type="button"
            className="im-secondary-btn"
            aria-label={english ? 'Remove image' : 'إزالة الصورة'}
            onClick={photo.clear}
            disabled={submitting}
          >
            <X size={14} aria-hidden="true" />
          </button>
        </div>
      ) : null}
      <StartPhotoError photo={photo} english={english} id="start-photo-error-a" />

      <div className="im-composer-row">
        <StartPhotoInput photo={photo} english={english} disabled={submitting} />
        <button
          type="button"
          className="im-secondary-btn"
          onClick={photo.openPicker}
          aria-label={english ? 'Attach image' : 'إرفاق صورة'}
          title={english ? 'JPEG, PNG or WebP, up to 5 MB' : 'JPEG أو PNG أو WebP، حتى 5 ميغابايت'}
          disabled={submitting}
        >
          <ImagePlus size={18} aria-hidden="true" />
        </button>
        <StartMessageField
          value={body}
          onChange={onBodyChange}
          optional={Boolean(photo.file)}
          english={english}
          disabled={submitting}
          describedBy={photo.error ? 'start-photo-error-a' : undefined}
        />
      </div>

      <StartActions english={english} submitting={submitting} onCancel={onCancel} />
    </>
  );
}

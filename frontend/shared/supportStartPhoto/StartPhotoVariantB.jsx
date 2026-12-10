// PROTOTYPE variant B (#230): the first message as one box. The photo shows
// large inside it, above the text, so staff can check it is the right one before
// the customer sees it; a strip at the bottom of the box adds or replaces it.

import { ImagePlus, X } from 'lucide-react';
import { formatPhotoSize } from './useStartPhoto.js';
import { StartActions, StartMessageField, StartPhotoError, StartPhotoInput } from './StartPhotoParts.jsx';
import styles from './StartPhoto.module.css';

export default function StartPhotoVariantB({ english, photo, body, onBodyChange, submitting, onCancel }) {
  const hasPhoto = Boolean(photo.previewUrl);

  return (
    <>
      <div className={styles.messageBox} data-disabled={submitting ? 'true' : 'false'}>
        {hasPhoto ? (
          <figure className={styles.boxFigure}>
            <img src={photo.previewUrl} alt={english ? 'Attached photo preview' : 'معاينة الصورة المرفقة'} className={styles.boxImage} />
            <figcaption className={styles.boxCaption}>
              <span className={styles.fileName} title={photo.file.name} dir="auto">{photo.file.name}</span>
              <span className={styles.fileSize}>{formatPhotoSize(photo.file.size, english)}</span>
            </figcaption>
            <button
              type="button"
              className={styles.boxRemove}
              aria-label={english ? 'Remove image' : 'إزالة الصورة'}
              onClick={photo.clear}
              disabled={submitting}
            >
              <X size={16} aria-hidden="true" />
            </button>
          </figure>
        ) : null}

        <StartMessageField
          value={body}
          onChange={onBodyChange}
          optional={Boolean(photo.file)}
          english={english}
          disabled={submitting}
          rows={3}
          className={styles.boxTextarea}
          describedBy={photo.error ? 'start-photo-error-b' : undefined}
        />

        <div className={styles.boxToolbar}>
          <StartPhotoInput photo={photo} english={english} disabled={submitting} />
          <button type="button" className={styles.boxAttach} onClick={photo.openPicker} disabled={submitting}>
            <ImagePlus size={16} aria-hidden="true" />
            <span>
              {hasPhoto
                ? (english ? 'Replace photo' : 'تغيير الصورة')
                : (english ? 'Add photo' : 'إضافة صورة')}
            </span>
          </button>
          <span className={styles.boxHint}>
            {english ? 'JPEG, PNG or WebP · up to 5 MB' : 'JPEG أو PNG أو WebP · حتى 5 ميغابايت'}
          </span>
        </div>
      </div>
      <StartPhotoError photo={photo} english={english} id="start-photo-error-b" />

      <StartActions english={english} submitting={submitting} onCancel={onCancel} />
    </>
  );
}

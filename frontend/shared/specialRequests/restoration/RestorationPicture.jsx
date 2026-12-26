// One named picture of a restoration request, and the enlarged view they share (#415).

import { useState } from 'react';
import { AlertTriangle, ZoomIn } from 'lucide-react';
import ImageLightbox from '../../ImageLightbox.jsx';
import p from '../RequestParts.module.css';
import s from './Restoration.module.css';

/**
 * A picture under its name, whole (never cropped, so the damage is never cut off). It opens
 * larger; one that did not load says so.
 */
export function RestorationPicture({ picture, english, onEnlarge }) {
  const [broken, setBroken] = useState(false);
  return (
    <figure className={s.figure} data-picture={picture.kind}>
      <figcaption>{picture.name}</figcaption>
      {broken ? (
        <p className={`${p.photoEmpty} ${s.broken}`} data-error="" role="status">
          <AlertTriangle size={18} aria-hidden="true" />
          {english ? 'This picture did not load. Refresh the page.' : 'تعذّر تحميل هذه الصورة. حدّث الصفحة.'}
        </p>
      ) : (
        <button
          type="button"
          className={s.picture}
          onClick={onEnlarge}
          aria-label={english ? `Enlarge: ${picture.name}` : `تكبير: ${picture.name}`}
        >
          <img src={picture.url} alt="" onError={() => setBroken(true)} />
          <span className={p.photoZoom} aria-hidden="true"><ZoomIn size={16} /></span>
        </button>
      )}
    </figure>
  );
}

/** The enlarged picture at `index`, with the request's other pictures beside it, or nothing for null. */
export function EnlargedPicture({ pictures, index, onIndex, english }) {
  if (index === null) return null;
  return (
    <ImageLightbox
      gallery={pictures.map(({ kind, url, name }) => ({ id: kind, url, alt: name }))}
      activeIndex={index}
      onIndexChange={onIndex}
      title={pictures[index].name}
      english={english}
      onClose={() => onIndex(null)}
    />
  );
}

// One named picture of a restoration request (#415).

import { useState } from 'react';
import { AlertTriangle, ZoomIn } from 'lucide-react';
import p from '../RequestParts.module.css';
import s from './Restoration.module.css';

/** A picture under its name, whole, so the damage is never cut off. It opens larger; one that did not load says so. */
export default function RestorationPicture({ picture, english, onEnlarge }) {
  const [broken, setBroken] = useState(false);
  return (
    <figure className={s.figure} data-picture={picture.kind}>
      <figcaption>{picture.name}</figcaption>
      {broken ? (
        <p className={p.broken} role="status">
          <AlertTriangle size={16} strokeWidth={1.75} aria-hidden="true" />
          {english ? 'This picture did not load. Refresh the page.' : 'تعذّر تحميل هذه الصورة. حدّث الصفحة.'}
        </p>
      ) : (
        <button type="button" className={`${p.photo} ${s.picture}`} onClick={onEnlarge} aria-label={english ? `Enlarge: ${picture.name}` : `تكبير: ${picture.name}`}>
          <img src={picture.url} alt="" onError={() => setBroken(true)} />
          <span className={p.zoom} aria-hidden="true"><ZoomIn size={16} /></span>
        </button>
      )}
    </figure>
  );
}

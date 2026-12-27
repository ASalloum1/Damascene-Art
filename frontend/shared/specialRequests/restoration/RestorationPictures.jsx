// The pictures of a restoration request in one row, and what it came without (#415): the look the owner chose out of four.

import p from '../RequestParts.module.css';
import { missingText, restorationPictures } from './pictures.js';
import RestorationPicture from './RestorationPicture.jsx';
import s from './Restoration.module.css';

/** @param onEnlarge `(gallery, index)`: the request's pictures as the lightbox takes them */
export default function RestorationPictures({ request, english, onEnlarge }) {
  const pictures = restorationPictures(request, english);
  const missing = missingText(request, english);
  const enlarge = (index) => onEnlarge(pictures.map(({ kind, url, name }) => ({ id: kind, url, alt: name })), index);
  return (
    <>
      <div className={s.row}>
        {pictures.map((picture, index) => <RestorationPicture key={picture.kind} picture={picture} english={english} onEnlarge={() => enlarge(index)} />)}
      </div>
      {missing ? <p className={p.quiet}>{missing}</p> : null}
    </>
  );
}

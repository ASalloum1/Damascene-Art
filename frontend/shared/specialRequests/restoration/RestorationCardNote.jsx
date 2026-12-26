// A restoration's note on its board card. Option C of #415 adds the customer's photo beside it.

import { whatLine } from '../RequestParts.jsx';
import b from '../RequestsBoard.module.css';
import { restorationPictures } from './pictures.js';
import { useRestorationVariant } from './variant.js';
import s from './Restoration.module.css';

export default function RestorationCardNote({ request, english }) {
  const look = useRestorationVariant();
  const note = <span className={b.cardWhat}>{whatLine(request, english)}</span>;
  if (look !== 'c') return note;
  return (
    <span className={s.cardNote}>
      {note}
      <img src={restorationPictures(request, english)[0].url} alt="" loading="lazy" />
    </span>
  );
}

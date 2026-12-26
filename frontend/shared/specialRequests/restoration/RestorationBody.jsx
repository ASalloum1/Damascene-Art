// What a restoration request (#415) shows on its page in place of the products, the budget and
// the reference photo: its named pictures, what it came without, and the customer's note.

import { useState } from 'react';
import { RestorationNote } from '../RequestParts.jsx';
import b from '../RequestsBoard.module.css';
import { EnlargedPicture, RestorationPicture } from './RestorationPicture.jsx';
import { missingText, restorationPictures } from './pictures.js';
import s from './Restoration.module.css';

function Panel({ id, title, children }) {
  return (
    <section className={b.panel} aria-labelledby={id}>
      <h3 id={id} className={b.panelTitle}>{title}</h3>
      {children}
    </section>
  );
}

/**
 * The pictures in one row, first on the page, and the note under them: the look the owner chose
 * out of four (#415).
 *
 * @param contact the panel for reaching the customer, beside the request
 */
export default function RestorationBody({ request, english, contact }) {
  const [enlarged, setEnlarged] = useState(null);
  const pictures = restorationPictures(request, english);
  const missing = missingText(request, english);
  return (
    <>
      <div className={b.main}>
        <Panel id="rq-pictures" title={english ? 'Request pictures' : 'صور الطلب'}>
          <div className={s.row}>
            {pictures.map((picture, index) => (
              <RestorationPicture key={picture.kind} picture={picture} english={english} onEnlarge={() => setEnlarged(index)} />
            ))}
          </div>
          {missing ? <p className={s.missing}>{missing}</p> : null}
        </Panel>
        <Panel id="rq-note" title={english ? 'Customer note' : 'ملاحظة العميل'}>
          <RestorationNote request={request} english={english} />
        </Panel>
      </div>
      <div className={b.aside}>{contact}</div>
      <EnlargedPicture pictures={pictures} index={enlarged} onIndex={setEnlarged} english={english} />
    </>
  );
}

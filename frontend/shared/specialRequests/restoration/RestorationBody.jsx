// What a restoration request (#415) shows on its page in place of the products, the budget and
// the reference photo: its named pictures, what it came without, and the customer's note.
// One component per look in variant.js; the ones not picked go away with it.

import { useState } from 'react';
import { RestorationNote } from '../RequestParts.jsx';
import b from '../RequestsBoard.module.css';
import { EnlargedPicture, RestorationPicture } from './RestorationPicture.jsx';
import { missingText, restorationPictures } from './pictures.js';
import { useRestorationVariant } from './variant.js';
import s from './Restoration.module.css';

const BODIES = { a: BodyA, b: BodyB, c: BodyC, d: BodyD };

/** @param contact the panel for reaching the customer, beside the request */
export default function RestorationBody(props) {
  const Body = BODIES[useRestorationVariant()];
  return <Body {...props} />;
}

function Panel({ id, title, children }) {
  return (
    <section className={b.panel} aria-labelledby={id}>
      <h3 id={id} className={b.panelTitle}>{title}</h3>
      {children}
    </section>
  );
}

function PicturesPanel({ english, children }) {
  return <Panel id="rq-pictures" title={english ? 'Request pictures' : 'صور الطلب'}>{children}</Panel>;
}

function NotePanel({ request, english }) {
  return (
    <Panel id="rq-note" title={english ? 'Customer note' : 'ملاحظة العميل'}>
      <RestorationNote request={request} english={english} />
    </Panel>
  );
}

function Missing({ request, english }) {
  const text = missingText(request, english);
  return text ? <p className={s.missing}>{text}</p> : null;
}

// A: the page as it is today. The note where the products were, the pictures one under the
// other where the reference photo was, each with its name.
function BodyA({ request, english, contact }) {
  const [enlarged, setEnlarged] = useState(null);
  const pictures = restorationPictures(request, english);
  return (
    <>
      <div className={b.main}>
        <NotePanel request={request} english={english} />
      </div>
      <div className={b.aside}>
        {contact}
        <PicturesPanel english={english}>
          {pictures.map((picture, index) => (
            <RestorationPicture key={picture.kind} picture={picture} english={english} onEnlarge={() => setEnlarged(index)} />
          ))}
          <Missing request={request} english={english} />
        </PicturesPanel>
      </div>
      <EnlargedPicture pictures={pictures} index={enlarged} onIndex={setEnlarged} english={english} />
    </>
  );
}

// B: the three pictures in one row, first on the page, the note under them.
function BodyB({ request, english, contact }) {
  const [enlarged, setEnlarged] = useState(null);
  const pictures = restorationPictures(request, english);
  return (
    <>
      <div className={b.main}>
        <PicturesPanel english={english}>
          <div className={s.row}>
            {pictures.map((picture, index) => (
              <RestorationPicture key={picture.kind} picture={picture} english={english} onEnlarge={() => setEnlarged(index)} />
            ))}
          </div>
          <Missing request={request} english={english} />
        </PicturesPanel>
        <NotePanel request={request} english={english} />
      </div>
      <div className={b.aside}>{contact}</div>
      <EnlargedPicture pictures={pictures} index={enlarged} onIndex={setEnlarged} english={english} />
    </>
  );
}

// C: one large picture, and a strip of small named ones that change it.
function BodyC({ request, english, contact }) {
  const [enlarged, setEnlarged] = useState(null);
  const [shown, setShown] = useState(0);
  const pictures = restorationPictures(request, english);
  return (
    <>
      <div className={b.main}>
        <PicturesPanel english={english}>
          <div className={s.large}>
            <RestorationPicture key={pictures[shown].kind} picture={pictures[shown]} english={english} onEnlarge={() => setEnlarged(shown)} />
          </div>
          {pictures.length > 1 ? (
            <div className={s.strip} role="group" aria-label={english ? 'Choose a picture' : 'اختر صورة'}>
              {pictures.map((picture, index) => (
                <button key={picture.kind} type="button" aria-pressed={index === shown} onClick={() => setShown(index)}>
                  <img src={picture.url} alt="" />
                  <span>{picture.name}</span>
                </button>
              ))}
            </div>
          ) : null}
          <Missing request={request} english={english} />
        </PicturesPanel>
        <NotePanel request={request} english={english} />
      </div>
      <div className={b.aside}>{contact}</div>
      <EnlargedPicture pictures={pictures} index={enlarged} onIndex={setEnlarged} english={english} />
    </>
  );
}

// D: a comparison in two columns: the original beside the proposal, and under them where the
// damage is, beside what the customer wrote. Without a proposal the rest moves up.
function BodyD({ request, english, contact }) {
  const [enlarged, setEnlarged] = useState(null);
  const pictures = restorationPictures(request, english);
  const pair = ['original', 'proposal', 'marked'].flatMap((kind) => {
    const index = pictures.findIndex((picture) => picture.kind === kind);
    return index < 0 ? [] : [index];
  });
  return (
    <>
      <div className={b.main}>
        <PicturesPanel english={english}>
          <div className={s.pairs}>
            {pair.map((index) => (
              <RestorationPicture key={pictures[index].kind} picture={pictures[index]} english={english} onEnlarge={() => setEnlarged(index)} />
            ))}
            <div className={s.figure}>
              <h4 className={s.noteTitle}>{english ? 'Customer note' : 'ملاحظة العميل'}</h4>
              <RestorationNote request={request} english={english} />
              <Missing request={request} english={english} />
            </div>
          </div>
        </PicturesPanel>
      </div>
      <div className={b.aside}>{contact}</div>
      <EnlargedPicture pictures={pictures} index={enlarged} onIndex={setEnlarged} english={english} />
    </>
  );
}

import { Camera, ImagePlus, ImageUp, RotateCcw, X } from 'lucide-react';
import { Link } from 'react-router';
import { useLang } from '../lib/lang';
import { Best, Others, PageStrip } from './Matches';
import { Note } from './Note';
import { useVisualSearch } from './useVisualSearch';
import { PHOTO } from './words/photo';
import '../styles/find.css';

/** The mirror of the home page takes the customer's photo into its glass and shows the closest products beside it. */
export function VisualSearch() {
  const { lang } = useLang();
  const words = PHOTO[lang];
  const { state, searching, photo, problem, closest, others, count, pages, turnTo, slow, said, device, camera, fileInput, cameraInput, chooseFromDevice, takePhoto, dropPlace, over, retry, startAgain, startPlace, answerPlace, othersPlace } = useVisualSearch();
  const idle = state === 'idle';
  const byName = <Link className="outline" to="/search">{words.textSearch}</Link>;
  const again = <button className="solid" onClick={retry}><RotateCcw aria-hidden /> {words.retry}</button>;
  const another = <button className="outline" onClick={startAgain}>{words.chooseAnother}</button>;
  return (
    <div className="glass" data-idle={idle || undefined}>
      <section className="glass-top" {...dropPlace}>
        <div className="glass-mirror">
          <img src="/mirror/mirror-whole.webp" alt="" width={640} height={885} />
          <div className="glass-round" data-over={over || undefined} aria-busy={searching}>
            {photo ? <img src={photo} alt={words.previewAlt} />
              : <button onClick={chooseFromDevice} aria-label={words.dropZoneLabel}><ImageUp aria-hidden /><span>{over ? words.dropHere : words.dropHelper}</span></button>}
          </div>
          <img src="/mirror/mirror.webp" alt="" width={940} height={1300} />
        </div>

        <div className="glass-words">
          <h1>{words.title}</h1>
          <input ref={device} {...fileInput} />
          <input ref={camera} {...fileInput} {...cameraInput} />
          {idle ? (
            <>
              <p className="glass-lead">{words.purpose}</p>
              <div className="glass-ways">
                <button ref={startPlace} className="solid" onClick={chooseFromDevice}><ImageUp aria-hidden /> {words.chooseFromDevice}</button>
                <button className="outline phone-only" onClick={takePhoto}><Camera aria-hidden /> {words.takePhoto}</button>
              </div>
              <p>{words.dropFormats}</p>
            </>
          ) : (
            <>
              <div className="glass-ways">
                <button className="outline" onClick={chooseFromDevice}><ImagePlus aria-hidden /> {words.searchAnother}</button>
                <button className={searching ? 'outline' : 'round'} onClick={startAgain} aria-label={searching ? undefined : words.removeImage}><X aria-hidden /> {searching && words.cancel}</button>
              </div>
              <section className="glass-answer" aria-labelledby="closest" aria-busy={searching}>
                <h2 id="closest" className={closest || searching ? undefined : 'sr'} ref={answerPlace} tabIndex={-1}>{words.bestMatch}</h2>
                {closest ? <Best match={closest} />
                  : searching ? <div className="match-best" aria-hidden="true"><span className="match-picture" /><span className="match-words"><b>{words.searching}</b></span></div>
                    : problem ? <Note role="alert" title={problem.title} actions={<>{problem.helps.retry && again}{problem.helps.another ? another : byName}</>}>{problem.text}</Note>
                      : <Note title={words.noMatchTitle} actions={<><Link className="solid" to="/search">{words.textSearch}</Link>{another}</>}>{words.noMatchHint}</Note>}
                {slow && <p className="glass-slow">{words.slow}</p>}
              </section>
            </>
          )}
          <p className="sr" role="status">{said}</p>
        </div>
      </section>

      {idle && (
        <section className="glass-how" aria-labelledby="how">
          <h2 id="how">{words.howTitle}</h2>
          <ol>{words.how.map(([title, text], i) => <li key={title}><span aria-hidden="true">{i + 1}</span><p><b>{title}</b> {text}</p></li>)}</ol>
        </section>
      )}
      {others.length > 0 && (
        <section className="glass-others" aria-labelledby="others" aria-busy={searching}>
          <header><h2 id="others" ref={othersPlace} tabIndex={-1}>{words.otherMatches}</h2><p>{count}</p></header>
          <Others matches={others} />
          {pages && <PageStrip {...pages} onTurn={turnTo} />}
        </section>
      )}
    </div>
  );
}

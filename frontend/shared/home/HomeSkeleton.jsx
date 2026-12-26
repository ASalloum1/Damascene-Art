import t from '../ui/table.module.css';
import s from './Home.module.css';

const line = (width, key) => <span key={key} className={s.skeleton} style={{ inlineSize: width }} />;

function Rows({ widths }) {
  return (
    <div className={t.card} aria-hidden="true">
      <div className={s.workHead}>{line('14rem')}</div>
      {widths.map((width) => (
        <div key={width} className={s.row}>
          <span className={s.photo} />
          <span className={s.what}>{line(`${width}%`)}{line(`${width / 2}%`)}</span>
          {line('5.5rem')}
        </div>
      ))}
    </div>
  );
}

/** The shape of a home while its first figures load, so nothing jumps when they come. */
export default function HomeSkeleton({ role, label }) {
  const admin = role === 'admin';
  return (
    <div className={admin ? s.stack : s.split} role="status" aria-busy="true">
      <span className="visually-hidden">{label}</span>
      {admin ? (
        <>
          <div className={s.strip} aria-hidden="true">
            {[1, 2, 3, 4].map((figure) => <div key={figure} className={s.figure}>{line('6rem')}{line('9rem')}{line('70%')}{line('55%')}</div>)}
          </div>
          <Rows widths={[62, 48, 55, 40]} />
          <Rows widths={[36, 44, 30]} />
        </>
      ) : (
        <>
          <Rows widths={[62, 48, 55, 40, 58, 46]} />
          <div className={s.side} aria-hidden="true">
            {[1, 2].map((card) => <div key={card} className={`${t.card} ${s.pad}`}>{['40%', '60%', '100%', '99%'].map((width) => line(width, width))}</div>)}
          </div>
        </>
      )}
    </div>
  );
}

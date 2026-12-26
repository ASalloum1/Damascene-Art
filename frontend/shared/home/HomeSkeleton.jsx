import t from '../ui/table.module.css';
import s from './Home.module.css';

/** The shape of a home while its first figures load, so nothing jumps when they come. */
export default function HomeSkeleton({ label }) {
  const line = (width) => <span className={s.skeleton} style={{ inlineSize: width }} />;
  return (
    <div className={s.split} role="status" aria-busy="true">
      <span className="visually-hidden">{label}</span>
      <div className={t.card} aria-hidden="true">
        <div className={s.workHead}>{line('14rem')}</div>
        {[62, 48, 55, 40, 58, 46].map((width) => (
          <div key={width} className={s.row}>
            <span className={s.photo} />
            <span className={s.what}>{line(`${width}%`)}{line(`${width / 2}%`)}</span>
            {line('5.5rem')}
          </div>
        ))}
      </div>
      <div className={s.side} aria-hidden="true">
        {[1, 2].map((card) => <div key={card} className={`${t.card} ${s.pad}`}>{line('40%')}{line('60%')}{line('100%')}{line('100%')}</div>)}
      </div>
    </div>
  );
}

// OnlineOrderPrototype.jsx, design B. Use the four customer stages and their recorded dates.
import { CheckCircle2, Package, Truck } from 'lucide-react';
import { ORDER_STATUS, formatDate } from '../format.js';
import styles from './StatusProgress.module.css';

const STEPS = ['new', 'processing', 'shipped', 'completed'];
const SHORT_DATE = { day: 'numeric', month: 'short' };

export function StatusProgress({ step, lang, size, label, dates, firstLabel }) {
  const here = lang === 'en' ? 'Here now' : 'هنا الآن';
  return (
    <div className={styles.track} role="list" aria-label={label} style={{ '--route-progress': step / (STEPS.length - 1) }}>
      {STEPS.map((key, index) => {
        const current = index === step;
        const complete = index < step;
        const title = index === 0 && firstLabel ? firstLabel : ORDER_STATUS[key][lang];
        return (
          <div key={key} role="listitem" aria-current={current ? 'step' : undefined}>
            <div className={styles['marker-slot']} aria-hidden="true">
              {current ? (
                <span className={styles['location-marker']}><Package size={18} /><span>{here}</span></span>
              ) : (
                <span className={[styles['stop-icon'], complete && styles['stop-done']].filter(Boolean).join(' ')}>
                  {complete ? <CheckCircle2 size={21} /> : key === 'shipped' ? <Truck size={21} /> : <Package size={21} />}
                </span>
              )}
            </div>
            <div className={styles['stop-label']}>
              <strong>{title}{current ? <span className={styles.mobileHere}> · {here}</span> : null}</strong>
              {index <= step && dates[key] ? (
                <span className="tabular"><time dateTime={dates[key]}>{formatDate(dates[key], lang, size === 'large' ? undefined : SHORT_DATE)}</time></span>
              ) : null}
            </div>
          </div>
        );
      })}
    </div>
  );
}

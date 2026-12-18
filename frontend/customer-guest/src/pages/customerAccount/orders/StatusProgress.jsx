// OnlineOrderPrototype.jsx, design B. Use the four customer stages and their recorded dates.
import { CheckCircle2, Package, Truck } from 'lucide-react';
import { ORDER_STATUS, formatDate } from '../format.js';
import { progressSteps } from './useOrders.js';
import styles from './StatusProgress.module.css';

const SHORT_DATE = { day: 'numeric', month: 'short' };

export function StatusProgress({ step, lang, size, label, dates, firstLabel }) {
  const here = lang === 'en' ? 'Here now' : 'هنا الآن';
  const steps = progressSteps(step, dates);
  return (
    <div className={styles.track} role="list" aria-label={label} style={{ '--route-progress': step / (steps.length - 1) }}>
      {steps.map(({ key, current, complete, date }, index) => {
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
              {date ? (
                <span className="tabular"><time dateTime={date}>{formatDate(date, lang, size === 'large' ? undefined : SHORT_DATE)}</time></span>
              ) : null}
            </div>
          </div>
        );
      })}
    </div>
  );
}

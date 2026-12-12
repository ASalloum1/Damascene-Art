// PROTOTYPE ONLY (#252): «توليداتي السابقة» as a list of cards, each scene's picture with its
// words; the scene on show is marked «معروض الآن». Moved from D in round 7 so A′ uses the same
// ledger (the owner: «هاد القسم خده من التصميم الجديد»). The server returns the last three.
import { resolveImageUrl } from '../../../utils/imageUrl.js';
import styles from './SceneHistoryLedger.module.css';

export function SceneHistoryLedger({ items, currentId, onRestore, t, extra, className = '' }) {
  return (
    <section className={`${styles.ledger} ${className}`} aria-label={t.historyRegion}>
      <h2 className={styles.ledgerTitle}>{t.historyTitle}</h2>
      {items.length ? (
        <ul className={styles.ledgerList}>
          {items.map((item) => {
            const current = currentId === item.id;
            const image = resolveImageUrl(item.image_url) || item.image_url;
            return (
              <li key={item.id}>
                <button
                  type="button"
                  className={`${styles.entry} ${current ? styles.entryCurrent : ''}`}
                  onClick={() => onRestore(item)}
                  aria-pressed={current}
                  aria-label={extra.dRestore(item.prompt)}
                >
                  <img src={image} alt="" />
                  <span className={styles.entryText}>
                    <span className={styles.entryWords}>{item.prompt}</span>
                    {current ? <span className={styles.entryNow}>{extra.dShowing}</span> : null}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className={styles.ledgerEmpty}>{extra.historyEmpty}</p>
      )}
    </section>
  );
}

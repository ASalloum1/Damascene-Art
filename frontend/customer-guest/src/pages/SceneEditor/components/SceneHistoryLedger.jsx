// SceneHistoryLedger: «توليداتي السابقة» as a list of cards, each scene's picture with its
// words; the scene on show is marked «معروض الآن» (#252 A′, prototype c0410f6c, full width
// under both cards). The server returns the last three.
import { resolveImageUrl } from '../../../utils/imageUrl.js';
import styles from './SceneHistoryLedger.module.css';

export function SceneHistoryLedger({ items, currentId, onRestore, t, className = '' }) {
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
                  aria-label={t.reopenScene(item.prompt)}
                >
                  <img src={image} alt="" />
                  <span className={styles.entryText}>
                    <span dir="auto" className={styles.entryWords}>{item.prompt}</span>
                    {current ? <span className={styles.entryNow}>{t.showingNow}</span> : null}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className={styles.ledgerEmpty}>{t.historyEmpty}</p>
      )}
    </section>
  );
}
